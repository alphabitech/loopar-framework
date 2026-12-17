import { createMemo, For, Show, useContext } from "solid-js";
import type { JSX } from "@solidjs/web";
import { Toolbar, ActionButton, normalizeActions, planActions, type ToolbarNode } from "./toolbar";
import { Trail, TrailEyebrow, moduleCrumbs, homeCrumbs, contextCrumbs } from "./trail";
import { useDeskContext } from "@workspace/desk/src/desk-context";
import { useLocation } from "@@tools/router/location";
import { StateBadge, useWorkflowActions } from "../form/workflow-bar";
import { cn } from "@cn/lib/utils";
import loopar from "loopar";
import { Button } from "@cn/components/ui/button";
import { PlusIcon, SaveIcon, ArrowBigRight, MenuIcon, GridIcon, KanbanIcon, ListTreeIcon, CalendarIcon, MapIcon, ChartColumnIcon, CheckIcon, PrinterIcon, PanelRightIcon, PencilIcon, FileTextIcon, TextCursorInputIcon } from "@@tools/icons";
import { Link } from "@link";
import { useDocument, useViewOptions } from "@loopar/document";
import { canOn } from "@context/permissions";
import { useWorkspace } from "@workspace/workspace-context";
import { BaseFormContext } from "@form-context";
import { listViews, nextListView } from "../list/views";
import { SavedViewsMenu } from "../list/saved-views";
import { ScheduleAction, eventTarget } from "../form/record-events";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@cn/components/ui/dropdown-menu";
import { __ } from "@global/i18n";
import { RecordTranslationsButton, useRecordTranslations } from "../../components/translation/record-translations";

/** Save. Filled (`default`) in the header — the one primary action; callers may pass another variant. */
export const SaveButton = (props: { variant?: string }) => {
  const document = useDocument();
  const options = useViewOptions();
  const docRef = () => document?.docRef;

  return (
    <Show when={docRef() && options.canUpdate && docRef().save}>
      <Button
        variant={(props.variant || "default") as any}
        tabindex={0}
        onClick={(e) => {
          e.preventDefault();
          docRef().save();
        }}
      >
        <SaveIcon class="pr-1" />
        {__("Save")}
      </Button>
    </Show>
  );
};

/** Where "Go to <record>" leads on builders and entities (what the record builds), or null. */
function goToTarget(Document?) {
  const { Entity = {}, data = {} } = Document;
  if (Document.isNew || !data.name) return null;
  if (["Entity", "Builder"].includes(Entity.name)) {
    // Child entities have no route of their own: rows live inside the parent form.
    if (data.is_child === 1 || data.is_child === true) return null;
    return `/desk/${data.name}/${data.is_single ? "update" : "list"}`;
  }
  if (["Page Builder", "View Builder", "Print Format Builder", "Desk Page Builder"].includes(Entity.name)) return `/desk/${data.name}/view`;
  if (Entity.name === "Dashboard") return `/desk/Dashboard/view?name=${encodeURIComponent(data.name)}`;
  return null;
}

/**
 * Rename a meta record (an entity, page, form…): asks the new name, shows what
 * the rename touches (dry run) and applies it. Server: BaseController.actionRename.
 */
const RenameAction = (props: { Document: any }) => {
  const { Entity = {}, name } = props.Document;

  const describe = (plan?) => [
    `Folder: ${plan.folder[0]} → ${plan.folder[1]}`,
    `Files renamed: ${plan.files.length}`,
    plan.ownsTable ? `Table "${plan.from}" → "${plan.to}" (data kept)` : null,
    plan.jsonFiles.length ? `References updated in ${plan.jsonFiles.length} JSON file(s)` : null,
    "References in this database (history, menus, permissions…) are updated; other tenants get it on the app update.",
    plan.codeUsages.length ? `\nNOT changed — review these code usages:\n${plan.codeUsages.join("\n")}` : null,
  ].filter(Boolean).join("\n");

  const run = () => loopar.prompt({
    title: __("Rename {0}", [Entity.name]),
    label: `New name for "${name}"`,
    placeholder: name,
    validate: (value?) => {
      if (!value || !value.trim()) loopar.throw("The new name is required");
      return true;
    },
    ok: async (newName?) => {
      const { rename: plan } = await loopar.call(Entity.name, "rename", { body: { name, new_name: newName.trim(), dry_run: 1 } });
      loopar.confirm({
        title: __("Rename \"{0}\" → \"{1}\"?", [plan.from, plan.to]),
        content: () => <pre class="max-h-80 overflow-auto whitespace-pre-wrap text-xs">{describe(plan)}</pre>,
      }, async () => {
        const { rename: done } = await loopar.call(Entity.name, "rename", { body: { name, new_name: plan.to } });
        loopar.navigate(`/desk/${Entity.name}/update?name=${encodeURIComponent(done.to)}`);
      });
    },
  });

  return (
    <Button variant="ghost" class="w-full justify-start" onClick={run}>
      <TextCursorInputIcon class="pr-1" />
      {__("Rename")}
    </Button>
  );
};

/** Rename applies to saved meta records (entities, pages, forms…) the user may edit. */
const canRename = (Document?, canUpdate?) =>
  !!(Document.Entity?.is_builder && !Document.isNew && Document.name && canUpdate
    && ["update", "view"].includes(Document.meta?.action));

/** "Edit" on a read-only view, for users who may edit the record. */
function editTarget(Document?) {
  const { meta = {}, Entity = {}, data = {} } = Document;
  if (meta.action !== "view" || !Document.name || Entity.is_single || Entity.is_builder || Entity.read_only) return null;
  if (!canOn(Entity.name, "update", data)) return null;
  return `/desk/${Entity.name}/update?name=${encodeURIComponent(Document.name)}`;
}

/** Can this document be printed here? (saved record, form or view, `print` permission) */
function canPrint(Document?) {
  const { meta = {}, Entity = {}, data = {} } = Document;
  if (!["update", "view"].includes(meta.action)) return false;
  if (Document.isNew || !Document.name || Entity.is_single || Entity.is_builder) return false;
  return canOn(Entity.name, "print", data);
}

/**
 * The record behind a print (form if the user may edit it, else the read-only
 * view): the one it was printed for when it prints another record's document
 * (core/document/linked-records.ts).
 */
function recordUrl(Document?) {
  const { Entity = {}, data = {}, name, printedFor } = Document;
  if (printedFor?.entity) return `/desk/${printedFor.entity}/update?name=${encodeURIComponent(printedFor.name)}`;
  const action = canOn(Entity.name, "update", data) ? "update" : "view";
  return `/desk/${Entity.name}/${action}?name=${encodeURIComponent(name)}`;
}

function PrintToggle(props: { Document: any }) {
  // The portal shows records only as their print format: nothing to toggle to.
  const workspace = useWorkspace();
  const Document = () => props.Document;

  return (
    <Show when={workspace?.workspace !== "portal"}>
      <Show
        when={Document().meta?.action === "print" && Document().name}
        fallback={
          <Show when={canPrint(Document())}>
            <Link variant="secondary" class="px-2" to={`/desk/${Document().Entity?.name}/print?name=${encodeURIComponent(Document().name)}`} aria-label={__("Print")} title={__("Print")}>
              <PrinterIcon />
            </Link>
          </Show>
        }
      >
        <Link variant="secondary" class="px-2" to={recordUrl(Document())} aria-label={__("Back to the document")} title={__("Back to the document")}>
          <FileTextIcon />
        </Link>
      </Show>
    </Show>
  );
}

const Pill = (props: { children?: JSX.Element }) => (
  <span class="shrink-0 whitespace-nowrap rounded-md bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-400">
    {props.children}
  </span>
);

/**
 * Save state next to the title, only on editable forms: "Not saved" for a new
 * record, "Unsaved" while the form has changes (cleared when a save resets it)
 * — the same signal as "No changes to save".
 */
const SaveState = (props: { Document: any }) => {
  const form = useContext(BaseFormContext);
  const options = useViewOptions();
  const editable = () => form && options.canUpdate && ["create", "update"].includes(props.Document?.meta?.action);
  const dirty = () => Object.keys(form?.formState.dirtyFields || {}).length > 0;
  return (
    <Show when={editable()}>
      <Show when={!props.Document.isNew} fallback={<Pill>{__("Not saved")}</Pill>}>
        <Show when={dirty()}><Pill>{__("Unsaved")}</Pill></Show>
      </Show>
    </Show>
  );
};

/** Toggle button: shows the view it switches to. */
// Labels are functions: translated on render, in the request's language
// (a module-level __() would freeze the server's language at import time).
const VIEW_BUTTON = {
  List: { icon: () => <MenuIcon />, label: () => __("List view") },
  Grid: { icon: () => <GridIcon />, label: () => __("Grid view") },
  Tree: { icon: () => <ListTreeIcon />, label: () => __("Tree view") },
  Kanban: { icon: () => <KanbanIcon />, label: () => __("Board view") },
  Calendar: { icon: () => <CalendarIcon />, label: () => __("Calendar view") },
  Map: { icon: () => <MapIcon />, label: () => __("Map view") },
  Report: { icon: () => <ChartColumnIcon />, label: () => __("Report view") },
};

/** A view's icon: a render function, a component or an element (custom views). */
const viewIcon = (button: any) => (typeof button.icon === "function" ? button.icon({}) : button.icon);

/**
 * View switch of a list: the button shows the current view and opens a menu
 * to pick another (two views would just toggle).
 */
function ViewSwitch(props: { Document: any; viewType: any; viewTypeToggle?: () => void; setViewType?: (v: string) => void }) {
  const options = useViewOptions();
  const views = () => listViews(props.Document, options.customViews);
  // Built-in views, then the ones the list declares itself (`customViews`).
  const button = (view?) => VIEW_BUTTON[view] || options.customViews?.[view] || VIEW_BUTTON.List;
  const next = () => button(nextListView(props.Document, props.viewType, options.customViews));
  const current = () => button(props.viewType);

  return (
    <Show
      when={views().length > 2 && props.setViewType}
      fallback={
        <Button class="px-2" variant="secondary" onClick={props.viewTypeToggle} title={__("Toggle view")}>
          {viewIcon(next())}
          <span class="lp-menu-label pl-1">{next().label()}</span>
        </Button>
      }
    >
      <DropdownMenu placement="bottom-end">
        <DropdownMenuTrigger as={Button} class="px-2" variant="secondary" title={__("Change view")}>
          {viewIcon(current())}
          <span class="lp-menu-label pl-1">{current().label()}</span>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <For each={views()}>
            {(view) => (
              <DropdownMenuItem onSelect={() => props.setViewType(view)} class="gap-2 [&_svg]:size-4">
                {viewIcon(button(view))}
                <span class="flex-1">{button(view).label()}</span>
                <Show when={view === props.viewType}><CheckIcon class="text-muted-foreground" /></Show>
              </DropdownMenuItem>
            )}
          </For>
        </DropdownMenuContent>
      </DropdownMenu>
    </Show>
  );
}

/**
 * Where the page sits: app › module › entity list (› record on its print).
 * Ancestors only — the page itself is the title.
 */
function trailOf(Document?, contextName?, apps?, search?, context?) {
  const { Entity = {}, name } = Document;
  const home = homeCrumbs(apps, Document, search);
  if (home) return home;
  if (Document.__MODULE__) {
    const moduleName = Document.__MODULE__.name || Document.__MODULE__;
    // The module itself closes the trail (active): the top bar already shows the app.
    return moduleCrumbs(apps, moduleName);
  }

  const crumbs = contextCrumbs(apps, context, Entity.module);
  // A print made for another record sits under that record.
  const owner = contextName === "print" && Document.printedFor?.entity ? Document.printedFor : null;
  if (["form", "view", "print"].includes(contextName) && Entity.name && !Entity.is_single) {
    const listOf = owner?.entity || Entity.name;
    crumbs.push({ label: __(listOf), to: `/desk/${listOf}/list` });
  }
  if (contextName === "print" && name) crumbs.push({ label: owner?.name || name, to: recordUrl(Document) });
  return crumbs;
}

function headerTitle(Document?, contextName?) {
  const { Entity = {}, data = {} } = Document;
  if (Document.__MODULE__) return __(Document.__MODULE__.description || Document.__MODULE__.name || Document.__MODULE__);
  if (contextName === "print") return __("Print");
  if (contextName === "list" || contextName === "module" || Entity.is_single) return __(Entity.name);
  if (Document.isNew) return __("New {0}", [__(Entity.name)]);
  return Document.name || data.name || __(Entity.name);
}

/** Record state next to the title: the view's `status` option, else the workflow state. */
function StatusBadge(props: { status: any; workflow: any }) {
  const value = () => {
    const v = typeof props.status === "function" ? props.status() : props.status;
    return v ? (typeof v === "string" ? { label: v } : v) : null;
  };
  return (
    <Show
      when={value()}
      fallback={<Show when={props.workflow}><StateBadge state={props.workflow.state} color={props.workflow.color} class="shrink-0" /></Show>}
    >
      <Show when={value().label}><StateBadge state={__(value().label)} color={value().color} class="shrink-0" /></Show>
    </Show>
  );
}

const PanelToggle = (props: { panel: any }) => (
  <Button
    variant="secondary"
    // Pressed look without a second filled button next to the primary.
    class={cn("px-2", props.panel.open && "bg-accent text-accent-foreground ring-1 ring-border")}
    onClick={(e) => { e.preventDefault(); props.panel.toggle(); }}
    aria-pressed={props.panel.open ? "true" : "false"}
    aria-label={__("Details")}
    title={__("Details")}
  >
    <PanelRightIcon />
  </Button>
);

/**
 * Document header:
 *   1. breadcrumbs — where the page sits, in the desk top bar from lg (not in
 *      modals); below lg a small label over the title
 *   2. title + status · toolbar — sticky under the top bar; the toolbar drops below the title when both don't fit
 *   3. `headerTabs` (view option) — always visible, scrolls sideways on narrow screens
 */
export function AppBar(props: Record<string, any>) {
  const options = useViewOptions();
  const document = useDocument();
  const workspace = useWorkspace();
  const location = useLocation();
  const inModal = () => !!document?.inModal;
  const docRef = () => document?.docRef;
  const apps = () => (Array.isArray(workspace?.__META__?.menu_data) ? workspace.__META__.menu_data : []);
  const deskContext = useDeskContext(() => apps().filter((app) => app.modules?.length));
  const Document = () => props.Document || {};
  const meta = () => Document().meta || {};
  const Entity = () => Document().Entity || {};

  const contextName = () => (["create", "update"].includes(meta().action) ? "form" : meta().action);
  const isList = () => contextName() === "list";
  const title = () => headerTitle(Document(), contextName());
  const crumbs = createMemo(() => (!inModal() && props.hasBreadcrumb !== false
    ? trailOf(Document(), contextName(), apps(), location().search, deskContext())
    : []));

  const workflow = useWorkflowActions(Document);

  // Also on read-only views: a builder locked in production still leads to what it builds.
  const goTo = () => ((options.canUpdate || meta().action === "view") ? goToTarget(Document()) : null);
  const edit = () => editTarget(Document());
  const recordTranslations = useRecordTranslations();

  const list = () => [
    ...workflow.actions,
    ...normalizeActions(options.actions || {}),
    ...(goTo() ? [{
      key: "__goto", pin: true, icon: ArrowBigRight, to: goTo(),
      label: __("Go to {0}", [__(loopar.utils.Capitalize(Document().data?.name))]),
    }] : []),
    // Read-only view: Edit is the primary unless the view names another one.
    ...(edit() ? [{ key: "__edit", primary: true, icon: PencilIcon, label: __("Edit"), to: edit() }] : []),
    // Read-only entities: records come from the app's flows — no New.
    ...(isList() && !Entity().read_only ? [{
      key: "__new", primary: true, fallback: true, icon: PlusIcon, label: __("New"), to: `/desk/${Entity().name}/create`,
    }] : []),
    ...(isList() && props.applyView && options.hasListSettings !== false && options.onlyGrid !== true && options.onlyList !== true ? [{
      key: "__savedviews",
      render: () => <SavedViewsMenu Document={Document()} viewType={props.viewType} applyView={props.applyView} />,
    }] : []),
    ...(isList() && options.onlyGrid !== true && options.onlyList !== true ? [{
      key: "__viewtype",
      render: () => <ViewSwitch Document={Document()} viewType={props.viewType} viewTypeToggle={props.viewTypeToggle} setViewType={props.setViewType} />,
    }] : []),
  ];

  // An editable form keeps Save as its primary; the view's primaries lead the row.
  const hasSave = () => !!(options.canUpdate && docRef()?.save && !isList() && ["form", "view"].includes(contextName()) && !edit());
  const planned = createMemo(() => planActions(list(), { keepPrimary: hasSave() }));

  const utilities = createMemo((): [string, ToolbarNode][] => [
    ...(!inModal() && eventTarget(Document()) ? [["__schedule", () => <ScheduleAction Document={Document()} />] as [string, ToolbarNode]] : []),
    ...(recordTranslations && options.canUpdate ? [["__translations", () => <RecordTranslationsButton />] as [string, ToolbarNode]] : []),
  ]);
  const toggles = createMemo((): [string, ToolbarNode][] => [
    ["__print", () => <PrintToggle Document={Document()} />],
    ...(props.panel?.available ? [["__panel", () => <PanelToggle panel={props.panel} />] as [string, ToolbarNode]] : []),
  ]);
  const menu = (): [string, ToolbarNode][] => (canRename(Document(), options.canUpdate) ? [["__rename", () => <RenameAction Document={Document()} />]] : []);

  const primary = (): ToolbarNode => (hasSave()
    ? () => <SaveButton />
    : planned().primary ? () => <ActionButton action={planned().primary} variant="default" /> : null);
  const tabs = createMemo(() => (typeof options.headerTabs === "function" ? options.headerTabs() : options.headerTabs));

  // A fragment: the title row must be a direct child of the document column to
  // stay sticky through the whole document (inside a <header> it would leave with it).
  return (
    <>
      <Trail items={crumbs()} />
      <div
        data-print-hide
        // Sticky under the top bar: Save, the actions and the panel toggle stay at hand on long documents.
        class={cn(
          // top: below the top bar and its 1px border. py-2 keeps the same room above and
          // below while stuck; unstuck, -mt-2 cancels the desk content's pt-2 so the
          // buttons stay centered between the top bar and this row's border.
          "sticky z-30 -mx-2 flex flex-row flex-wrap items-center gap-x-3 gap-y-2 bg-background/95 px-2 py-2 backdrop-blur-sm",
          // A modal scrolls its own box (no desk top bar above): stick to its top edge.
          inModal() ? "top-0" : "top-[calc(var(--spacing-header-height)+1px)] sm:-mt-2",
          !tabs() && "border-b"
        )}
      >
        {/* The title keeps at least 8rem on phones (the toolbar shares its row), 16rem from sm: past that, the toolbar wraps below it. */}
        <div class="flex min-w-0 flex-[1_1_8rem] flex-col sm:flex-[1_1_16rem]">
          {/* Below lg: where the page sits, over the title (from lg it is in the top bar). */}
          <Show when={crumbs().length > 0}><TrailEyebrow items={crumbs()} /></Show>
          <div class="flex min-w-0 flex-row items-center gap-2">
            <h1 class="truncate text-xl font-semibold" title={typeof title() === "string" ? title() : undefined}>{title()}</h1>
            <StatusBadge status={options.status} workflow={workflow.state} />
            <span class="flex shrink-0 empty:hidden"><SaveState Document={Document()} /></span>
          </div>
        </div>
        <Toolbar
          // Compact row: every action (buttons and links from any view) at h-9; icons keep their size.
          class="ml-auto [&_:is(a,button)]:h-9"
          actions={planned()}
          utilities={utilities()}
          toggles={toggles()}
          menu={menu()}
          primary={primary()}
        />
      </div>
      <Show when={tabs()}><div class="-mt-3 min-w-0 overflow-x-auto border-b" data-print-hide>{tabs()}</div></Show>
      {workflow.modal()}
    </>
  );
}
