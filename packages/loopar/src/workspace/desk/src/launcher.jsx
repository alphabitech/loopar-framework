import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useLocation } from "react-router";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import {
  ChevronsUpDownIcon, EllipsisIcon, GripVerticalIcon, HistoryIcon, HouseIcon, LayoutGridIcon,
  PinIcon, PinOffIcon, PlusIcon, SearchIcon, XIcon,
} from "lucide-react";
import { Popover, PopoverTrigger, PopoverContent } from "@cn/components/ui/popover";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@cn/components/ui/dropdown-menu";
import { cn } from "@cn/lib/utils";
import { Link } from "@link";
import Icon from "@icon";
import { useWorkspace } from "@workspace/workspace-context";
import { __ } from "@global/i18n";
import loopar from "loopar";
import { versioned } from "@global/assets-version";
import { useSearchIndex } from "./search-index";
import { APP_HOME, AppIcon, appLabel, homePath, tileColor, useActiveApp } from "./apps";
import { badgeStore, closeLauncher, openLauncher, openStore, pinStore, toggleLauncher } from "./launcher-store";

/**
 * Popover around the launcher (lg and up): a visible edge and a deep shadow so it stands off
 * the page. Full height (down to 0.5rem above the bottom). Width: 52rem, where a full-width
 * panel would push items far from the pointer. Smaller screens get a bottom sheet instead.
 * (Not exported: this module exports components only, so Fast Refresh can hot-swap it.)
 */
const LAUNCHER_POPOVER = "flex w-[min(calc(100vw-1rem),52rem)] h-[calc(100dvh-var(--spacing-header-height)-0.75rem)] max-h-[var(--radix-popover-content-available-height)] flex-col rounded-xl border-foreground/15 p-0 shadow-2xl shadow-black/40 bg-card/80 backdrop-blur-sm";

/** Placement props for the launcher popover (pair with LAUNCHER_POPOVER). */
const LAUNCHER_PLACEMENT = { align: "start", sideOffset: 4, collisionPadding: 8 };

const RECENT_KEY = "loopar-desk-recent-pages";
/** Set once the user has opened the launcher: the logo stops pulsing. */
const SEEN_KEY = "loopar-desk-launcher-seen";
const RECENT_MAX = 12;
const RECENT_SHOWN = 10;
const CREATE_SHOWN = 6;
const DESKTOP_QUERY = "(min-width: 1024px)";

/** Shown until the user pins or unpins something (then their own list is saved). */
const DEFAULT_PINS = [
  { label: "Entities", link: "/desk/Entity/list", icon: "Brush" },
  { label: "Builders", link: "/desk/Builder/list", icon: "Cog" },
  { label: "Apps", link: "/desk/App Manager/list", icon: "CircuitBoard" },
  { label: "Modules", link: "/desk/Module/list", icon: "Component" },
  { label: "Settings", link: "/desk/System Settings/update", icon: "Settings2" },
  { label: "Files", link: "/desk/File Manager/list", icon: "Files" },
  { label: "Users", link: "/desk/User/list", icon: "User" },
  { label: "Auth Manager", link: "/desk/Role Permission Manager/view", icon: "LockKeyhole" },
  { label: "Analytics", link: "/desk/Analytics Dashboard/view", icon: "ChartSpline" },
  { label: "Backups", link: "/desk/Backups/view", icon: "DatabaseBackup" },
];

const keyOf = (link) => String(link || "").toLowerCase();
const sameLink = (a, b) => keyOf(a) === keyOf(b);
const fold = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const readRecent = () => {
  try {
    const value = JSON.parse(window.localStorage.getItem(RECENT_KEY) || "[]");
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
};

const writeRecent = (items) => {
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(items));
  } catch {
    // Storage unavailable (private mode, blocked): recents are a convenience.
  }
};

const useStore = (store, serverValue) => useSyncExternalStore(store.subscribe, store.get, () => serverValue);

/** lg and up: popover under the logo; below: bottom sheet. SSR assumes desktop. */
function useIsDesktop() {
  const [desktop, setDesktop] = useState(true);
  useEffect(() => {
    const mq = window.matchMedia(DESKTOP_QUERY);
    const update = () => setDesktop(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return desktop;
}

/**
 * Every place of the desk the user reaches, by link: app homes, modules,
 * dashboards and documents, each with the label and icon a pin or a recent
 * entry shows. App homes read "<App> · Home".
 */
function useDestinations() {
  const { __META__ } = useWorkspace();
  const menu = __META__?.menu_data;
  const index = useSearchIndex();

  return useMemo(() => {
    const byLink = new Map();
    const put = (link, label, icon, sub) => {
      const key = keyOf(link);
      if (!byLink.has(key)) byLink.set(key, { link, label, icon: icon || null, sub: sub || null });
    };

    for (const app of Array.isArray(menu) ? menu : []) {
      put(homePath(app), appLabel(app), app.icon, "Home");
      for (const m of app.modules || []) {
        if (m.link) put(`/desk/${m.link}`, m.description || m.link, m.icon);
        for (const doc of [...(m.docs || []), ...(m.sections || []).flatMap(s => s.docs)]) put(doc.link, doc.name, m.icon);
      }
      for (const d of app.dashboards || []) {
        put(`/desk/Dashboard/view?name=${encodeURIComponent(d.name)}`, d.name, "LayoutDashboard");
      }
    }
    for (const item of Array.isArray(index) ? index : []) {
      if (item.kind !== "new") put(item.link, item.entity, null);
    }
    return byLink;
  }, [menu, index]);
}

/** A record's entity is reachable when the user can open its list. */
const recordReachable = (entity, destinations) => !!entity && destinations.has(keyOf(`/desk/${entity}/list`));

/**
 * The page being shown as a destination (link + label + icon), or null (unknown routes).
 * A record (`/desk/<Entity>/update?name=X`) is one too: its name, under its entity.
 */
function useCurrentDestination(destinations) {
  const { pathname, search } = useLocation();

  return useMemo(() => {
    const [, workspace, rawDoc, action] = pathname.split("/");
    if (workspace !== "desk" || !rawDoc) return null;
    const doc = decodeURIComponent(rawDoc);
    const query = new URLSearchParams(search);
    const name = query.get("name");

    // Only the query that names the page itself (an app's home, a dashboard); a `name` elsewhere is a record.
    let link;
    if (doc === APP_HOME) link = `/desk/${APP_HOME}/view?app=${encodeURIComponent(query.get("app") || "")}`;
    else if (doc === "Dashboard") link = `/desk/Dashboard/view?name=${encodeURIComponent(name || "")}`;
    else if (name) {
      if (!action || !recordReachable(doc, destinations)) return null;
      const list = destinations.get(keyOf(`/desk/${doc}/list`));
      return { link: `/desk/${doc}/${action}?name=${encodeURIComponent(name)}`, label: name, sub: doc, entity: doc, icon: list?.icon || null, record: true };
    }
    else link = action ? `/desk/${doc}/${action}` : `/desk/${doc}`;

    return destinations.get(keyOf(link)) || null;
  }, [pathname, search, destinations]);
}

/** Records every desk page (and record) the user opens as their most recent one. Mount once (top bar). */
function useTrackRecentPages() {
  const destinations = useDestinations();
  const current = useCurrentDestination(destinations);

  useEffect(() => {
    if (!current) return;
    const { link, label, icon, sub, entity, record } = current;
    const entry = record ? { link, label, icon, sub, entity, record } : { link, label, icon };
    writeRecent([entry, ...readRecent().filter(r => !sameLink(r.link, link))].slice(0, RECENT_MAX));
  }, [current?.link]);
}

/** The user's pins (saved, or the defaults they can open) and how to change them. */
function usePins(destinations) {
  const { __META__ } = useWorkspace();
  const saved = useStore(pinStore, undefined);
  const userPins = saved === undefined ? (__META__?.desk_pins ?? null) : saved;
  const pins = useMemo(
    () => userPins ?? DEFAULT_PINS.filter(p => destinations.has(keyOf(p.link))),
    [userPins, destinations]
  );

  const save = useCallback(async (next) => {
    pinStore.set(next);
    try {
      const res = await loopar.call("Desk Pin", "save", { body: { pins: next }, freeze: false, notifyError: false });
      if (Array.isArray(res?.pins)) pinStore.set(res.pins);
    } catch (e) {
      // Not saved (e.g. the app is not updated yet): the change still applies until reload.
      console.warn("[desk] pins not saved:", e?.message || e);
    }
  }, []);

  const isPinned = useCallback((link) => pins.some(p => sameLink(p.link, link)), [pins]);
  /** A pin keeps its entity in the label ("INV-0042 · Invoice"): the server stores link, label and icon only. */
  const toPin = (item) => ({ link: item.link, label: item.record ? `${item.label} · ${item.sub}` : item.label, icon: item.icon || null });
  const pin = (item) => !isPinned(item.link) && save([...pins, toPin(item)]);
  const unpin = (item) => save(pins.filter(p => !sameLink(p.link, item.link)));
  const move = (from, to) => {
    if (from === to || from < 0 || to < 0) return;
    const next = [...pins];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    save(next);
  };

  return { pins, isPinned, pin, unpin, move };
}

/** App badges, asked again each time the launcher opens (the last ones show meanwhile). */
function useBadges(open) {
  const badges = useStore(badgeStore, {});
  useEffect(() => {
    if (!open) return;
    let alive = true;
    loopar.call("Desk Pin", "badges", { freeze: false, notifyError: false })
      .then(res => { if (alive && res?.badges && typeof res.badges === "object") badgeStore.set(res.badges); })
      .catch(() => { /* No badges (app not updated yet): the launcher works without them. */ });
    return () => { alive = false; };
  }, [open]);
  return badges;
}

const itemText = (item) => item.sub ? `${__(item.label)} · ${__(item.sub)}` : __(item.label);

/**
 * Arrow keys across the launcher: the next item in that direction, by position
 * (grids and lists alike). From the search box, Down enters the items; Up from
 * the first row goes back to it.
 */
function moveFocus(root, key) {
  const items = [...root.querySelectorAll("[data-launcher-item]")].filter(el => el.offsetParent !== null);
  if (!items.length) return false;
  const input = root.querySelector("[data-launcher-search]");
  const active = document.activeElement;

  if (!items.includes(active)) {
    if (key === "ArrowDown") { items[0].focus(); return true; }
    return false;
  }

  const a = active.getBoundingClientRect();
  const ax = a.left + a.width / 2;
  const ay = a.top + a.height / 2;
  let best = null;
  let bestScore = Infinity;
  for (const el of items) {
    if (el === active) continue;
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const dx = x - ax;
    const dy = y - ay;
    const ahead = key === "ArrowDown" ? dy > a.height / 3
      : key === "ArrowUp" ? dy < -a.height / 3
      : key === "ArrowRight" ? dx > a.width / 3 && Math.abs(dy) < a.height / 2
      : dx < -a.width / 3 && Math.abs(dy) < a.height / 2;
    if (!ahead) continue;
    // Along the axis first, then the closest across it.
    const vertical = key === "ArrowDown" || key === "ArrowUp";
    const score = vertical ? Math.abs(dy) * 1 + Math.abs(dx) * 2 : Math.abs(dx) + Math.abs(dy) * 4;
    if (score < bestScore) { bestScore = score; best = el; }
  }
  if (best) { best.focus(); best.scrollIntoView({ block: "nearest" }); return true; }
  if (key === "ArrowUp" && input) { input.focus(); return true; }
  return false;
}

const ITEM_FOCUS = "focus-visible:bg-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50";

/** Quick actions of an app: create its documents, pin its home. */
function AppMenu({ app, creates, pinned, onPin }) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          title={__("Actions")}
          aria-label={__("Actions of {0}", [__(appLabel(app))])}
          className="absolute right-[calc(50%+1.35rem)] top-1 flex h-6 w-6 items-center justify-center rounded-md bg-muted/80 text-muted-foreground opacity-0 transition-opacity hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100 data-[state=open]:opacity-100"
        >
          <EllipsisIcon className="h-3.5 w-3.5" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        <DropdownMenuLabel className="truncate">{__(appLabel(app))}</DropdownMenuLabel>
        {creates.map(c => (
          <DropdownMenuItem key={c.link} asChild>
            <Link award={false} bare to={c.link} className="flex cursor-pointer items-center gap-2">
              <PlusIcon className="h-4 w-4 text-muted-foreground" />
              <span className="truncate">{__("New {0}", [__(c.entity)])}</span>
            </Link>
          </DropdownMenuItem>
        ))}
        {creates.length > 0 && <DropdownMenuSeparator />}
        <DropdownMenuItem onSelect={onPin} className="flex cursor-pointer items-center gap-2">
          {pinned ? <PinOffIcon className="h-4 w-4 text-muted-foreground" /> : <PinIcon className="h-4 w-4 text-muted-foreground" />}
          {pinned ? __("Unpin home") : __("Pin home")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function AppTile({ app, active, target, badge, creates, pinned, onPin }) {
  return (
    <div className="group relative">
      <Link
        award={false}
        bare
        data-launcher-item=""
        to={homePath(app)}
        title={badge?.label ? `${__(app.description)} — ${badge.label}` : __(app.description)}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex flex-col items-center gap-1.5 rounded-lg p-2 text-center text-xs text-foreground transition-colors hover:bg-secondary/60 hover:text-foreground",
          ITEM_FOCUS,
          target && "bg-secondary/60"
        )}
      >
        <span className={cn("relative flex h-12 w-12 items-center justify-center rounded-xl", tileColor(app), active && "ring-2 ring-primary ring-offset-2 ring-offset-popover")}>
          <AppIcon app={app} className="h-6 w-6" />
          {badge && (
            <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold leading-none text-white shadow ring-2 ring-popover">
              {badge.count > 99 ? "99+" : badge.count}
            </span>
          )}
        </span>
        <span className={cn("line-clamp-2 w-full break-words leading-tight", active && "font-semibold")}>{__(appLabel(app))}</span>
      </Link>
      <AppMenu app={app} creates={creates} pinned={pinned} onPin={onPin} />
    </div>
  );
}

function PageRow({ item, target, icon: IconCmp }) {
  return (
    <Link
      award={false}
      bare
      data-launcher-item=""
      to={item.link}
      title={itemText(item)}
      className={cn(
        "flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-foreground hover:bg-secondary/60 hover:text-foreground",
        ITEM_FOCUS,
        target && "bg-secondary/60"
      )}
    >
      {IconCmp
        ? <IconCmp className="h-4 w-4 shrink-0 text-muted-foreground" />
        : item.icon
          ? <Icon data={{ icon: item.icon }} className="h-4 w-4 shrink-0 text-muted-foreground" />
          : <LayoutGridIcon className="h-4 w-4 shrink-0 text-muted-foreground" />}
      {item.record
        ? <span className="min-w-0 flex-1 truncate">{item.label} <span className="text-muted-foreground">· {__(item.sub)}</span></span>
        : <span className="min-w-0 flex-1 truncate">{IconCmp ? item.text : itemText(item)}</span>}
    </Link>
  );
}

/**
 * A pinned page: a smaller, neutral tile, so pins read apart from the colored
 * app tiles. Draggable to reorder (not while searching).
 */
function PinTile({ item, index, target, onUnpin, drag }) {
  const [over, setOver] = useState(false);
  return (
    <div
      className={cn("group relative rounded-lg", over && "ring-2 ring-primary/60")}
      draggable={!!drag}
      onDragStart={drag ? (e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", String(index)); drag.from.current = index; } : undefined}
      onDragOver={drag ? (e) => { e.preventDefault(); setOver(true); } : undefined}
      onDragLeave={drag ? () => setOver(false) : undefined}
      onDrop={drag ? (e) => { e.preventDefault(); setOver(false); drag.onDrop(drag.from.current, index); } : undefined}
      onDragEnd={drag ? () => setOver(false) : undefined}
    >
      <Link
        award={false}
        bare
        data-launcher-item=""
        draggable={false}
        to={item.link}
        title={itemText(item)}
        className={cn(
          "flex h-full flex-col items-center gap-1 rounded-lg p-1.5 text-center text-xs text-foreground transition-colors hover:bg-secondary/60 hover:text-foreground",
          ITEM_FOCUS,
          target && "bg-secondary/60"
        )}
      >
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-muted text-muted-foreground group-hover:text-foreground">
          {item.icon ? <Icon data={{ icon: item.icon }} className="h-4 w-4" /> : <LayoutGridIcon className="h-4 w-4" />}
        </span>
        <span className="line-clamp-2 w-full break-words leading-tight">{itemText(item)}</span>
      </Link>
      {drag && (
        <GripVerticalIcon aria-hidden="true" className="absolute left-0.5 top-1 hidden h-3.5 w-3.5 cursor-grab text-muted-foreground group-hover:block" />
      )}
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onUnpin(item); }}
        title={__("Unpin")}
        aria-label={__("Unpin {0}", [__(item.label)])}
        className="absolute right-0.5 top-0.5 hidden h-5 w-5 items-center justify-center rounded-full bg-muted text-muted-foreground hover:text-foreground group-hover:flex"
      >
        <XIcon className="h-3 w-3" />
      </button>
    </div>
  );
}

function SectionTitle({ icon: IconCmp, children, action }) {
  return (
    <div className="flex items-center justify-between gap-2 px-1 pb-1">
      <span className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {IconCmp && <IconCmp className="h-3 w-3" />}{children}
      </span>
      {action}
    </div>
  );
}

/**
 * The desk launcher (Launchpad / Windows Start pattern), the one place to go
 * anywhere: a search box, every app as a large tile — always in the same
 * order, so each app keeps its place, with its badge and quick actions — the
 * user's pinned pages below them (smaller, neutral tiles), and on the side the
 * pages and records they opened last. Searching also offers "New …" for the
 * documents the user may create. Arrow keys move between items; Enter opens,
 * Mod+Enter in a new tab.
 */
export function AppLauncher({ apps, activeApp, open = true, autoFocus = true }) {
  const { navigate } = useWorkspace();
  const rootRef = useRef(null);
  const dragFrom = useRef(-1);
  const [query, setQuery] = useState("");
  const [recent] = useState(() => (typeof window === "undefined" ? [] : readRecent()));
  const index = useSearchIndex();
  const destinations = useDestinations();
  const current = useCurrentDestination(destinations);
  const { pins, isPinned, pin, unpin, move } = usePins(destinations);
  const badges = useBadges(open);

  // Labels and icons come from the current menu (a renamed module shows its new name).
  const fresh = (item) => ({ ...item, ...(destinations.get(keyOf(item.link)) || {}) });
  const currentPinned = !!current && isPinned(current.link);
  const togglePin = () => current && (currentPinned ? unpin(current) : pin(current));

  const creates = useMemo(() => (Array.isArray(index) ? index : []).filter(i => i.kind === "new"), [index]);
  const createsOf = (app) => creates.filter(c => c.app === app.name).slice(0, 8);

  const terms = fold(query).split(/\s+/).filter(Boolean);
  const matches = (text) => terms.every(t => fold(text).includes(t));

  const appMatches = terms.length
    ? apps.filter(app => matches(`${appLabel(app)} ${app.name} ${__(app.description)} ${app.description}`))
    : apps;
  const pinShown = pins.map(fresh).filter(p => !terms.length || matches(`${itemText(p)} ${p.label}`));
  const recentAll = recent
    .filter(r => (r.record ? recordReachable(r.entity, destinations) : destinations.has(keyOf(r.link))) && !isPinned(r.link))
    .map(r => (r.record ? r : fresh(r)));
  const recentShown = recentAll
    .filter(r => !terms.length || matches(`${itemText(r)} ${r.label}`))
    .slice(0, RECENT_SHOWN);
  const createShown = terms.length
    ? creates
      .filter(c => matches(`${__("New {0}", [__(c.entity)])} ${c.entity} new`))
      .slice(0, CREATE_SHOWN)
      .map(c => ({ ...c, text: __("New {0}", [__(c.entity)]) }))
    : [];

  // Enter in the search box opens the first match: an app, then a pinned or recent page, then a "New …".
  const target = terms.length
    ? (appMatches[0] ? homePath(appMatches[0]) : (pinShown[0] || recentShown[0] || createShown[0])?.link)
    : null;
  const onSearchKeyDown = (e) => {
    if (e.key === "Enter" && target) {
      e.preventDefault();
      if (e.metaKey || e.ctrlKey) window.open(target, "_blank", "noopener");
      else navigate(target);
    }
  };
  const onKeyDown = (e) => {
    if (!["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight"].includes(e.key)) return;
    // Left/Right stay in the search box's text.
    if (e.target?.matches?.("[data-launcher-search]") && (e.key === "ArrowLeft" || e.key === "ArrowRight")) return;
    if (moveFocus(rootRef.current, e.key)) e.preventDefault();
  };

  // No pins: suggest the pages opened most recently, one click to pin each.
  const suggestions = !terms.length && !pinShown.length ? recentAll.slice(0, 3) : [];
  const nothing = terms.length && !appMatches.length && !pinShown.length && !recentShown.length && !createShown.length;
  // Searching with no app or pin matching: the side column takes the whole width.
  const leftEmpty = terms.length > 0 && !appMatches.length && !pinShown.length;
  const drag = !terms.length && pinShown.length > 1 ? { from: dragFrom, onDrop: move } : null;

  return (
    <div ref={rootRef} onKeyDown={onKeyDown} className="flex min-h-0 w-full flex-1 flex-col">
      <div className="relative shrink-0 border-b p-2">
        <SearchIcon className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input
          type="search"
          autoFocus={autoFocus}
          data-launcher-search=""
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onSearchKeyDown}
          placeholder={__("Search apps and pages...")}
          aria-label={__("Search apps and pages...")}
          className="h-9 w-full rounded-md bg-transparent pl-8 pr-24 text-sm outline-none placeholder:text-muted-foreground"
        />
        <Link
          award={false}
          bare
          to="/desk"
          title={__("Desk home")}
          className="absolute right-3 top-1/2 flex -translate-y-1/2 items-center gap-1.5 rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
        >
          <HouseIcon className="h-3.5 w-3.5" />{__("Desk")}
        </Link>
      </div>

      {/* Small screens: plain block flow, the whole body scrolls (as grid rows with min-h-0 the sections collapsed onto each other). md: two columns, each scrolling on its own. */}
      {nothing
        ? <p className="px-2 py-8 text-center text-sm text-muted-foreground">{__("No results.")}</p>
        : (
          <div className={cn(
            "min-h-0 flex-1 overflow-y-auto overscroll-contain md:grid md:overflow-hidden",
            leftEmpty ? "md:grid-cols-1" : "md:grid-cols-[minmax(0,1fr)_15rem]"
          )}>
            {!leftEmpty && <div className="flex flex-col gap-3 p-2 md:min-h-0 md:overflow-y-auto md:overscroll-contain">
              {appMatches.length > 0 && (
                <section>
                  <SectionTitle>{__("Apps")}</SectionTitle>
                  <div className="grid grid-cols-3 gap-1 sm:grid-cols-4">
                    {appMatches.map((app, i) => {
                      const home = homePath(app);
                      const pinned = isPinned(home);
                      return (
                        <AppTile
                          key={app.name}
                          app={app}
                          active={app.name === activeApp?.name}
                          target={terms.length > 0 && i === 0}
                          badge={badges[app.name]}
                          creates={createsOf(app)}
                          pinned={pinned}
                          onPin={() => (pinned ? unpin({ link: home }) : pin({ link: home, label: appLabel(app), icon: app.icon }))}
                        />
                      );
                    })}
                  </div>
                </section>
              )}

              {(!terms.length || pinShown.length > 0) && (
                <section className={cn(appMatches.length > 0 && "border-t pt-3")}>
                  <SectionTitle
                    icon={PinIcon}
                    action={current && !terms.length && (
                      <button
                        type="button"
                        onClick={togglePin}
                        className="flex min-w-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-xs text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
                        title={currentPinned ? __("Unpin {0}", [itemText(current)]) : __("Pin {0}", [itemText(current)])}
                      >
                        {currentPinned ? <PinOffIcon className="h-3.5 w-3.5 shrink-0" /> : <PinIcon className="h-3.5 w-3.5 shrink-0" />}
                        <span className="truncate">{currentPinned ? __("Unpin this page") : __("Pin this page")}</span>
                      </button>
                    )}
                  >
                    {__("Pinned")}
                  </SectionTitle>
                  {pinShown.length
                    ? (
                      <div className="grid grid-cols-4 gap-1 sm:grid-cols-6">
                        {pinShown.map((p, i) => (
                          <PinTile key={p.link} item={p} index={i} onUnpin={unpin} drag={drag} target={!appMatches.length && i === 0 && terms.length > 0} />
                        ))}
                      </div>
                    )
                    : suggestions.length
                      ? (
                        <div className="flex flex-col gap-1">
                          <p className="px-2 pb-1 text-xs text-muted-foreground">{__("Nothing pinned yet. Pin the pages you use most:")}</p>
                          {suggestions.map(s => (
                            <div key={s.link} className="flex items-center gap-2 rounded-md px-2 py-1 text-sm hover:bg-secondary/40">
                              {s.icon ? <Icon data={{ icon: s.icon }} className="h-4 w-4 shrink-0 text-muted-foreground" /> : <LayoutGridIcon className="h-4 w-4 shrink-0 text-muted-foreground" />}
                              <span className="min-w-0 flex-1 truncate">{itemText(s)}</span>
                              <button
                                type="button"
                                data-launcher-item=""
                                onClick={() => pin(s)}
                                className="flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-xs text-primary hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                              >
                                <PinIcon className="h-3 w-3" />{__("Pin")}
                              </button>
                            </div>
                          ))}
                        </div>
                      )
                      : <p className="px-2 py-2 text-xs text-muted-foreground">{__("Nothing pinned yet. Open a page and pin it from here.")}</p>}
                </section>
              )}
            </div>}

            {(recentShown.length > 0 || createShown.length > 0) && (
              <aside className={cn(
                "flex flex-col gap-3 p-2 md:min-h-0 md:overflow-y-auto md:overscroll-contain",
                !leftEmpty && "border-t md:border-l md:border-t-0"
              )}>
                {createShown.length > 0 && (
                  <div>
                    <SectionTitle icon={PlusIcon}>{__("Create")}</SectionTitle>
                    {createShown.map((c, i) => (
                      <PageRow
                        key={c.link}
                        item={c}
                        icon={PlusIcon}
                        target={!appMatches.length && !pinShown.length && !recentShown.length && i === 0}
                      />
                    ))}
                  </div>
                )}
                {recentShown.length > 0 && (
                  <div>
                    <SectionTitle icon={HistoryIcon}>{__("Recent")}</SectionTitle>
                    {recentShown.map((r, i) => (
                      <PageRow key={r.link} item={r} target={!appMatches.length && !pinShown.length && i === 0 && terms.length > 0} />
                    ))}
                  </div>
                )}
              </aside>
            )}
          </div>
        )}
    </div>
  );
}

/** The launcher as a bottom sheet (below lg): full width, nearly full height, slides up. */
function LauncherSheet({ open, apps, activeApp }) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={(v) => openStore.set(v)}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          // Touch screens: no focus on open, so the keyboard does not cover the sheet until the user taps search.
          onOpenAutoFocus={(e) => e.preventDefault()}
          className="fixed inset-x-0 bottom-0 z-50 flex h-[92dvh] flex-col rounded-t-2xl border-t bg-popover pb-[env(safe-area-inset-bottom)] shadow-2xl duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom"
        >
          <DialogPrimitive.Title className="sr-only">{__("Apps and pages")}</DialogPrimitive.Title>
          <div className="flex shrink-0 justify-center pt-2" aria-hidden="true">
            <span className="h-1 w-10 rounded-full bg-muted-foreground/30" />
          </div>
          <AppLauncher apps={apps} activeApp={activeApp} open={open} autoFocus={false} />
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/** Apps of the desk menu the user can reach (with modules), in menu order. */
function useDeskApps() {
  const { __META__ } = useWorkspace();
  return (Array.isArray(__META__?.menu_data) ? __META__.menu_data : []).filter(app => app.modules?.length);
}

/** The Start button's face: the company's mark when it has one (white label), else the Loopar logo. */
function StartMark({ className }) {
  const { __META__ } = useWorkspace();
  const mark = __META__?.brand_mark;
  return mark
    ? <img src={mark} alt="" className={cn("relative rounded-md object-contain", className)} loading="lazy" decoding="async" />
    : <img src={versioned("/assets/public/images/logo-dark-min.svg")} alt={__("Loopar")} className={cn("relative", className)} loading="lazy" decoding="async" />;
}

/**
 * Active app on top of the drawer's module panel (phones and tablets, where
 * the top-bar app crumb is hidden or cramped): opens the launcher.
 */
export function DrawerAppPicker({ activeApp }) {
  const { setOpenNav } = useWorkspace();
  return (
    <button
      type="button"
      onClick={() => { setOpenNav(false); openLauncher(); }}
      aria-label={__("Switch app")}
      className="mb-2 flex w-full items-center gap-2 rounded-lg border bg-card px-2 py-2 text-left text-sm hover:bg-secondary/60 lg:hidden"
    >
      <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg", tileColor(activeApp))}>
        <AppIcon app={activeApp} className="h-4 w-4" />
      </span>
      <span className="min-w-0 flex-1 truncate font-medium">{__(appLabel(activeApp))}</span>
      <ChevronsUpDownIcon className="h-4 w-4 shrink-0 opacity-60" />
    </button>
  );
}

/**
 * The logo in the top bar as the desk's Start button, on a translucent primary tile
 * (a solid fill made the logo's own colors unreadable): opens the launcher (also
 * Mod+J from anywhere) — a popover on lg, a bottom sheet below. It pulses until the
 * user opens it for the first time (per browser). Also records the pages the user
 * opens, for the launcher's Recent list, and closes the launcher on navigation.
 */
export function DeskLauncher() {
  const apps = useDeskApps();
  const activeApp = useActiveApp(apps);
  const open = useStore(openStore, false);
  const desktop = useIsDesktop();
  const { pathname, search } = useLocation();
  // Rendered as "Ctrl" on the server; corrected after mount to avoid a hydration mismatch.
  const [modKey, setModKey] = useState("Ctrl");
  // Discovery pulse until the first open. Starts "seen" so SSR and the first client render match.
  const [seen, setSeen] = useState(true);
  useTrackRecentPages();

  useEffect(() => closeLauncher(), [pathname, search]);

  useEffect(() => {
    if (/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)) setModKey("⌘");
    try {
      setSeen(window.localStorage.getItem(SEEN_KEY) === "1");
    } catch {
      // Storage unavailable: no pulse.
    }
  }, []);

  useEffect(() => {
    if (!open || seen) return;
    setSeen(true);
    try {
      window.localStorage.setItem(SEEN_KEY, "1");
    } catch {
      // Storage unavailable: it pulses again next load.
    }
  }, [open, seen]);

  // Mod+J opens the launcher from anywhere in the desk (Mod+K is the command palette).
  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "j") {
        e.preventDefault();
        toggleLauncher();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <>
      <Popover open={open && desktop} onOpenChange={(v) => openStore.set(v)}>
        <PopoverTrigger asChild>
          <button
            type="button"
            onClick={(e) => { if (!desktop) { e.preventDefault(); toggleLauncher(); } }}
            title={`${__("Apps and pages")} (${modKey}+J)`}
            aria-label={__("Apps and pages")}
            aria-keyshortcuts="Meta+J Control+J"
            className={cn(
              "relative flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-primary/15 ring-1 ring-inset ring-primary/40 transition-colors hover:bg-primary/25",
              open && "bg-primary/25 ring-primary/70"
            )}
          >
            {!seen && <span aria-hidden="true" className="pointer-events-none absolute inset-0 animate-ping rounded-lg bg-primary/50" />}
            <StartMark className="h-6 w-6" />
          </button>
        </PopoverTrigger>
        <PopoverContent {...LAUNCHER_PLACEMENT} className={LAUNCHER_POPOVER}>
          <AppLauncher apps={apps} activeApp={activeApp} open={open && desktop} />
        </PopoverContent>
      </Popover>
      {!desktop && <LauncherSheet open={open} apps={apps} activeApp={activeApp} />}
    </>
  );
}
