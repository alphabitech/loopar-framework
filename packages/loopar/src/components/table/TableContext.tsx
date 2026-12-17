import { createEffect, createMemo, createSignal, createUniqueId, untrack } from "solid-js";
import type { JSX } from "@solidjs/web";
import elementManage from "@@tools/element-manage";
import { TableContext } from "./table-context";
import loopar, { useRealtime } from "loopar";
import { DropdownListGridActions } from "./DropdownListGridActions";
import { Checkbox } from "@cn/components/ui/checkbox";
import { Button } from "@cn/components/ui/button";
import { TrashIcon } from "@@tools/icons";
import Emitter from '@services/emitter/emitter';
import { useWorkspace } from "@workspace/workspace-context";
import { LIST_SETTING_ENTITY, normalizeListSettings, formatSort, resolveListColumns } from "@global/list-settings";
import { REPORT_PARAMS } from "@global/list-report";
import { downloadText } from "./list-url";
import { __ } from "@global/i18n";

/**
 * Table state of a list or a child table: its rows, the selection, the
 * pagination and sort the server applied, the user's list settings. The
 * context value reads live (getters).
 */
export const TableProvider = (props: Record<string, any> & { children?: JSX.Element }) => {
  const initial = () => props.initialDocument || {};
  const [Document, setDocument] = createSignal<any>(untrack(initial));
  const [selectedRows, setSelectedRows] = createSignal<string[]>([]);
  const [pagination, setPagination] = createSignal<any>(untrack(() => initial().pagination) || {});
  const workspace = useWorkspace();
  const currentUrl = () => workspace.pathname;

  createEffect(() => initial().pagination, (p) => { setPagination(p || {}); });
  createEffect(initial, (doc) => { setDocument(doc); });

  /**
   * List state lives in the URL (`?status=Open&page=2`): searching or paging
   * navigates, and the workspace fetches the data for the new URL. Links can
   * be shared, reloaded and walked with back/forward.
   */
  const urlWith = (mutate?) => {
    const [path, query = ""] = String(currentUrl() || "").split("?");
    const params = new URLSearchParams(query);
    mutate(params);
    const next = params.toString();
    return next ? `${path}?${next}` : path;
  };

  const sameUrl = (a?, b?) => {
    const [pa, qa = ""] = String(a || "").split("?");
    const [pb, qb = ""] = String(b || "").split("?");
    return pa === pb && new URLSearchParams(qa).toString() === new URLSearchParams(qb).toString();
  };

  const setPage = (page?) => {
    const next = urlWith((params) => page > 1 ? params.set("page", String(page)) : params.delete("page"));
    if (!sameUrl(next, currentUrl())) workspace.navigate(next);
  };

  // Only a server list (it has pagination) sorts and keeps per-user settings;
  // a form table holds local rows.
  const isServerList = () => !!initial().pagination;

  /**
   * The user's settings for this list (global/list-settings.ts): column
   * order, hidden / extra columns, widths and sort. They come with the list
   * and are saved as the user changes them.
   */
  const [listSettings, setListSettings] = createSignal<any>(normalizeListSettings(untrack(() => initial().list_settings)));
  let settings = untrack(listSettings);

  createEffect(
    () => JSON.stringify(initial().list_settings ?? null),
    () => {
      const next = normalizeListSettings(untrack(() => initial().list_settings));
      settings = next;
      setListSettings(next);
    },
  );

  /** Applies `patch` now and saves it; `reload` fetches the list again afterwards (new columns need their data). */
  const saveListSettings = async (patch?, { reload = false }: Record<string, any> = {}) => {
    const next = normalizeListSettings({ ...settings, ...patch });
    settings = next;
    setListSettings(next);
    try {
      // Background save: no screen freeze, no error toast.
      await loopar.call(LIST_SETTING_ENTITY, "save", {
        body: { entity: Document().Entity?.name, settings: next },
        freeze: false,
        notifyError: false,
      });
    } catch (e) {
      // Not saved (e.g. the app is not updated yet): the change still applies to this view.
      console.warn("[list] settings not saved:", e?.message || e);
    }
    if (reload) workspace.refresh();
    return next;
  };

  // Order of the list as the server applied it: `[{ field, dir }]`, first criterion first.
  const sort = () => (Array.isArray(pagination()?.sort) ? pagination().sort : []);

  /**
   * Header click: the column cycles ascending → descending → not sorted
   * within the current sort, so columns add up in the order they are clicked
   * (sort by plan, then by status) and each one leaves on its own. `only`
   * (shift+click) sorts by that column alone. Saved for the user and written
   * to the URL (`?sort=plan,-status`). Always back to page 1.
   */
  const toggleSort = async (field?, only = false) => {
    const current = sort().find((s) => s.field === field);
    const cycled = !current ? { field, dir: "asc" } : current.dir === "asc" ? { field, dir: "desc" } : null;

    let nextSort;
    if (only) {
      nextSort = [sort().length === 1 && cycled ? cycled : { field, dir: "asc" }];
    } else {
      nextSort = !current
        ? [...sort(), cycled]
        : sort().flatMap((s) => (s.field === field ? (cycled ? [cycled] : []) : [s]));
    }

    // Saved first: without `?sort=` the server falls back to the saved sort.
    await saveListSettings({ sort: nextSort });

    const next = urlWith((params) => {
      nextSort.length ? params.set("sort", formatSort(nextSort)) : params.delete("sort");
      params.delete("page");
    });
    sameUrl(next, currentUrl()) ? workspace.refresh() : workspace.navigate(next);
  };

  const [rows, setRows] = createSignal<any[]>(untrack(() => props.rows) || []);
  const tableId = createUniqueId();
  const rowRefs: Record<string, any> = {};

  createEffect(() => props.rows, (r) => { setRows(r || []); });

  // Only a server list (it has pagination) reloads; a form table holds local rows.
  useRealtime(() => `${Document().Entity?.name}.changed`, () => {
    if (isServerList()) workspace.refresh();
  });

  const baseColumns = createMemo(() => {
    const parseElements = (elements = []) =>
      elements.map((el) => [{ ...el }, ...parseElements(el.elements || [])]).flat();
    const STRUCTURE = loopar.utils.JSONparse(Document().Entity?.doc_structure, []);
    return parseElements(STRUCTURE);
  });

  const selectRow = (row?, checked?) => {
    setSelectedRows((prev) => (checked
      ? Array.from(new Set([...prev, row.name]))
      : prev.filter((r) => r !== row.name)));
    Emitter.emit("onSelect", { row, checked });
  };

  const toggleRowSelect = (row?) => selectRow(row, !selectedRows().includes(row.name));

  const addRow = () => {
    const newRows = [...rows()];
    const maxId = loopar.utils.getArrayMax(newRows, "id") || 0;
    newRows.push({ id: maxId + 1, name: elementManage.uuid() });
    setRows(newRows);
  };

  const selectAllVisibleRows = (checked = true) => {
    setSelectedRows(checked ? (rows() || []).map((r) => r.name) : []);
  };

  /** `values`: `{ field: value }`; null/empty removes the filter. Always back to page 1. */
  const search = (values: Record<string, any> = {}) => {
    const next = urlWith((params) => {
      for (const [key, value] of Object.entries(values || {})) {
        const v = value == null ? "" : String(value).trim();
        v === "" ? params.delete(key) : params.set(key, v);
      }
      params.delete("page");
    });
    // Typing refines the same search: replace, don't stack history entries.
    if (!sameUrl(next, currentUrl())) workspace.navigate(next, { replace: true });
  };

  const rowsCount = () => rows().length;
  const selectedCount = () => selectedRows().length;

  const selectorAllStatus = () => {
    if (rowsCount() > 0 && selectedCount() > 0 && selectedCount() < rowsCount()) return "indeterminate";
    if (rowsCount() > 0 && selectedCount() === rowsCount()) return true;
    return false;
  };

  const deleteOnServer = async (row?) => {
    loopar.confirm(`Are you sure you want to delete ${row.name}?`, async () => {
      await loopar.call(Document().Entity.name, "delete", { query: { name: row.name } });
    });
  };

  const deleteRow = (row?, onServer = false) => {
    if (!row) return;
    if (onServer) return deleteOnServer(row);
    setSelectedRows((prev) => prev.filter((r) => r !== row.name));
    setRows((prev) => prev.filter((r) => r.name !== row.name));
    props.onDeleteRow?.();
  };

  const bulkRemoveOnServer = () => {
    loopar.confirm(
      `Are you sure you want to delete [${selectedRows().join(", ")}] ${Document().Entity?.name || "documents"}?`,
      async () => {
        await loopar.call(Document().Entity.name, "bulkDelete", { body: { names: selectedRows() } });
      },
    );
  };

  const bulkRemove = (onServer = false) => {
    if (!selectedRows().length) {
      return loopar.dialog({ type: "warning", title: "Warning", message: "Please select at least one row to delete." });
    }
    if (onServer) return bulkRemoveOnServer();
    const selected = selectedRows();
    setRows((prev) => prev.filter((r) => !selected.includes(r.name)));
    setSelectedRows([]);
    props.onDeleteRow?.();
  };

  /**
   * Downloads the list as CSV (`{Entity}/export`): the selected records, or
   * every record the list's filters match; the columns the user sees, in
   * their order, sorted as the list is.
   */
  const exportCsv = async () => {
    const params = new URLSearchParams(String(currentUrl() || "").split("?")[1] || "");
    ["page", "preloaded", "workspace", ...REPORT_PARAMS].forEach((key) => params.delete(key));
    const fields = resolveListColumns(baseColumns(), settings).map((col) => col.data.name);

    const result = await loopar.call(Document().Entity.name, "export", {
      query: Object.fromEntries(params),
      body: { fields, ...(selectedRows().length ? { names: selectedRows() } : {}) },
    });
    if (!result?.csv) return;
    downloadText(result.filename || "export.csv", result.csv);
    if (result.truncated) {
      loopar.notify(`The export holds the first ${result.rows} records. Add filters to export the rest.`, "warn");
    }
  };

  /**
   * Row checkbox column. Its header holds the select-all menu and may span the
   * next columns (`colSpan`, for columns without a title). `header: false`
   * leaves the header empty: the view shows the menu elsewhere (its toolbar).
   * `header: "checkbox"` holds only the select-all checkbox, over its own
   * column: nothing in it grows with the selection (child tables, whose
   * actions live under the table).
   */
  const selectorCol = ({ colSpan, deleteOnServer, header = true }: Record<string, any> = {}) => {
    const checkboxOnly = header === "checkbox";
    return {
      data: {
        name: "selector",
        label: () => (checkboxOnly
          ? (
            <div class="flex items-center justify-center">
              <Checkbox
                aria-label={__("Select all rows")}
                checked={selectorAllStatus() === true}
                indeterminate={selectorAllStatus() === "indeterminate"}
                onCheckedChange={(checked) => selectAllVisibleRows(checked === true)}
              />
            </div>
          )
          : header ? <DropdownListGridActions deleteOnServer={deleteOnServer} /> : null),
      },
      headProps: {
        class: checkboxOnly ? "w-10 !px-2 py-2" : "w-10 p-2",
        colspan: checkboxOnly ? 1 : (colSpan || 2),
      },
      // `!px-2`: the base TableCell drops the right padding of a cell holding a
      // checkbox, which pushes it off-center.
      cellProps: { class: "align-middle w-10 !px-2 py-2" },
      render: (row?) => (
        <div class="flex items-center justify-center">
          <Checkbox onCheckedChange={(checked) => selectRow(row, checked)} checked={selectedRows().includes(row.name)} />
        </div>
      ),
    };
  };

  const value = {
    get Document() { return Document(); },
    get rows() { return rows(); },
    setRows,
    setDocument,
    addRow,
    toggleRowSelect,
    get selectedRows() { return selectedRows(); },
    setSelectedRows,
    get docRef() { return props.docRef || {}; },
    /** Moves a row of a child table (drag and drop): the table's form does it. */
    get moveRow() { return props.moveRow; },
    get rowsCount() { return rowsCount(); },
    get selectedCount() { return selectedCount(); },
    get selectorAllStatus() { return selectorAllStatus(); },
    selectorCol,
    tableId,
    rowRefs,
    get pagination() { return pagination(); },
    setPage,
    get sort() { return sort(); },
    get toggleSort() { return isServerList() ? toggleSort : null; },
    get listSettings() { return listSettings(); },
    get saveListSettings() { return isServerList() ? saveListSettings : null; },
    get exportCsv() { return isServerList() ? exportCsv : null; },
    baseColumns: () => [
      ...baseColumns(),
      {
        class: "align-middle text-right",
        rowsProps: { class: "align-middle text-right" },
        cellProps: { style: { width: "50px" }, class: "align-middle text-center" },
        isCustom: true,
        data: {
          name: "actions",
          label: "",
          value: (row?) => (
            <Button variant="outline" onClick={(e) => { e.preventDefault(); deleteRow(row); }}>
              <TrashIcon class="text-red-500" />
            </Button>
          ),
        },
      },
    ],
    selectRow,
    selectAllVisibleRows,
    search,
    deleteRow,
    bulkRemove,
  };

  return <TableContext value={value}>{props.children}</TableContext>;
};
