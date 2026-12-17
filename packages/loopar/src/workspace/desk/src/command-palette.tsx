import { createEffect, createMemo, createSignal, For, onSettled, Show, type Accessor, untrack } from "solid-js";
import type { JSX } from "@solidjs/web";
import { Dynamic } from "@solidjs/web";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@cn/components/ui/command";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@cn/components/ui/dialog";
import {
  ComponentIcon, FileTextIcon, HistoryIcon, HouseIcon, LayoutDashboardIcon,
  ListIcon, Loader2Icon, PlusIcon, SearchIcon, Settings2Icon,
} from "@@tools/icons";
import { useWorkspace } from "@workspace/workspace-context";
import { useSearchIndex } from "./search-index";
import { useDeskContext } from "./desk-context";
import loopar from "loopar";
import { __ } from "@global/i18n";

const RECENT_KEY = "loopar-desk-command-recent";
const RECENT_MAX = 8;
const RESULTS_MAX = 50;
const RECORDS_MAX = 10;

const KIND_ICON = {
  list: ListIcon,
  new: PlusIcon,
  single: Settings2Icon,
  page: FileTextIcon,
  module: ComponentIcon,
  home: HouseIcon,
  dashboard: LayoutDashboardIcon,
  record: FileTextIcon,
  find: SearchIcon,
};

/** Bold part + muted part of each entry, as in "Customer List" / "New Customer". */
const labelOf = (item?) => {
  switch (item.kind) {
    case "list": return { strong: __(item.entity), rest: __("List") };
    case "new": return { lead: __("New"), strong: __(item.entity) };
    case "module": return { strong: __(item.title), rest: __("Module") };
    case "home": return { strong: __(item.title), rest: __("Home") };
    case "dashboard": return { strong: item.title, rest: __("Dashboard") };
    case "record": return { lead: __(item.entity), strong: item.title };
    case "find": return { lead: __("Find"), strong: item.title, rest: __("in {0} list", [__(item.entity)]) };
    default: return { strong: __(item.entity) };
  }
};

const textOf = (item?) => {
  const { lead, strong, rest } = labelOf(item);
  return [lead, strong, rest].filter(Boolean).join(" ");
};

const readRecent = () => {
  try {
    const value = JSON.parse(window.localStorage.getItem(RECENT_KEY) || "[]");
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
};

const writeRecent = (items?) => {
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(items));
  } catch {
    // Storage unavailable (private mode, blocked): recents are a convenience.
  }
};

/**
 * Score of an entry for a query: every token must appear in the label; a
 * label that starts with the query ranks first, then token at a word start.
 */
const score = (text?, query?, tokens?) => {
  const t = text.toLowerCase();
  if (!tokens.every(tok => t.includes(tok))) return -1;
  if (t.startsWith(query)) return 3;
  if (tokens.every(tok => t.startsWith(tok) || t.includes(` ${tok}`))) return 2;
  return 1;
};

/** Every destination of the palette: modules/homes/dashboards from the menu + entities from the index. */
function useEntries() {
  const workspace = useWorkspace();
  const index = useSearchIndex();

  return createMemo(() => {
    const menu = workspace.__META__?.menu_data;
    const apps = Array.isArray(menu) ? menu : [];
    const appTitle = Object.fromEntries(apps.map((a) => [a.name, a.description || a.name]));
    const entries = [];
    const seen = new Set<any>();
    const push = (item?) => {
      if (seen.has(item.link)) return;
      seen.add(item.link);
      entries.push({ ...item, appTitle: appTitle[item.app] || item.app || "" });
    };

    for (const app of apps) {
      // Every app is reachable by name: its Desk Page, else the generic App Home.
      push({
        kind: "home",
        title: app.description || app.name,
        app: app.name,
        link: app.home ? `/desk/${app.home}/view` : `/desk/App Home/view?app=${encodeURIComponent(app.name)}`,
      });
      for (const m of app.modules || []) {
        if (m.link) push({ kind: "module", title: m.description || m.link, app: app.name, link: `/desk/${m.link}` });
      }
      for (const d of app.dashboards || []) {
        push({ kind: "dashboard", title: d.name, app: app.name, link: `/desk/Dashboard/view?name=${encodeURIComponent(d.name)}` });
      }
    }
    const idx = index();
    for (const item of Array.isArray(idx) ? idx : []) push(item);

    return entries.map((e) => ({ ...e, text: textOf(e) }));
  });
}

/**
 * "<entity> <term>" searches records of that entity (longest entity name that
 * prefixes the query) through the entity's own `search` action, which already
 * applies the user's permissions and owner scope.
 */
function useRecordSearch(query: Accessor<string>, entries: Accessor<any[]>) {
  const [records, setRecords] = createSignal<any[]>([]);
  const [loading, setLoading] = createSignal(false);

  const target = createMemo(() => {
    const raw = query();
    const q = raw.toLowerCase();
    let best = null;
    for (const e of entries()) {
      if (e.kind !== "list") continue;
      const name = e.entity.toLowerCase();
      if (q.startsWith(`${name} `) && (!best || name.length > best.entity.length)) best = e;
    }
    if (!best) return null;
    const term = raw.slice(best.entity.length).trim();
    return term ? { entity: best.entity, app: best.app, appTitle: best.appTitle, term } : null;
  });

  createEffect(
    () => (target() ? `${target().entity}\u0000${target().term}` : ""),
    () => {
      const t = untrack(target);
      if (!t) {
        setRecords([]);
        setLoading(false);
        return;
      }

      setLoading(true);
      const controller = new AbortController();
      const timer = setTimeout(() => {
        loopar.call(t.entity, "search", {
          query: { q: t.term, page: 1, limit: RECORDS_MAX },
          signal: controller.signal,
          freeze: false,
          notifyError: false,
          success: (r?) => {
            if (controller.signal.aborted) return;
            const titleFields = (r?.title_fields || []).filter((f) => f !== "name");
            setRecords((r?.rows || []).slice(0, RECORDS_MAX).map((row) => {
              const title = titleFields.map((f) => row[f]).filter(Boolean).join(" - ");
              const item = {
                kind: "record",
                entity: t.entity,
                app: t.app,
                appTitle: t.appTitle,
                title: title && title !== row.name ? `${row.name} · ${title}` : row.name,
                link: `/desk/${t.entity}/update?name=${encodeURIComponent(row.name)}`,
              };
              return { ...item, text: textOf(item) };
            }));
            setLoading(false);
          },
          error: () => {
            if (controller.signal.aborted) return;
            setRecords([]);
            setLoading(false);
          },
        });
      }, 250);

      return () => {
        clearTimeout(timer);
        controller.abort();
      };
    },
  );

  return { records, loading, target };
}

/** The entity's list filtered by the term (list state lives in the URL). */
const findInList = (target?) => {
  const item = {
    kind: "find",
    entity: target.entity,
    app: target.app,
    appTitle: target.appTitle,
    title: target.term,
    link: `/desk/${target.entity}/list?name=${encodeURIComponent(target.term)}`,
  };
  return { ...item, text: textOf(item) };
};

function Entry(props: { item: any; onSelect: (item: any) => void }) {
  const label = () => labelOf(props.item);

  return (
    <CommandItem value={props.item.link} onSelect={() => props.onSelect(props.item)} class="gap-3 px-2 py-2.5 [&_svg]:h-4 [&_svg]:w-4">
      <Dynamic component={KIND_ICON[props.item.kind] || FileTextIcon} class="shrink-0 text-muted-foreground" />
      <span class="min-w-0 flex-1 truncate">
        <Show when={label().lead}><span>{label().lead} </span></Show>
        <span class="font-semibold">{label().strong}</span>
        <Show when={label().rest}><span> {label().rest}</span></Show>
      </span>
      <Show when={props.item.appTitle}><span class="shrink-0 text-xs text-muted-foreground">{props.item.appTitle}</span></Show>
    </CommandItem>
  );
}

const Kbd = (props: { children?: JSX.Element }) => (
  <kbd class="pointer-events-none inline-flex h-5 shrink-0 items-center gap-0.5 rounded border bg-background px-1.5 font-mono text-[10px] font-medium text-muted-foreground">{props.children}</kbd>
);

/** Desk command palette (Ctrl/Cmd+K): jump to any list, form, page, module or record. */
export function CommandPalette() {
  const workspace = useWorkspace();
  // The app the user is working in ranks first among equal matches: the desk's one search, aware of where you are.
  const context = useDeskContext(() => (Array.isArray(workspace.__META__?.menu_data) ? workspace.__META__.menu_data : []).filter((a) => a.modules?.length));
  const here = () => context().app?.name;
  const [open, setOpen] = createSignal(false);
  const [query, setQuery] = createSignal("");
  const [recent, setRecent] = createSignal<any[]>([]);
  // Rendered as "Ctrl" on the server; corrected after mount to avoid a hydration mismatch.
  const [modKey, setModKey] = createSignal("Ctrl");
  const entries = useEntries();
  const { records, loading, target } = useRecordSearch(() => query().trim(), entries);

  onSettled(() => {
    if (/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)) setModKey("⌘");
    const onKeyDown = (e?) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  createEffect(open, (isOpen) => {
    if (isOpen) setRecent(readRecent());
    else setQuery("");
  });

  const results = createMemo(() => {
    const q = query().trim().toLowerCase();
    if (!q) return [];
    const tokens = q.split(/\s+/).filter(Boolean);
    const app = here();
    return entries()
      .map((e) => ({ e, s: score(e.text, q, tokens) }))
      .filter((x) => x.s >= 0)
      .sort((a, b) => b.s - a.s || Number(b.e.app === app) - Number(a.e.app === app) || a.e.text.length - b.e.text.length)
      .slice(0, RESULTS_MAX)
      .map((x) => x.e);
  });

  const select = (item?) => {
    const { text, ...stored } = item;
    const next = [stored, ...readRecent().filter((r) => r.link !== item.link)].slice(0, RECENT_MAX);
    writeRecent(next);
    setOpen(false);
    workspace.navigate(item.link);
  };

  const recentItems = () => recent().map((r) => ({ ...r, text: textOf(r) }));
  const empty = () => !query().trim();

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        class="hidden h-9 w-56 shrink-0 items-center gap-2 whitespace-nowrap rounded-md border bg-muted/40 px-3 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:flex"
      >
        <SearchIcon class="h-4 w-4 shrink-0" />
        <span class="flex-1 truncate text-left">{__("Search…")}</span>
        <Kbd>{modKey()}K</Kbd>
      </button>
      <button
        type="button"
        onClick={() => setOpen(true)}
        class="flex h-9 w-9 items-center justify-center rounded-md hover:bg-muted md:hidden"
        aria-label={__("Search")}
      >
        <SearchIcon class="h-5 w-5" />
      </button>

      <Dialog open={open()} onOpenChange={setOpen}>
        <DialogContent class="max-w-2xl overflow-hidden p-0 shadow-lg">
          <DialogTitle class="sr-only">{__("Command palette")}</DialogTitle>
          <DialogDescription class="sr-only">{__("Search lists, forms, pages, modules and records")}</DialogDescription>
          <Command>
            <CommandInput value={query()} onValueChange={setQuery} class="h-12" autofocus placeholder={__("Search lists, pages, modules or records…")} />
            <CommandList class="max-h-[60vh]">
              <Show when={!empty() && !loading() && !results().length && !records().length}>
                <CommandEmpty>{__("No results found.")}</CommandEmpty>
              </Show>

              <Show when={empty() && recentItems().length > 0}>
                <CommandGroup heading={<span class="flex items-center gap-1"><HistoryIcon class="h-3 w-3" />{__("Recent")}</span>}>
                  <For each={recentItems()}>{(item) => <Entry item={item} onSelect={select} />}</For>
                </CommandGroup>
              </Show>
              <Show when={empty() && !recentItems().length}>
                <div class="px-4 py-6 text-center text-sm text-muted-foreground">
                  {__("Type an entity, page or module. Use \"")}<span class="font-medium">{__("Entity term")}</span>{__("\" to find records.")}
                </div>
              </Show>

              <Show when={target()}>
                {(t) => (
                  <CommandGroup heading={`${t().entity} records`}>
                    <Show when={loading()}>
                      <div class="flex items-center gap-2 px-2 py-3 text-sm text-muted-foreground">
                        <Loader2Icon class="h-4 w-4 animate-spin" /> {__("Searching…")}
                      </div>
                    </Show>
                    <Show when={!loading() && !records().length}>
                      <div class="px-2 py-3 text-sm text-muted-foreground">{__("No")} {t().entity} {__("matches \"")}{t().term}".</div>
                    </Show>
                    <For each={records()}>{(item) => <Entry item={item} onSelect={select} />}</For>
                    <Show when={!loading()}><Entry item={findInList(t())} onSelect={select} /></Show>
                  </CommandGroup>
                )}
              </Show>

              <Show when={results().length > 0}>
                <CommandGroup heading={target() ? "Go to" : undefined}>
                  <For each={results()}>{(item) => <Entry item={item} onSelect={select} />}</For>
                </CommandGroup>
              </Show>
            </CommandList>
            <div class="flex flex-wrap items-center gap-x-4 gap-y-1 border-t px-3 py-2 text-xs text-muted-foreground">
              <span class="flex items-center gap-1"><Kbd>↑</Kbd><Kbd>↓</Kbd> {__("to navigate")}</span>
              <span class="flex items-center gap-1"><Kbd>↵</Kbd> {__("to select")}</span>
              <span class="flex items-center gap-1"><Kbd>{__("Esc")}</Kbd> {__("to close")}</span>
            </div>
          </Command>
        </DialogContent>
      </Dialog>
    </>
  );
}
