import { createMemo, omit, untrack } from "solid-js";
import type { JSX } from "@solidjs/web";
import { Dynamic } from "@solidjs/web";
import { useWorkspace } from "@workspace/workspace-context";
import { DocumentProvider, DefaultView } from "./base/provider";
import { DocumentController } from "./controller/document-controller";
import { useController } from "./controller/use-controller";
import { pickViewOptions, pickControllerOverrides, mergeViewOptions } from "./controller/view-options";

/**
 * The chain, top-down (see README.md):
 *
 *   Workspace
 *     └─ <Entry kind>              the door the server chose (Document.entry)
 *          └─ DocumentProvider     base: Document, controller, view options
 *               └─ Middleware      FormProvider | ListProvider | none  (useForm / useList)
 *                    └─ view       client/<entity>-<kind>.jsx if the app ships one, else DefaultView
 *                         └─ <FormLayout/> …  the chrome the view decides to paint
 */

/**
 * Each kind's UI ships in its own chunk, so a web page never downloads the form,
 * list or print machinery (react-hook-form, zod, kanban, icon picker...).
 * `loadEntry(kind)` resolves a kind before its first render — AppSourceLoader
 * awaits it on the server and on the client — so <Entry> renders synchronously:
 * no <Loading>, the SSR markup and the hydration render stay identical.
 */
const kindModules = {
  form:      () => import("./form"),
  list:      () => import("./list"),
  page:      () => import("./page"),
  deskPage:  () => import("./page/desk-page-layout"),
  dashboard: () => import("./page/dashboard-layout"),
  print:     () => import("./print"),
};

const middlewares = {
  form: (m?) => m.form.FormProvider,
  list: (m?) => m.list.ListProvider,
};

/**
 * Per kind: chunks it needs, middleware, layout and what makes the kind different (a view's `config` overrides it).
 * `has*` flags are opt-out (true unless a config/layout says false); `canUpdate` is opt-in, granted here.
 */
export const entries = {
  form:       { modules: ["form"], middleware: "form", layout: (m?) => m.form.FormLayout,   defaults: { canUpdate: true } },
  view:       { modules: ["form"], middleware: "form", layout: (m?) => m.form.FormLayout,   defaults: { canUpdate: false } },
  report:     { modules: ["form"], middleware: "form", layout: (m?) => m.form.ReportLayout },
  print:      { modules: ["form", "print"], middleware: "form", layout: (m?) => m.print.PrintLayout, defaults: { canUpdate: false, hasSidebar: false, hasHistory: false } },
  installer:  { modules: ["form"], middleware: "form", layout: (m?) => m.form.BareLayout,   defaults: { controller: "System", notRequireChanges: true,
                handlers: { install: (ctrl?) => ctrl.send({ action: "install" }), connect: (ctrl?) => ctrl.send({ action: "connect" }) } } },
  auth:       { modules: ["form"], middleware: "form", layout: (m?) => m.form.BareLayout,   defaults: { controller: "Auth" }, form: { schema: false } },
  list:       { modules: ["list"], middleware: "list", layout: (m?) => m.list.ListLayout },
  page:       { modules: ["page"], layout: (m?) => m.page.PageLayout },
  "desk-page": { modules: ["deskPage"], layout: (m?) => m.deskPage.DeskPageLayout, defaults: { hasHistory: false, hasSidebar: false } },
  dashboard:  { modules: ["dashboard"], layout: (m?) => m.dashboard.DashboardLayout, defaults: { hasHistory: false, hasSidebar: false } },
  web:        { modules: ["page"], layout: (m?) => m.page.WebLayout },
  controller: { modules: [], layout: () => null },
};

/**
 * The portal shows records to the people they are about (customers…), not
 * to staff: no bulk selection, no history (internal activity and comments)
 * and lists with the entity's own columns — no column picker or saved views
 * (the server ignores list settings there too). A view's own options still win.
 */
const PORTAL_DEFAULTS = { hasSelectAll: false, hasHistory: false, hasListSettings: false };

const unknownKind = (kind?) => new Error(`Unknown document entry "${kind}" (${Object.keys(entries).join(" | ")})`);

/** The entry of `kind` with its real `layout` and `Provider` (imports its chunks). */
async function resolveEntry(kind?) {
  const entry = entries[kind];
  if (!entry) throw unknownKind(kind);

  const m = Object.fromEntries(await Promise.all(entry.modules.map(async (key) => [key, await kindModules[key]()])));
  return {
    ...entry,
    layout: entry.layout(m),
    Provider: entry.middleware ? middlewares[entry.middleware](m) : null,
    // Form kinds take their controller from the form chunk: FormController
    // (and what it imports) stays out of pages that never show a form.
    Controller: entry.middleware === "form" ? m.form.FormController : DocumentController,
  };
}

/**
 * Resolved kinds. Static per build, so one cache per process.
 *
 * Development: an HMR update that reaches this module (it is not a refresh
 * boundary — it exports `entries` and `loadEntry`) re-runs it, and the
 * mounted <Entry> renders again with the new run. With a fresh, empty cache
 * that render threw "rendered before loadEntry resolved it" and blanked the page
 * until a reload. The cache lives in `import.meta.hot.data`, so it survives the
 * re-run; its kinds are then resolved again with the updated modules.
 */
const loaded: Record<string, any> = import.meta.hot?.data?.loadedEntries ?? {};
if (import.meta.hot) {
  import.meta.hot.data.loadedEntries = loaded;
  for (const kind of Object.keys(loaded)) {
    resolveEntry(kind).then((entry) => { loaded[kind] = entry; }).catch(() => {});
  }
}

export async function loadEntry(kind?) {
  if (loaded[kind]) return loaded[kind];
  loaded[kind] = await resolveEntry(kind);
  return loaded[kind];
}

export function Entry(props: Record<string, any>) {
  // The door is fixed for the mount: the workspace remounts an Entry for another kind.
  const kind = untrack(() => props.kind);
  if (!entries[kind]) throw unknownKind(kind);
  const entry = loaded[kind];
  if (!entry) throw new Error(`Document entry "${kind}" rendered before loadEntry("${kind}") resolved it`);

  const ctrl = useEntryController(entry, props);
  const workspace = useWorkspace();
  const options = createMemo(() => mergeViewOptions(
    pickViewOptions(entry.defaults),
    workspace.workspace === "portal" ? PORTAL_DEFAULTS : null,
    pickViewOptions(props),
  ));

  // `ctrl` keeps its identity for the whole mount (its props are live): a
  // refresh only changes `ctrl.Document`, which the layers below read.
  return (
    <DocumentProvider ctrl={ctrl} Document={ctrl.Document} layout={entry.layout} options={options()}>
      <Middleware entry={entry} ctrl={ctrl} Document={ctrl.Document}>
        {props.children ?? <DefaultView />}
      </Middleware>
    </DocumentProvider>
  );
}

/** The kind's logic layer, above the view (FormProvider | ListProvider | none). */
function Middleware(props: { entry: any; ctrl: any; Document: any; children?: JSX.Element }) {
  const Provider = props.entry.Provider;
  return Provider
    ? <Dynamic component={Provider} ctrl={props.ctrl} Document={props.Document} {...props.entry.form}>{props.children}</Dynamic>
    : props.children;
}

function useEntryController(entry?, props?) {
  // The controller reads the Document through its props: mapped when the
  // view's config maps it (`mapDocument`).
  const Document = createMemo(() => (props.mapDocument ? props.mapDocument(props.Document) : props.Document));
  const ctrlProps = new Proxy(props, {
    get: (target, key) => (key === "Document" ? Document() : target[key]),
  });

  // Static config → resolved once per mount.
  const overrides = untrack(() => ({ ...pickControllerOverrides(entry.defaults), ...pickControllerOverrides(omit(props, "children")) }));

  return useController(entry.Controller, ctrlProps, overrides);
}
