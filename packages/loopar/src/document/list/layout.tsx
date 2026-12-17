import { lazy, Loading, Match, Switch } from "solid-js";
import DeskUI from "../chrome/desk-ui";
import { ListGrid } from "@@table/ListGrid";
import { GridView } from "@@table/GridView";
import { defineLayout } from "../base/define-layout";
import { useList } from "./list-context";
import { useViewOptions } from "../base/view-options-context";

// The special views load when a list shows them.
const KanbanBoard = lazy(() => import("./kanban").then((m) => ({ default: m.KanbanBoard })));
const CalendarView = lazy(() => import("./calendar").then((m) => ({ default: m.CalendarView })));
const ReportView = lazy(() => import("./report").then((m) => ({ default: m.ReportView })));
const TreeView = lazy(() => import("./tree").then((m) => ({ default: m.TreeView })));
const MapListView = lazy(() => import("./map").then((m) => ({ default: m.MapListView })));

/** Desk list: chrome + List/Grid/Tree/Kanban/Calendar/Map/Report (view picked from the list layer). */
export const ListLayout = defineLayout("ListLayout", (props) => {
  const list = useList();
  const options = useViewOptions();
  const ctrl = props.ctrl;
  const custom = () => options.customViews?.[list.viewType];
  // Tree, Kanban, Calendar, Map and Report only on full lists, never on embedded ones.
  const special = () => options.onlyGrid !== true && !options.onlyList;
  const showList = () => (options.onlyGrid === true ? "Grid" : list.viewType) === "List" || options.onlyList;
  const hasSearchForm = () => options.hasSearchForm ?? true;
  const is = (view: string) => list.viewType === view && special();

  return (
    <DeskUI docRef={ctrl} viewTypeToggle={list.viewTypeToggle} setViewType={list.setViewType} viewType={list.viewType} applyView={special() ? list.applyView : undefined}>
      {props.children}
      <Loading>
        <Switch fallback={<GridView hasSearchForm={hasSearchForm()} docRef={ctrl} />}>
          <Match when={custom() && special()}>{custom().render(ctrl)}</Match>
          <Match when={is("Tree")}><TreeView ctrl={ctrl} /></Match>
          <Match when={is("Kanban")}><KanbanBoard ctrl={ctrl} /></Match>
          <Match when={is("Calendar")}><CalendarView ctrl={ctrl} /></Match>
          <Match when={is("Map")}><MapListView ctrl={ctrl} /></Match>
          <Match when={is("Report")}><ReportView ctrl={ctrl} /></Match>
          <Match when={showList()}><ListGrid hasSearchForm={hasSearchForm()} docRef={ctrl} /></Match>
        </Switch>
      </Loading>
    </DeskUI>
  );
});
