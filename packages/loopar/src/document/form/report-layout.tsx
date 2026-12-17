import DeskUI from "../chrome/desk-ui";
import MetaComponent from "@meta-component";
import { defineLayout } from "../base/define-layout";

/** Desk report: chrome + structure, no save. */
export const ReportLayout = defineLayout("ReportLayout", (props) => (
  <DeskUI docRef={props.ctrl}>
    <MetaComponent elements={props.ctrl.__STRUCTURE__} parent={props.ctrl} />
    {props.children}
  </DeskUI>
));
