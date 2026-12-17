import BaseWorkspace from "@workspace/base/base-workspace";
import { ModalViews } from "./modal-workspace";

/**
 * The modal's mini-workspace rendered in place (no dialog around it): a
 * record's form inside a side panel, e.g. an evaluation filled in during a
 * video interview. Same in-memory navigation as the modal.
 */
export function PanelWorkspace(props?) {
  return (
    <BaseWorkspace menuData={props.menuData || []}>
      <ModalViews />
    </BaseWorkspace>
  );
}
