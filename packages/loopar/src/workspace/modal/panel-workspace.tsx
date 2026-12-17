import BaseWorkspace from "@workspace/base/base-workspace";
import { useWorkspace } from "@workspace/workspace-context";
import { Loader2Icon } from "@@tools/icons";

/**
 * The modal's mini-workspace rendered in place (no dialog around it): a
 * record's form inside a side panel, e.g. an evaluation filled in during a
 * video interview. Same in-memory navigation as the modal.
 */
export function PanelWorkspace(props?) {
  const { ActiveView } = useWorkspace();
  return (
    <BaseWorkspace menuData={props.menuData || []}>
      <div className="space-y-4 p-2">
        {ActiveView?.length ? ActiveView : (
          <div className="flex items-center justify-center py-16">
            <Loader2Icon className="w-8 h-8 animate-spin text-muted-foreground" />
          </div>
        )}
      </div>
    </BaseWorkspace>
  );
}
