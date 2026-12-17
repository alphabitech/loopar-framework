import { createMemo, createSignal, For, Show } from "solid-js";
import { Dynamic } from "@solidjs/web";
import loopar from "loopar";
import { useLocation } from "@@tools/router/location";
import { cn } from "@cn/lib/utils";
import { Link } from "@link";
import Icon from "@icon";
import { BrushIcon, ChevronDownIcon, ChevronUpIcon, FileCogIcon, LayoutDashboardIcon, LayoutGridIcon, ListIcon } from "@@tools/icons";
import { useWorkspace } from "@workspace/workspace-context";
import { useDocument } from "@loopar/document";
import { useDesigner } from "@context/designer-context";
import { __ } from "@global/i18n";

/** Documents a card shows before "See all" (they come ranked: the most related lists first). */
const DEFAULT_LIMIT = 10;

const KIND_ICON = { list: ListIcon, single: FileCogIcon, page: LayoutDashboardIcon };

/** "my_module" → "My module": submodules come by name. */
const humanize = (name?) => {
  const s = String(name || "").replace(/[-_]+/g, " ").trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
};

const PLACEHOLDER = {
  name: "app",
  description: "App",
  modules: [1, 2, 3].map(i => ({
    link: "",
    description: `Module ${i}`,
    icon: "LayoutGrid",
    docs: [{ name: "Document", kind: "list", link: "" }, { name: "Settings", kind: "single", link: "" }],
    sections: [],
  })),
};

/**
 * The app this element shows: the one set in the editor, else `?app=` (the
 * App Home every app without a home of its own opens), else the app whose
 * home is this page.
 */
function useApp(data: () => Record<string, any>) {
  const workspace = useWorkspace();
  const document = useDocument();
  const location = useLocation();

  return () => {
    const apps = Array.isArray(workspace.__META__?.menu_data) ? workspace.__META__.menu_data : [];
    const page = document?.Document?.Entity?.name;
    const fromQuery = new URLSearchParams(location().search).get("app");
    const d = data();
    return (d.app && apps.find((a) => a.name === d.app))
      || (fromQuery && apps.find((a) => a.name === fromQuery))
      || (!d.app && !fromQuery && apps.find((a) => a.home === page))
      || null;
  };
}

function DocLink(props: { doc: any; designing: boolean }) {
  const doc = props.doc;
  const body = () => (
    <>
      <Dynamic component={KIND_ICON[doc.kind] || ListIcon} class="h-4 w-4 shrink-0 text-muted-foreground group-hover:text-primary" />
      <span class={cn("min-w-0 flex-1 truncate", doc.edit && !props.designing && "pr-7")}>{__(doc.name)}</span>
    </>
  );
  const cls = "group flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-foreground";
  const open = () => <Link award={false} bare to={doc.link} class={cn(cls, "transition-colors hover:bg-secondary/60 hover:text-foreground")}>{body()}</Link>;

  return (
    <Show when={!props.designing} fallback={<div class={cls}>{body()}</div>}>
      <Show when={doc.edit} fallback={open()}>
        {/* Its definition, for whoever may edit it (the server sends `edit` only then). */}
        <div class="group/doc relative">
          {open()}
          <Link
            award={false}
            bare
            to={doc.edit}
            title={__("Edit definition")}
            aria-label={__("Edit definition")}
            class="absolute right-1 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/doc:opacity-100 focus-visible:opacity-100"
          >
            <BrushIcon class="h-4 w-4" />
          </Link>
        </div>
      </Show>
    </Show>
  );
}

function ModuleCard(props: { module: any; designing: boolean; limit: number }) {
  const module = props.module;
  const title = () => (
    <>
      <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
        <Icon data={{ icon: module.icon || "LayoutGrid" }} class="h-4 w-4" />
      </span>
      <span class="min-w-0 flex-1 truncate font-semibold">{__(module.description)}</span>
    </>
  );
  const titleCls = "flex items-center gap-2 px-2 pb-2 text-foreground";

  // The first `limit` documents (the module's own, then its submodules'); the rest behind "See all".
  const [expanded, setExpanded] = createSignal(false);
  const total = (module.docs || []).length + (module.sections || []).reduce((n, s) => n + s.docs.length, 0);
  const shown = createMemo(() => {
    let budget = expanded() ? Infinity : props.limit;
    const take = (docs?) => {
      const list = docs.slice(0, Math.max(budget, 0));
      budget -= list.length;
      return list;
    };
    const docs = take(module.docs || []);
    const sections = (module.sections || []).map((s) => ({ ...s, docs: take(s.docs) })).filter((s) => s.docs.length);
    return { docs, sections };
  });

  return (
    <section class="mb-4 break-inside-avoid rounded-xl border bg-card p-2">
      <Show when={!props.designing && module.link} fallback={<div class={titleCls}>{title()}</div>}>
        <Link award={false} bare to={`/desk/${module.link}`} title={__("Open module")} class={cn(titleCls, "hover:text-primary")}>{title()}</Link>
      </Show>
      <div class="flex flex-col">
        <For each={shown().docs}>{(doc) => <DocLink doc={doc} designing={props.designing} />}</For>
        <For each={shown().sections}>
          {(section) => (
            <div class="mt-2">
              <h4 class="px-2 pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{__(humanize(section.name))}</h4>
              <For each={section.docs}>{(doc) => <DocLink doc={doc} designing={props.designing} />}</For>
            </div>
          )}
        </For>
        <Show when={total > props.limit}>
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            aria-expanded={expanded() ? "true" : "false"}
            class="mt-1 flex items-center gap-1 rounded-md px-2 py-1.5 text-left text-sm text-muted-foreground transition-colors hover:bg-secondary/60 hover:text-foreground"
          >
            <Show when={expanded()} fallback={<ChevronDownIcon class="h-4 w-4" />}><ChevronUpIcon class="h-4 w-4" /></Show>
            {expanded() ? __("Show less") : __("See all ({0})", [total])}
          </button>
        </Show>
      </div>
    </section>
  );
}

/**
 * Desk page element: every module of an app as a card listing the documents
 * it opens (lists, settings, pages), Frappe-workspace style — any document of
 * the app is one click away. Built from the desk menu, already filtered by the
 * viewer's permissions.
 */
export default function AppLinks(props?) {
  const data = () => props.data || {};
  const designer = useDesigner();
  const found = useApp(data);
  const app = () => found() || (designer?.designerMode ? PLACEHOLDER : null);
  const showHeader = () => loopar.utils.trueValue(data().show_header);
  const limit = () => Math.max(parseInt(data().limit, 10) || DEFAULT_LIMIT, 1);
  const modules = () => (app()?.modules || []).filter((m) => (m.docs || []).length || (m.sections || []).length);

  return (
    <Show when={app()}>
      <div class={cn("w-full", props.class)}>
        <Show when={showHeader()}>
          <header class="mb-6 flex items-center gap-3">
            <span class="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <Show when={app().icon} fallback={<LayoutGridIcon class="h-6 w-6" />}><Icon data={{ icon: app().icon }} class="h-6 w-6" /></Show>
            </span>
            <div class="min-w-0">
              <h1 class="truncate text-2xl font-semibold tracking-tight">{__(humanize(app().name))}</h1>
              <p class="truncate text-sm text-muted-foreground">
                <Show when={app().description && app().description.toLowerCase() !== humanize(app().name).toLowerCase()}>{__(app().description)} · </Show>
                {modules().length} {__(modules().length === 1 ? "module" : "modules")}
              </p>
            </div>
          </header>
        </Show>
        <Show when={data().label}><h3 class="mb-3 font-semibold">{__(data().label)}</h3></Show>
        <Show when={modules().length} fallback={<p class="text-sm text-muted-foreground">{__("Nothing to open here yet.")}</p>}>
          <div class="gap-4 [column-width:16rem]">
            <For each={modules()}>{(m) => <ModuleCard module={m} designing={!!designer?.designerMode} limit={limit()} />}</For>
          </div>
        </Show>
      </div>
    </Show>
  );
}

AppLinks.dontHaveMetaElements = ["name", "text"];

AppLinks.metaFields = () => [
  {
    group: "content",
    elements: {
      app: { element: INPUT, data: { label: "App", description: "Empty = the app this page is the home of (or ?app= in the URL)." } },
      limit: { element: INPUT, data: { label: "Documents per card", format: "int", default_value: DEFAULT_LIMIT, description: "The rest open with \"See all\". Lists come first, the most related ones on top." } },
      show_header: { element: SWITCH, data: { label: "Show header", description: "The app's icon and name above the cards." } },
    },
  },
];
