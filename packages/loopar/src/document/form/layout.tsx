import { Show } from "solid-js";
import DeskUI from "../chrome/desk-ui";
import { useDocument } from "../base/document-context";
import { defineLayout } from "../base/define-layout";
import { StructureFields } from "./structure-fields";
import { useViewOptions } from "../base/view-options-context";
import { RecordEvents } from "./record-events";
import { LiveRecord } from "./live-record";
import { DocumentFlow } from "./document-flow";
import { PanelDefaultsContext, FORM_PANEL_DEFAULTS } from "../../components/panel-defaults";

/**
 * Desk form (create/update) and read-only view: chrome + the record's flow (`flow`
 * view option) + structure fields + the record's events + history (in the record
 * panel when there is one); follows changes made elsewhere (LiveRecord). Panels
 * inside a form have no hover/focus effects unless they set them (panel-defaults).
 */
export const FormLayout = defineLayout("FormLayout", (props) => {
  const options = useViewOptions();
  const document = useDocument();
  // With the record panel (desk-ui), history lives there; otherwise at the end of the form.
  const historyInPanel = () => options.hasSidebar !== false && !document.inModal;

  return (
    <DeskUI docRef={props.ctrl}>
      <LiveRecord ctrl={props.ctrl} />
      <DocumentFlow />
      <PanelDefaultsContext value={FORM_PANEL_DEFAULTS}>
        <StructureFields ctrl={props.ctrl} />
      </PanelDefaultsContext>
      <RecordEvents ctrl={props.ctrl} />
      <Show when={options.hasHistory !== false && !historyInPanel()}>{props.ctrl.getDocumentHistory?.()}</Show>
      {props.children}
    </DeskUI>
  );
});
