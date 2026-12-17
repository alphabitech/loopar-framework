import { createEffect, createMemo, createSignal, For, onSettled, Show, type Accessor, untrack } from "solid-js";
import type { JSX } from "@solidjs/web";
import { Dynamic, Portal } from "@solidjs/web";
import { useLocation } from "@@tools/router/location";
import {
  EllipsisIcon, GripVerticalIcon, HistoryIcon, HouseIcon, LayoutGridIcon,
  PinIcon, PinOffIcon, PlusIcon, XIcon,
} from "@@tools/icons";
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
import { APP_HOME, AppIcon, appLabel, homePath, tileColor, useActiveApp, useIsDesktop, usePanelFocus, useScrollLock } from "./apps";
import { badgeStore, closeLauncher, openStore, pinStore, readRecent, toggleLauncher, writeRecent } from "./launcher-store";

/**
 * Popover around the launcher (lg and up): a visible edge and a deep shadow so it stands off
 * the page. Full height (down to 0.5rem above the bottom). Width: 52rem, where a full-width
 * panel would push items far from the pointer. Smaller screens get a panel below the top bar instead.
 */
const LAUNCHER_POPOVER = "flex w-[min(calc(100vw-1rem),52rem)] h-[calc(100dvh-var(--spacing-header-height)-0.75rem)] max-h-[var(--kb-popper-content-available-height)] flex-col rounded-xl border-foreground/15 p-0 shadow-2xl shadow-black/40 bg-card/80 backdrop-blur-sm";

/** Set once the user has opened the launcher: the logo stops pulsing. */
const SEEN_KEY = "loopar-desk-launcher-seen";
const RECENT_MAX = 12;
const RECENT_SHOWN = 10;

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

const keyOf = (link?) => String(link || "").toLowerCase();
const sameLink = (a?, b?) => keyOf(a) === keyOf(b);

/**
 * Every place of the desk the user reaches, by link: app homes, modules,
 * dashboards and documents, each with the label and icon a pin or a recent
 * entry shows. App homes read "<App> · Home".
 */
function useDestinations() {
  const workspace = useWorkspace();
  const index = useSearchIndex();

  return createMemo(() => {
    const menu = workspace.__META__?.menu_data;
    const byLink = new Map<any, any>();
    const put = (link?, label?, icon?, sub?) => {
      const key = keyOf(link);
      if (!byLink.has(key)) byLink.set(key, { link, label, icon: icon || null, sub: sub || null });
    };

    for (const app of Array.isArray(menu) ? menu : []) {
      put(homePath(app), appLabel(app), app.icon, "Home");
      for (const m of app.modules || []) {
        if (m.link) put(`/desk/${m.link}`, m.description || m.link, m.icon);
        for (const doc of [...(m.docs || []), ...(m.sections || []).flatMap((s) => s.docs)]) put(doc.link, doc.name, m.icon);
      }
      for (const d of app.dashboards || []) {
        put(`/desk/Dashboard/view?name=${encodeURIComponent(d.name)}`, d.name, "LayoutDashboard");
      }
    }
    const idx = index();
    for (const item of Array.isArray(idx) ? idx : []) {
      if (item.kind !== "new") put(item.link, item.entity, null);
    }
    return byLink;
  });
}

/** A record's entity is reachable when the user can open its list. */
const recordReachable = (entity?, destinations?) => !!entity && destinations.has(keyOf(`/desk/${entity}/list`));

/**
 * The page being shown as a destination (link + label + icon), or null (unknown routes).
 * A record (`/desk/<Entity>/update?name=X`) is one too: its name, under its entity.
 */
function useCurrentDestination(destinations: Accessor<Map<any, any>>) {
  const location = useLocation();

  return createMemo(() => {
    const { pathname, search } = location();
    const map = destinations();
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
      if (!action || !recordReachable(doc, map)) return null;
      const list = map.get(keyOf(`/desk/${doc}/list`));
      return { link: `/desk/${doc}/${action}?name=${encodeURIComponent(name)}`, label: name, sub: doc, entity: doc, icon: list?.icon || null, record: true };
    }
    else link = action ? `/desk/${doc}/${action}` : `/desk/${doc}`;

    return map.get(keyOf(link)) || null;
  });
}

/** Records every desk page (and record) the user opens as their most recent one. Mount once (top bar). */
function useTrackRecentPages() {
  const destinations = useDestinations();
  const current = useCurrentDestination(destinations);

  createEffect(
    () => current()?.link,
    () => {
      const at = untrack(current);
      if (!at) return;
      const { link, label, icon, sub, entity, record } = at;
      const entry = record ? { link, label, icon, sub, entity, record } : { link, label, icon };
      writeRecent([entry, ...readRecent().filter((r) => !sameLink(r.link, link))].slice(0, RECENT_MAX));
    },
  );
}

/** The user's pins (saved, or the defaults they can open) and how to change them. */
function usePins(destinations: Accessor<Map<any, any>>) {
  const workspace = useWorkspace();
  const pins = createMemo(() => {
    const saved = pinStore.get();
    const userPins = saved === undefined ? (workspace.__META__?.desk_pins ?? null) : saved;
    return userPins ?? DEFAULT_PINS.filter((p) => destinations().has(keyOf(p.link)));
  });

  const save = async (next?) => {
    pinStore.set(next);
    try {
      const res = await loopar.call("Desk Pin", "save", { body: { pins: next }, freeze: false, notifyError: false });
      if (Array.isArray(res?.pins)) pinStore.set(res.pins);
    } catch (e) {
      // Not saved (e.g. the app is not updated yet): the change still applies until reload.
      console.warn("[desk] pins not saved:", e?.message || e);
    }
  };

  const isPinned = (link?) => pins().some((p) => sameLink(p.link, link));
  /** A pin keeps its entity in the label ("INV-0042 · Invoice"): the server stores link, label and icon only. */
  const toPin = (item?) => ({ link: item.link, label: item.record ? `${item.label} · ${item.sub}` : item.label, icon: item.icon || null });
  const pin = (item?) => !isPinned(item.link) && save([...pins(), toPin(item)]);
  const unpin = (item?) => save(pins().filter((p) => !sameLink(p.link, item.link)));
  const move = (from?, to?) => {
    if (from === to || from < 0 || to < 0) return;
    const next = [...pins()];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    save(next);
  };

  return { pins, isPinned, pin, unpin, move };
}

/** App badges, asked again each time the launcher opens (the last ones show meanwhile). */
function useBadges(open: Accessor<boolean>) {
  createEffect(open, (isOpen) => {
    if (!isOpen) return;
    let alive = true;
    loopar.call("Desk Pin", "badges", { freeze: false, notifyError: false })
      .then((res) => { if (alive && res?.badges && typeof res.badges === "object") badgeStore.set(res.badges); })
      .catch(() => { /* No badges (app not updated yet): the launcher works without them. */ });
    return () => { alive = false; };
  });
  return () => badgeStore.get() || {};
}

const itemText = (item?) => item.sub ? `${__(item.label)} · ${__(item.sub)}` : __(item.label);

/**
 * Arrow keys across the launcher: the next item in that direction, by position
 * (grids and lists alike). With nothing focused yet, Down enters the items.
 */
function moveFocus(root: HTMLElement | undefined, key?) {
  const items = [...root.querySelectorAll<HTMLElement>("[data-launcher-item]")].filter(el => el.offsetParent !== null);
  if (!items.length) return false;
  const active = document.activeElement;

  if (!items.includes(active as HTMLElement)) {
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
  return false;
}

const ITEM_FOCUS = "focus-visible:bg-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50";

/** Quick actions of an app: create its documents, pin its home. */
function AppMenu(props: { app: any; creates: any[]; pinned: boolean; onPin: () => void }) {
  return (
    <DropdownMenu modal={false} placement="bottom-start">
      <DropdownMenuTrigger
        as="button"
        type="button"
        title={__("Actions")}
        aria-label={__("Actions of {0}", [__(appLabel(props.app))])}
        class="absolute right-[calc(50%+1.35rem)] top-1 flex h-6 w-6 items-center justify-center rounded-md bg-muted/80 text-muted-foreground opacity-0 transition-opacity hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100 data-[expanded]:opacity-100"
      >
        <EllipsisIcon class="h-3.5 w-3.5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent class="w-56">
        <DropdownMenuLabel class="truncate">{__(appLabel(props.app))}</DropdownMenuLabel>
        <For each={props.creates}>
          {(c) => (
            <DropdownMenuItem onSelect={() => loopar.navigate(c.link)} class="flex cursor-pointer items-center gap-2">
              <PlusIcon class="h-4 w-4 text-muted-foreground" />
              <span class="truncate">{__("New {0}", [__(c.entity)])}</span>
            </DropdownMenuItem>
          )}
        </For>
        <Show when={props.creates.length > 0}><DropdownMenuSeparator /></Show>
        <DropdownMenuItem onSelect={props.onPin} class="flex cursor-pointer items-center gap-2">
          <Show when={props.pinned} fallback={<PinIcon class="h-4 w-4 text-muted-foreground" />}><PinOffIcon class="h-4 w-4 text-muted-foreground" /></Show>
          {props.pinned ? __("Unpin home") : __("Pin home")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function AppTile(props: { app: any; active: boolean; badge?: any; creates: any[]; pinned: boolean; onPin: () => void }) {
  return (
    <div class="group relative">
      <Link
        award={false}
        bare
        data-launcher-item=""
        to={homePath(props.app)}
        title={props.badge?.label ? `${__(props.app.description)} — ${props.badge.label}` : __(props.app.description)}
        aria-current={props.active ? "page" : undefined}
        class={cn(
          "flex flex-col items-center gap-1.5 rounded-lg px-0.5 py-2 text-center text-[11px] text-foreground transition-colors hover:bg-secondary/60 hover:text-foreground sm:p-2 sm:text-xs",
          ITEM_FOCUS
        )}
      >
        <span class={cn("relative flex h-12 w-12 items-center justify-center rounded-xl", tileColor(props.app), props.active && "ring-2 ring-primary ring-offset-2 ring-offset-popover")}>
          <AppIcon app={props.app} class="h-6 w-6" />
          <Show when={props.badge}>
            <span class="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold leading-none text-white shadow ring-2 ring-popover">
              {props.badge.count > 99 ? "99+" : props.badge.count}
            </span>
          </Show>
        </span>
        <span class={cn("line-clamp-2 w-full break-words leading-tight", props.active && "font-semibold")}>{__(appLabel(props.app))}</span>
      </Link>
      <AppMenu app={props.app} creates={props.creates} pinned={props.pinned} onPin={props.onPin} />
    </div>
  );
}

const ItemIcon = (props: { icon?: string; class: string }) => (
  <Show when={props.icon} fallback={<LayoutGridIcon class={props.class} />}>
    <Icon data={{ icon: props.icon }} class={props.class} />
  </Show>
);

function PageRow(props: { item: any }) {
  return (
    <Link
      award={false}
      bare
      data-launcher-item=""
      to={props.item.link}
      title={itemText(props.item)}
      class={cn(
        "flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-foreground hover:bg-secondary/60 hover:text-foreground",
        ITEM_FOCUS
      )}
    >
      <ItemIcon icon={props.item.icon} class="h-4 w-4 shrink-0 text-muted-foreground" />
      <Show when={props.item.record} fallback={<span class="min-w-0 flex-1 truncate">{itemText(props.item)}</span>}>
        <span class="min-w-0 flex-1 truncate">{props.item.label} <span class="text-muted-foreground">· {__(props.item.sub)}</span></span>
      </Show>
    </Link>
  );
}

type Drag = { from: { current: number }; onDrop: (from: number, to: number) => void } | null;

/**
 * A pinned page: a smaller, neutral tile, so pins read apart from the colored
 * app tiles. Draggable to reorder (not while searching).
 */
function PinTile(props: { item: any; index: number; onUnpin: (item: any) => void; drag: Drag }) {
  const [over, setOver] = createSignal(false);
  const drag = () => props.drag;
  return (
    <div
      class={cn("group relative rounded-lg", over() && "ring-2 ring-primary/60")}
      draggable={drag() ? "true" : "false"}
      onDragStart={(e) => { if (!drag()) return; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", String(props.index)); drag().from.current = props.index; }}
      onDragOver={(e) => { if (!drag()) return; e.preventDefault(); setOver(true); }}
      onDragLeave={() => drag() && setOver(false)}
      onDrop={(e) => { if (!drag()) return; e.preventDefault(); setOver(false); drag().onDrop(drag().from.current, props.index); }}
      onDragEnd={() => drag() && setOver(false)}
    >
      <Link
        award={false}
        bare
        data-launcher-item=""
        draggable="false"
        to={props.item.link}
        title={itemText(props.item)}
        class={cn(
          "flex h-full flex-col items-center gap-1 rounded-lg p-1.5 text-center text-xs text-foreground transition-colors hover:bg-secondary/60 hover:text-foreground",
          ITEM_FOCUS
        )}
      >
        <span class="flex h-9 w-9 items-center justify-center rounded-lg bg-muted text-muted-foreground group-hover:text-foreground">
          <ItemIcon icon={props.item.icon} class="h-4 w-4" />
        </span>
        <span class="line-clamp-2 w-full break-words leading-tight">{itemText(props.item)}</span>
      </Link>
      <Show when={drag()}>
        <GripVerticalIcon aria-hidden="true" class="absolute left-0.5 top-1 hidden h-3.5 w-3.5 cursor-grab text-muted-foreground group-hover:block" />
      </Show>
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); props.onUnpin(props.item); }}
        title={__("Unpin")}
        aria-label={__("Unpin {0}", [__(props.item.label)])}
        class="absolute right-0.5 top-0.5 hidden h-5 w-5 items-center justify-center rounded-full bg-muted text-muted-foreground hover:text-foreground group-hover:flex"
      >
        <XIcon class="h-3 w-3" />
      </button>
    </div>
  );
}

function SectionTitle(props: { icon?: any; children?: JSX.Element; action?: JSX.Element }) {
  return (
    <div class="flex items-center justify-between gap-2 px-1 pb-1">
      <span class="flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        <Show when={props.icon}><Dynamic component={props.icon} class="h-3 w-3" /></Show>{props.children}
      </span>
      {props.action}
    </div>
  );
}

/**
 * The desk launcher (Launchpad / Windows Start pattern), the one place to go
 * anywhere: every app as a large tile — always in the same
 * order, so each app keeps its place, with its badge and quick actions — the
 * user's pinned pages below them (smaller, neutral tiles), and on the side the
 * pages and records they opened last. No search box of its own: searching is
 * the top bar's (Mod+K), one place for it. Arrow keys move between items;
 * Enter opens, Mod+Enter in a new tab.
 */
export function AppLauncher(props: { apps: any[]; activeApp?: any; open?: boolean }) {
  let root: HTMLDivElement | undefined;
  const dragFrom = { current: -1 };
  const recent = typeof window === "undefined" ? [] : readRecent();
  const index = useSearchIndex();
  const destinations = useDestinations();
  const current = useCurrentDestination(destinations);
  const { pins, isPinned, pin, unpin, move } = usePins(destinations);
  const badges = useBadges(() => props.open !== false);

  // Labels and icons come from the current menu (a renamed module shows its new name).
  const fresh = (item?) => ({ ...item, ...(destinations().get(keyOf(item.link)) || {}) });
  const currentPinned = () => !!current() && isPinned(current().link);
  const togglePin = () => current() && (currentPinned() ? unpin(current()) : pin(current()));

  const creates = createMemo(() => (Array.isArray(index()) ? index() : []).filter((i) => i.kind === "new"));
  const createsOf = (app?) => creates().filter((c) => c.app === app.name).slice(0, 8);

  const pinShown = createMemo(() => pins().map(fresh));
  const recentAll = createMemo(() => recent
    .filter((r) => (r.record ? recordReachable(r.entity, destinations()) : destinations().has(keyOf(r.link))) && !isPinned(r.link))
    .map((r) => (r.record ? r : fresh(r))));
  const recentShown = () => recentAll().slice(0, RECENT_SHOWN);

  const onKeyDown = (e?) => {
    if (!["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight"].includes(e.key)) return;
    if (moveFocus(root, e.key)) e.preventDefault();
  };

  // No pins: suggest the pages opened most recently, one click to pin each.
  const suggestions = () => (!pinShown().length ? recentAll().slice(0, 3) : []);
  const drag = (): Drag => (pinShown().length > 1 ? { from: dragFrom, onDrop: move } : null);

  return (
    <div ref={root} onKeyDown={onKeyDown} class="flex min-h-0 w-full flex-1 flex-col">
      <div class="flex shrink-0 justify-end border-b p-2">
        <Link
          award={false}
          bare
          to="/desk"
          title={__("Desk home")}
          class="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
        >
          <HouseIcon class="h-3.5 w-3.5" />{__("Desk")}
        </Link>
      </div>

      {/* Small screens: plain block flow, the whole body scrolls. md: two columns, each scrolling on its own. */}
      <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain md:grid md:grid-cols-[minmax(0,1fr)_15rem] md:overflow-hidden">
        <div class="flex flex-col gap-3 p-2 md:min-h-0 md:overflow-y-auto md:overscroll-contain">
          <Show when={props.apps.length > 0}>
            <section>
              <SectionTitle>{__("Apps")}</SectionTitle>
              <div class="grid grid-cols-4 gap-1">
                <For each={props.apps}>
                  {(app) => {
                    const home = homePath(app);
                    const pinned = () => isPinned(home);
                    return (
                      <AppTile
                        app={app}
                        active={app.name === props.activeApp?.name}
                        badge={badges()[app.name]}
                        creates={createsOf(app)}
                        pinned={pinned()}
                        onPin={() => (pinned() ? unpin({ link: home }) : pin({ link: home, label: appLabel(app), icon: app.icon }))}
                      />
                    );
                  }}
                </For>
              </div>
            </section>
          </Show>

          <section class={cn(props.apps.length > 0 && "border-t pt-3")}>
            <SectionTitle
              icon={PinIcon}
              action={
                <Show when={current()}>
                  <button
                    type="button"
                    onClick={togglePin}
                    class="flex min-w-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-xs text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
                    title={currentPinned() ? __("Unpin {0}", [itemText(current())]) : __("Pin {0}", [itemText(current())])}
                  >
                    <Show when={currentPinned()} fallback={<PinIcon class="h-3.5 w-3.5 shrink-0" />}><PinOffIcon class="h-3.5 w-3.5 shrink-0" /></Show>
                    <span class="truncate">{currentPinned() ? __("Unpin this page") : __("Pin this page")}</span>
                  </button>
                </Show>
              }
            >
              {__("Pinned")}
            </SectionTitle>
            <Show
              when={pinShown().length}
              fallback={
                <Show
                  when={suggestions().length}
                  fallback={<p class="px-2 py-2 text-xs text-muted-foreground">{__("Nothing pinned yet. Open a page and pin it from here.")}</p>}
                >
                  <div class="flex flex-col gap-1">
                    <p class="px-2 pb-1 text-xs text-muted-foreground">{__("Nothing pinned yet. Pin the pages you use most:")}</p>
                    <For each={suggestions()}>
                      {(s) => (
                        <div class="flex items-center gap-2 rounded-md px-2 py-1 text-sm hover:bg-secondary/40">
                          <ItemIcon icon={s.icon} class="h-4 w-4 shrink-0 text-muted-foreground" />
                          <span class="min-w-0 flex-1 truncate">{itemText(s)}</span>
                          <button
                            type="button"
                            data-launcher-item=""
                            onClick={() => pin(s)}
                            class="flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-xs text-primary hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                          >
                            <PinIcon class="h-3 w-3" />{__("Pin")}
                          </button>
                        </div>
                      )}
                    </For>
                  </div>
                </Show>
              }
            >
              <div class="grid grid-cols-4 gap-1 sm:grid-cols-6">
                <For each={pinShown()}>{(p, i) => <PinTile item={p} index={i()} onUnpin={unpin} drag={drag()} />}</For>
              </div>
            </Show>
          </section>
        </div>

        <Show when={recentShown().length > 0}>
          <aside class="flex flex-col gap-3 border-t p-2 md:min-h-0 md:overflow-y-auto md:overscroll-contain md:border-l md:border-t-0">
            <div>
              <SectionTitle icon={HistoryIcon}>{__("Recent")}</SectionTitle>
              <For each={recentShown()}>{(r) => <PageRow item={r} />}</For>
            </div>
          </aside>
        </Show>
      </div>
    </div>
  );
}

/**
 * Phones and tablets: the launcher over the whole screen below the top bar, the
 * same place the app chip's module panel opens. The top bar stays live: the logo
 * closes it again, the app chip swaps it for the app's modules.
 */
function LauncherPanel(props: { apps: any[]; activeApp?: any }) {
  const ref: { current: HTMLElement | null } = { current: null };
  useScrollLock();
  usePanelFocus(ref);
  onSettled(() => {
    const onKeyDown = (e?) => e.key === "Escape" && closeLauncher();
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  return (
    <Portal>
      <div
        ref={(el) => (ref.current = el)}
        role="dialog"
        aria-label={__("Apps and pages")}
        tabindex={-1}
        class="fixed inset-x-0 bottom-0 top-header-height z-40 flex flex-col border-t bg-background pb-[env(safe-area-inset-bottom)] outline-none animate-in fade-in-0 slide-in-from-top-2 motion-reduce:animate-none"
      >
        <AppLauncher apps={props.apps} activeApp={props.activeApp} open />
      </div>
    </Portal>
  );
}

/** Apps of the desk menu the user can reach (with modules), in menu order. */
function useDeskApps() {
  const workspace = useWorkspace();
  return () => (Array.isArray(workspace.__META__?.menu_data) ? workspace.__META__.menu_data : []).filter((app) => app.modules?.length);
}

/** The Start button's face: the company's mark when it has one (white label), else the Loopar logo. */
function StartMark(props: { class?: string }) {
  const workspace = useWorkspace();
  const mark = () => workspace.__META__?.brand_mark;
  return (
    <Show
      when={mark()}
      fallback={<img src={versioned("/assets/public/images/logo-dark-min.svg")} alt={__("Loopar")} class={cn("relative", props.class)} loading="lazy" decoding="async" />}
    >
      <img src={mark()} alt="" class={cn("relative rounded-md object-contain", props.class)} loading="lazy" decoding="async" />
    </Show>
  );
}

/**
 * The logo in the top bar as the desk's Start button, on a translucent primary tile
 * (a solid fill made the logo's own colors unreadable): opens the launcher (also
 * Mod+J from anywhere) — a popover on lg, a panel below the top bar on smaller screens. It pulses until the
 * user opens it for the first time (per browser). Also records the pages the user
 * opens, for the launcher's Recent list, and closes the launcher on navigation.
 */
export function DeskLauncher() {
  const apps = useDeskApps();
  const activeApp = useActiveApp(apps);
  const open = () => !!openStore.get();
  const desktop = useIsDesktop();
  const location = useLocation();
  // Rendered as "Ctrl" on the server; corrected after mount to avoid a hydration mismatch.
  const [modKey, setModKey] = createSignal("Ctrl");
  // Discovery pulse until the first open. Starts "seen" so SSR and the first client render match.
  const [seen, setSeen] = createSignal(true);
  useTrackRecentPages();

  createEffect(() => location().pathname + location().search, () => { closeLauncher(); });

  onSettled(() => {
    if (/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)) setModKey("⌘");
    try {
      setSeen(window.localStorage.getItem(SEEN_KEY) === "1");
    } catch {
      // Storage unavailable: no pulse.
    }
    // Mod+J opens the launcher from anywhere in the desk (Mod+K is the command palette).
    const onKeyDown = (e?) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "j") {
        e.preventDefault();
        toggleLauncher();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  createEffect(
    () => open() && !seen(),
    (first) => {
      if (!first) return;
      setSeen(true);
      try {
        window.localStorage.setItem(SEEN_KEY, "1");
      } catch {
        // Storage unavailable: it pulses again next load.
      }
    },
  );

  return (
    <>
      <Popover open={open() && desktop()} onOpenChange={(v) => openStore.set(v)} placement="bottom-start" gutter={4} overflowPadding={8}>
        <PopoverTrigger
          as="button"
          type="button"
          onClick={(e) => { if (!desktop()) { e.preventDefault(); toggleLauncher(); } }}
          title={`${__("Apps and pages")} (${modKey()}+J)`}
          aria-label={__("Apps and pages")}
          aria-keyshortcuts="Meta+J Control+J"
          class={cn(
            "relative flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-primary/15 ring-1 ring-inset ring-primary/40 transition-colors hover:bg-primary/25",
            open() && "bg-primary/25 ring-primary/70"
          )}
        >
          <Show when={!seen()}><span aria-hidden="true" class="pointer-events-none absolute inset-0 animate-ping rounded-lg bg-primary/50 motion-reduce:hidden" /></Show>
          <StartMark class="h-6 w-6" />
        </PopoverTrigger>
        <PopoverContent class={LAUNCHER_POPOVER}>
          <AppLauncher apps={apps()} activeApp={activeApp()} open={open() && desktop()} />
        </PopoverContent>
      </Popover>
      <Show when={!desktop() && open()}><LauncherPanel apps={apps()} activeApp={activeApp()} /></Show>
    </>
  );
}
