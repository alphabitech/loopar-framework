import MetaComponent from "@meta-component";
import { defineLayout } from "../base/define-layout";

/** Web document: structure only, no chrome, no history. */
export const WebLayout = defineLayout("WebLayout", (props) => (
  <>
    <MetaComponent elements={props.ctrl.__STRUCTURE__} parent={props.ctrl} />
    {props.children}
  </>
));
