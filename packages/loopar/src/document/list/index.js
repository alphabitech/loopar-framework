/**
 * List kind — logic + UI of a list entry:
 *
 *   import { useList, ListLayout } from "@loopar/list";
 *
 *   provider.jsx   ListProvider (mounted by <Entry/> above the view), useList
 *   layout.jsx     <ListLayout/>  desk chrome + List/Grid/Kanban/Calendar/Report
 *   report.jsx     <ReportView/>  the list grouped and aggregated (`?report=…`)
 */
export { ListProvider } from "./provider";
export { useList } from "./list-context";
export { ListLayout } from "./layout";
