import MetaComponent from "@meta-component";
import { defineLayout } from "../base/define-layout";
import { PageTrail } from "../chrome/trail";

/** Page document (web or desk): structure + history; in the desk, its trail in the top bar. */
export const PageLayout = defineLayout("PageLayout", (props) => (
  <>
    <PageTrail />
    <MetaComponent elements={props.ctrl.__STRUCTURE__} parent={props.ctrl} />
    {props.children}
    {props.ctrl.getDocumentHistory?.(true)}
  </>
));
