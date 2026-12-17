import { Loading, Match, Switch } from "solid-js";
import DeskUI from "../chrome/desk-ui";
import { ListGrid } from "@@table/ListGrid";
import { GridView } from "@@table/GridView";
import { defineLayout } from "../base/define-layout";
import { useList } from "./list-context";
import { useViewOptions } from "../base/view-options-context";

// The special views render on the server too (the URL or the user's choice
// picks them), so they come with the list: the heavy parts they draw (the
// calendar, the map) load in the browser only.
import { KanbanBoard } from "./kanban";
import { CalendarView } from "./calendar";
import { ReportView } from "./report";
import { TreeView } from "./tree";
import { MapListView } from "./map";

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
