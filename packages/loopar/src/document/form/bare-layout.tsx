import MetaComponent from "@meta-component";
import { defineLayout } from "../base/define-layout";

/** Bare structure without desk chrome (installer, auth forms). */
export const BareLayout = defineLayout("BareLayout", (props) => (
  <>
    <MetaComponent elements={props.ctrl.__STRUCTURE__} parent={props.ctrl} />
    {props.children}
  </>
));
