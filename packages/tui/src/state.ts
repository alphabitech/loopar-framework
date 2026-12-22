/**
 * Shared mutable state of the TUI. One plain object — render() draws it,
 * input handlers mutate it, actions read and update it.
 */

export const NO_SUPERVISOR = process.env.LOOPAR_TUI_NO_SUPERVISOR === "1";

export const state = {
  rows: [], // [{ name, port, domain, env, url, status }]
  selected: 0,
  scroll: 0,
  view: "server", // server | tenants | code | tests (full-screen sections; backups live in the tenants panel)
  mode: "list", // list | create (wizard) | destroy | confirm
  danger: null, // "destroy" | "reset" | "clear" while the name-confirm modal is open
  clearMasters: false, // Clear data: master data goes too (chosen before the name check)
  input: "",
  wizard: null, // { title, steps: [{ key, label, value, validate, default, mask }], idx, onDone }
  confirm: null, // { question, onYes, onNo? }
  message: "",
  messageKind: "info", // info | ok | error
  busy: false,
  help: false, // the `?` window is open (help.ts)
  notice: null, // modal notice: { title, text, kind } (notice.js)
  working: null, // blocking operation: { title, steps, startedAt, changedAt, hidden, frame } (working.js)
  coreStatus: null, // supervisor status of loopar-core: 'online' | 'stopped' | null (unknown)

  // Log stream (logs.ts): the SERVER tab's Logs pane, or a tenant's (embedded)
  logs: null, // { name|null(=all), lines: [{s,text,at?,p?}], follow, scroll, viewH, paths, procs, live }

  // Tests tab (managed by tests.js): { files, cursor, scroll, picked:Set, handle, detailScroll, listH }
  tests: null,
  testRowStart: 0, // first terminal row (1-based) of the test file list
  backupRowStart: 0, // first terminal row (1-based) of the backups tree (tenants panel)

  // Server section (managed by health.ts): processes, core health, system, alerts.
  server: null,

  // Code section (managed by code.ts): build, install, check, console.
  code: null,
  serverMax: false, // the pane fills the tab (metrics hidden)
  serverFocus: "logs", // what ↑↓ move in the Server tab: "logs" | "numbers"
  numbersScroll: 0, // first line shown of the numbers, when they don't all fit
  numbersMax: 0, // set by render: how far they scroll (0: they all fit)
  numbersH: 0, // set by render: lines of numbers shown
  numbersEndY: 0, // set by render: their last terminal row (1-based)

  // Backups of the selected tenant (managed by backups.js, one cached state per tenant):
  // { tenant, rows, cursor, scroll, listH, destination, remoteError, loading, loaded, head, lineage, tree }
  backups: null,

  // Set by render() on every frame; read by the mouse handler.
  rowRegionStart: 0, // first terminal row (1-based) of the tenant table
  buttonRegions: [], // [{ x1, x2, y, y1?, y2?, action }] — footer buttons AND header tabs
  pressed: null, // action of the button under a mouse press (fires on release)
  focus: "sidebar", // tenants view: "sidebar" (tenants) | "panel" (the selected tenant's children)
  panelTab: "backups", // tenants panel body: "backups" | "logs" (the tenant's own log lines)
  panelLogRowStart: 0, // set by render: 1-based first row of the panel's log lines
  sidebarW: 0, // set by render: width of the tenants sidebar
  panelX: 0, // set by render: 1-based first column of the panel
  contentX: 1, // set by render: 1-based first column right of the navigation rail
  tableH: 10, // rows per table page (set by render; PgUp/PgDn use it)
};

/** Button/tab under (x, y). Regions may span several rows (y1..y2). */
export function findButton(x, y) {
  return state.buttonRegions.find((r) =>
    y >= (r.y1 ?? r.y) && y <= (r.y2 ?? r.y) && x >= r.x1 && x <= r.x2) || null;
}
