import DeskUI from "../chrome/desk-ui";
import { ListGrid } from "@@table/ListGrid";
import { GridView } from "@@table/GridView";
import { defineLayout } from "../base/define-layout";
import { useList } from "./list-context";
import { useViewOptions } from "../base/view-options-context";
import { KanbanBoard } from "./kanban";
import { CalendarView } from "./calendar";
import { ReportView } from "./report";
import { TreeView } from "./tree";
import { MapListView } from "./map";

/** Desk list: chrome + List/Grid/Tree/Kanban/Calendar/Map/Report (view picked from the list layer). */
export const ListLayout = defineLayout("ListLayout", ({ ctrl, children }: Record<string, any>) => {
  const { viewType, viewTypeToggle, setViewType, applyView } = useList();
  const { hasSearchForm = true, onlyGrid, onlyList, customViews } = useViewOptions();
  const custom = customViews?.[viewType];
  // Tree, Kanban, Calendar, Map and Report only on full lists, never on embedded ones.
  const special = onlyGrid !== true && !onlyList;
  const showList = (onlyGrid === true ? "Grid" : viewType) === "List" || onlyList;

  return (
    <DeskUI docRef={ctrl} viewTypeToggle={viewTypeToggle} setViewType={setViewType} viewType={viewType} applyView={special ? applyView : undefined}>
      {children}
      {custom && special ? (
        custom.render(ctrl)
      ) : viewType === "Tree" && special ? (
        <TreeView ctrl={ctrl} />
      ) : viewType === "Kanban" && special ? (
        <KanbanBoard ctrl={ctrl} />
      ) : viewType === "Calendar" && special ? (
        <CalendarView ctrl={ctrl} />
      ) : viewType === "Map" && special ? (
        <MapListView ctrl={ctrl} />
      ) : viewType === "Report" && special ? (
        <ReportView ctrl={ctrl} />
      ) : showList ? (
        <ListGrid hasSearchForm={hasSearchForm} docRef={ctrl} />
      ) : (
        <GridView hasSearchForm={hasSearchForm} docRef={ctrl} />
      )}
    </DeskUI>
  );
});
