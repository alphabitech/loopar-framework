import { createMemo, untrack } from "solid-js";
import type { JSX } from "@solidjs/web";
import { usePersist } from "@services/persist-state";
import { useWorkspace } from "@workspace/workspace-context";
import { TableProvider } from "@@table/TableContext";
import { ListContext } from "./list-context";
import { listFields, flatElements, defaultReportSpec } from "@@table/list-fields";
import { queryOf, urlWith } from "@@table/list-url";
import { REPORT_PARAM, REPORT_PARAMS, formatReportSpec } from "@global/list-report";
import { listViews, nextListView, treeOf } from "./views";
import { useViewOptions } from "../base/view-options-context";

/**
 * List middleware: table state (rows, selection, search, pagination) + the
 * view type. List / Grid / Tree / Kanban / Calendar / Map are persisted per user; Report
 * is in the URL (`?report=…`): opening such a link shows the report, picking
 * another view leaves it.
 */
export function ListProvider(props: { ctrl: any; children?: JSX.Element }) {
  // The document's controller: one per mount.
  const ctrl = untrack(() => props.ctrl);
  const Document = () => ctrl.Document;
  const workspace = useWorkspace();
  const currentUrl = () => workspace.pathname;
  const options = useViewOptions();
  // The view a list opens in until the user picks another: the entity's own
  // (`default_list_view`) when it names one other than the plain list; an
  // entity that nests opens as a tree.
  const defaultView = () => {
    const configured = Document().Entity.default_list_view;
    return configured && configured !== "List" ? configured : (treeOf(Document()) ? "Tree" : "List");
  };
  const [viewType, setPersisted] = usePersist(() => Document().Entity.name + "_viewType", untrack(defaultView));

  // Kanban only exists for entities with an active workflow.
  const views = createMemo(() => listViews(Document(), options.customViews));
  const reportInUrl = () => queryOf(currentUrl()).has(REPORT_PARAM);
  const current = () => {
    const fallback = views().includes(defaultView()) && defaultView() !== "Report" ? defaultView() : "List";
    const stored = views().includes(viewType()) && viewType() !== "Report" ? viewType() : fallback;
    return reportInUrl() ? "Report" : stored;
  };

  const setViewType = (view?) => {
    if (view === "Report") {
      if (reportInUrl()) return;
      const doc = Document();
      const fields = listFields(flatElements(doc.Entity?.doc_structure), { recordDates: !!doc.record_dates });
      const report = formatReportSpec(defaultReportSpec(fields, { workflowField: doc.workflow?.field }));
      workspace.navigate(urlWith(currentUrl(), (params) => {
        Object.entries(report).forEach(([key, value]) => params.set(key, value as string));
        params.delete("page");
      }));
      return;
    }
    setPersisted(view);
    if (reportInUrl()) workspace.navigate(urlWith(currentUrl(), (params) => REPORT_PARAMS.forEach((key) => params.delete(key))));
  };

  /** Opens a saved view (`{ view_type, query }`): its view type and the URL query it keeps. */
  const applyView = (view?) => {
    const type = views().includes(view?.view_type) ? view.view_type : "List";
    if (type !== "Report") setPersisted(type);
    const [path] = String(currentUrl() || "").split("?");
    workspace.navigate(view?.query ? `${path}?${view.query}` : path);
  };

  const value = {
    ctrl,
    get viewType() { return current(); },
    setViewType,
    applyView,
    viewTypeToggle: () => setViewType(nextListView(Document(), current(), options.customViews)),
  };

  return (
    <ListContext value={value}>
      <TableProvider initialDocument={Document()} docRef={ctrl} rows={Document().rows}>
        {props.children}
      </TableProvider>
    </ListContext>
  );
}
