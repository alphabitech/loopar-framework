# `src/document` — the client document system

Everything that turns a `Document` coming from the server into a screen.
Read it top-down, the way it mounts:

```
Workspace
  └─ <Entry kind>                 Entry.jsx — the door the server chose (Document.entry)
       └─ DocumentProvider        base/ — base: Document, controller, view options
            └─ Middleware         form/provider · list/provider · none — the kind's logic (useForm / useList)
                 └─ view          apps/**/client/<entity>-<kind>.jsx, optional; otherwise DefaultView
                      └─ Layout   form/layout · list/layout · page/layout — the chrome the view paints
```

## Folders

| Folder | What lives there | Public import |
|---|---|---|
| `Entry.jsx` | The chain above + the entry registry (`entries`: chunks, middleware, layout and what differs per kind). Each kind's UI is a lazy chunk resolved by `loadEntry(kind)` before the first render (awaited in `AppSourceLoader`, server and client), so `<Entry>` stays synchronous for SSR | — (used by `loader.jsx`) |
| `base/` | Base layer: `DocumentProvider`, `useDocument`, view options, `Layout` (generic), `DefaultView`, extension hooks | `@loopar/document` |
| `form/` | Form kind: `FormProvider`, `useForm`, `useFormEvents`, `FormLayout`, `ReportLayout`, `BareLayout` | `@loopar/form` |
| `list/` | List kind: `ListProvider`, `useList`, `ListLayout` | `@loopar/list` |
| `page/` | Page kind: `PageLayout`, `WebLayout` (no logic layer) | `@loopar/page` |
| `print/` | Print kind: `PrintLayout`, `PrintHeader`, `PrintStructure`, `formatPrintValue` (automatic print format + paper sheet) | `@loopar/print` |
| `controller/` | `DocumentController`, `FormController` (plain classes), field store, view-options vocabulary, `useController` | internal |
| `chrome/` | Desk UI pieces used by layouts: `DeskUI` (content + record panel: the view's `summary` and the record's activity — sticky beside the content on lg, a drawer below; toggled from the toolbar), `AppBar` (3 rows: breadcrumbs app › module › entity — the closest one after "…" on phones; title + status badge + save state with the `Toolbar`, which wraps below the title when both don't fit (title keeps 16rem); `headerTabs`), `Toolbar` (actions as data: up to 2 secondaries in the row, the rest in "Actions ▾" grouped, destructive last; utility icons; "⋯" for document commands like Rename; one filled primary), `HeaderTabs` (underline tabs for `headerTabs`) | internal |

Kinds (`Document.entry`): `form` `view` `report` `installer` `auth` `print` → form middleware ·
`list` → list middleware · `page` `dashboard` `web` `controller` → base only.
The server picks the kind in the controller (`entry = "list"`); the view file
suffix (`-form`, `-list`, `-view`...) is only a file name.

## Writing a view

A view is a function with no props. It takes what it needs from its kind and
paints its layout with options:

```jsx
import { useDocument } from "@loopar/document";
import { useForm, useFormEvents, FormLayout } from "@loopar/form";

export const config = { hasHistory: false };            // static flags of the entry

export default function AppForm() {
  const { Document } = useDocument();
  const { getValue, setValue } = useForm();

  useFormEvents({ afterSave: (r) => loopar.notify(`Saved ${r.name}`) });

  return (
    <FormLayout
      slots={{ totals: () => <LiveTotals /> }}            // components rendered inside the structure
      actions={{ bump: { label: "Bump", icon: ArrowUp, onClick: bump } }}  // AppBar actions (data)
      summary={<Totals />}                              // record panel
    >
      {/* extra content below the structure */}
    </FormLayout>
  );
}
```

Only flags? `export const config = {...}; export { DefaultView as default } from "@loopar/document";`
No file at all? The entry renders `DefaultView` = its layout with defaults.

| I want to… | Where |
|---|---|
| Fixed flags (`canUpdate`, `hasSidebar`, `hasHistory`, `notRequireChanges`, `mapDocument`) | `export const config` |
| AppBar actions | `{ key: { label, icon, onClick \| to, primary, fallback, pin, group, danger, disabled, title, visible } }` or a function returning one; `render` for a custom control (selects). `primary` = the only filled button (on an editable form Save keeps it and the view's primaries lead the row); the row shows up to 2 secondaries, the rest go to "Actions ▾" by `group`, `danger` last. Workflow transitions join automatically (state as the title badge) |
| Content in the structure (`slot`), AppBar actions, header badge and tabs, record panel, list columns/cards | layout props: `slots`, `actions`, `status` (`"Paid"` or `{ label, color }`), `headerTabs`, `summary`, `columns`, `gridTemplate` |
| React to save / a field change / a JSON button (`data.action`) | `useFormEvents`, `useFieldEvent`, `useHandlers` |
| Read / write values, submit | `useForm()` → `getValue`, `setValue`, `setError`, `save`, `send` |
| Document, `inModal`, the controller itself | `useDocument()` |

Rules: framework API comes through hooks; your own data and callbacks go
through props of your own components. Views never receive props.

## The dock (right side of the desk)

One room on the right for one panel at a time: the record's details, the
designer's panel, the AI assistant (`components/dock`). A panel is drawn where
it belongs, inside `<DockPanel id>`, and offered in the tabs with
`useDockEntry(id, { available, show, hide })`. The page makes room for whatever
says `data-docked-panel` (`desk-workspace`), in the server's HTML too. The width
(`--dock-width`) and what each kind of screen shows (`design`, `record`) are
kept in the workspace's cookie. Never fix another panel to the right edge.

## Hooks reference

All hooks accept inline objects/functions (they keep a ref and subscribe by key), so
they can be called unconditionally at the top of a view.

### `@loopar/document` — every entry

| Hook | Returns / does |
|---|---|
| `useDocument()` | `{ ctrl, Document, name, entity, entityMenu, layout, inModal, onClose, onSaved, sidebarOpen, handleSetSidebarOpen }` |
| `useViewOptions()` | Merged view options (see vocabulary below) |
| `useActions({ name: action })` | AppBar actions (descriptors, see above) while mounted |
| `useHandlers({ name: (ctrl) => … })` | Targets for JSON buttons (`data.action`) |
| `useDocumentConfig({ hasSidebar: false, … })` | Runtime patch of view flags |
| `useFieldEvent(field, event, (e, ctrl) => …)` | Subscribes to a rendered field (`change`, `changed`…) |
| `useFieldMeta(ctrl.fields, name)` | Live meta of one field (visibility, df) |

### `@loopar/form` — form, view, report, installer, auth

`useForm()` → `{ getValue, setValue, setError, getFormValues, getField, save, send,
validate, hasChanges, checkChanges, onFormEvent, ctrl, form }` (`form` = react-hook-form).

`useFormEvents({ … })` — the form lifecycle. Every `send()` (a `save()` or a custom
action from a handler) runs, in order:

```
validate()      built-in field validation (dataInterface per field)
                → `validate` listeners add errors      → dialog + field errors, stops
checkChanges()  unless notRequireChanges                → "No changes to save", stops
beforeSend      (values, ctrl, { action })  return false → stops
beforeSave      same, only from save()
── request ──
success:  form reset → options.success → afterSend → afterSave
error:    options.error → sendError → saveError → loopar.throw if nobody handled it
```

| Event | Signature | Return |
|---|---|---|
| `validate` | `(values, ctrl)` | `"msg"` · `{ field, message }` · array of them · nothing = ok |
| `beforeSend` / `beforeSave` | `(values, ctrl, { action })` | `false` cancels |
| `afterSend` / `afterSave` | `(response, ctrl, { action })` | — |
| `sendError` / `saveError` | `(error, ctrl, { action })` | — |

`values` is `ctrl.getFormValues()`, so a `config.overrides.getFormValues` shapes them too.
There is no `onSave`: the save itself is `save()` from `useForm()`; wrap it with
`before*/after*`, or replace it with `config.overrides.save` when it must change.

```jsx
useFormEvents({
  validate: ({ start, end }) => start > end && { field: "end", message: "End before start" },
  beforeSave: (values) => values.total > 0 || (loopar.notify("Empty order", "warning"), false),
  afterSave: (r) => navigate(`/desk/order/${r.name}/update`),
});
```

### `@loopar/list` — list

`useList()` → table API (`rows`, `selectedRows`, `search`, `setPage`, `deleteRow`, `viewType`,
`setViewType`…) + `ctrl`. Layout: `<ListLayout columns gridTemplate />`.

**Views.** One page (`{Entity}/list`), seen as List · Grid · Board · Calendar · Report
(`list/views.js`). List and Grid draw the page's own rows; the others read data of another
shape from their own action, with the list's filters:

| View | Data action | Notes |
|---|---|---|
| Board | `{Entity}/board?board=<state>&page=N` | needs an active workflow |
| Calendar | `{Entity}/calendar?cal_from=&cal_to=` · `?calendar=unscheduled&page=N` | needs a date field |
| Report | `{Entity}/report?report=…&report_values=…` | `global/list-report.ts` |

`board`, `calendar` and `report` are authorized by the `list` grant and narrowed to the same
records (`core/auth/permission-aliases.ts`). The view type is remembered per user, except
Report, which lives in the URL so it can be shared:
`/desk/Invoice/list?report=customer,due_date.month&report_values=sum.total&report_chart=bar`.

**Filters.** The search form writes bare filters (`?status=Open`: text contains, a choice
matches). The filter panel (`@@table/ListFilters`) writes filters with an operator —
`?total.gte=1000` `?due_date.between=2026-11-01..2026-11-30` `?status.in=Open,Paid`
`?customer.empty=1` (`global/list-filters.ts`). Every view applies both.

**Totals and export.** A list with numeric columns carries `totals` (`{ field: sum }` over
every record the filters match), drawn as the table's last row. `{Entity}/export` (its own
`export` grant) returns the list as CSV — the selected records or every matching one, the
user's columns, the list's order.

**Import.** `{Entity}/import` (its own `import` grant, plus `create` / `update` for what the
rows do) takes a CSV's rows already mapped to fields (`@@table/ImportDialog`): validate
without writing, then insert, or upsert by `name`. Every row is saved through its document
and fails on its own (`core/document/list-import.ts`, `global/list-import.ts`).

**Bulk actions.** On the selected records: `{Entity}/bulkUpdate` sets one field (the
`update` grant), `{Entity}/bulkTransition` runs a workflow action (the `transition` grant) —
`core/document/list-bulk.ts`, `@@table/BulkEditDialog`.

**Saved views.** A name for what the list's URL holds (filters, sort, report) plus the view
type: private, or shared with everyone who can open the list (`Saved View` entity,
`core/document/saved-views.ts`, `list/saved-views.jsx`). Its owner can have a view emailed
on a schedule (daily, weekly, monthly; job `saved-view-emails`): a table inline and the
whole of it as CSV.

**Data reports.** What a list can't group — fields of linked records, child rows, a period against
the one before, formulas — is a `Data Report` record (`global/report-spec.ts`,
`core/document/report-data.ts`, `components/data-report/`). It keeps the question; the figures are
read as whoever looks at them. The `report_card` element puts it in a dashboard.

**Print.** The Report view prints as a sheet (`document/print/print.css`): paper, or the
browser's "Save as PDF".

### Extending the controller

`config.overrides` assigns methods on the controller instance once (the functional
`extends`): `getFormValues(toSave)`, `save(options)`, `initScroll()`… `this` is the
controller. Prefer events; override only when the built-in behaviour must be replaced.

## Options vocabulary (`controller/view-options.js`)

**View options** (React state, read by chrome/layouts): `slots` `actions` `rowActions` `handlers`
`columns` `gridTemplate` `summary` `status` `headerTabs` `canUpdate` `readOnly`
`hasSidebar` `hasHeader` `hasBreadcrumb` `hasHistory` `hasSearchForm` `hasSelectAll`
`hasSelectRow` `disabledSearchFields` `onlyList` `onlyGrid` `titleField` `hasPrint`.
`titleField`: the field that titles a record whose `name` says nothing.
`has*` flags are opt-out: everything is on unless a `config` or a layout prop says `false`.
`canUpdate` is opt-in: only the `form` entry grants it.
`rowActions(row)` → `{ key: node }`: extra entries on top of each list row's "⋯" menu (above Edit/View · Print · Delete).
`readOnly`: fields show their value instead of their control (label + value in an inert box,
formatted like on paper via `@loopar/print`; checkboxes stay, inert). The server turns it on for
records opened with `view` (`Document.readOnly`, set by `BaseController.actionView`); a view's
`config`/props can force it either way. A GET to `update` without the update permission but with
`view` lands on the read-only view (AuthController). On it, "Edit" replaces Save when the user may edit.
Precedence: layout defaults (`defineLayout(name, Body, defaults)`) < entry defaults < view `config`
< hooks (`useActions`, `useHandlers`, `useDocumentConfig`) < layout props.

**Controller options** (applied once on mount): `controller` `notRequireChanges`
`restoreScroll` `overrides` (raw methods, e.g. `getFormValues`) `mapDocument`.

## Field store (`controller/field-store.js`)

`ctrl.fields` keeps the rendered fields: refs (no re-render) and runtime meta
(`setFieldDf`, `on`) as immutable snapshots with subscribers. `Meta.jsx` reads a
field's meta with `useFieldMeta(fields, name)`, so changing one field's
visibility re-renders that field only.

## Printing

Every record can be printed from `/desk/<Entity>/print?name=X` (`BaseController.actionPrint`).
`print` is its own permission (derived from the action like any other), and a
grant with scope `own` only prints the user's records. The AppBar shows **Print**
on a saved record when the user holds it.

The sheet shows, in order of preference:

1. **A Print Format** (`?format=<name>`, else the entity's default) — designed in the
   **Print Format Builder**, saved as app files under `modules/<module>/print-formats/<name>/`
   (type "Print Format", no table). `?format=standard` skips it.
2. **`client/<entity>-print.jsx`** if the app ships one — a regular view that paints `<PrintLayout>`.
3. **The automatic format**: letterhead + `<PrintHeader/>` + `<PrintStructure/>`, built from the
   doc_structure (rows keep their columns, tabs/sections/cards become titled sections,
   form_tables become tables using the child's `in_list_view` columns, empty fields and
   sections are omitted, `hidden`/`print_hide` fields never print). Entity selects print the
   linked record's title (`title_fields`), sent by the action as `linkTitles`.

```jsx
import { PrintLayout, PrintHeader, PrintStructure, LetterheadBlock } from "@loopar/print";

export default function QuotePrint() {
  return (
    <PrintLayout>
      <LetterheadBlock />
      <PrintHeader title="Quotation" />
      <PrintStructure />
      <p className="mt-6 text-sm">Valid for 30 days.</p>
    </PrintLayout>
  );
}
```

**Designing a format** — the Print Format Builder's designer offers the *Print* elements
(only there): `letterhead`, `doc_header`, `doc_field`, `doc_table`, `doc_body` (the automatic
body) and `page_break`, next to layout/content/media. They read the record through
`usePrintRecord()`; in the designer they show placeholders. **Load entity** (button in the builder's form, next to the entity; disabled until one is picked)
drops the entity's own form layout into the designer as print elements — fields → `doc_field`,
form_tables → `doc_table`, cards/tabs → `doc_section`, rows/cols kept — replacing or appending,
as an undoable edit (`Emitter.emit("designer:load", { field, elements, mode })`). Start from the
real view and remove what paper doesn't need. "Go to <Format>" opens
`/desk/<Format>/view?name=<record>` (latest record when omitted): the format on real data.

**Letterhead** — a core entity with the company data (one marked default). A format may pick
one; otherwise the default is used. Code views read it with `useLetterhead()` or
`<LetterheadBlock/>` / `<LetterheadFooter/>` (outside the print entry they fetch the default).

`PrintLayout` owns the paper: sheet width and `@page` follow the paper/orientation of the
format, or the user's pick in the toolbar; inside the sheet the theme tokens are re-pointed to a
light palette. On paper everything marked `data-print-hide` (desk chrome, AppBar) disappears.
PDF: the browser's print dialog ("Save as PDF").
