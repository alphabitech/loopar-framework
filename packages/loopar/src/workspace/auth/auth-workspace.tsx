import BaseWorkspace from "@workspace/base/base-workspace";
import { useWorkspace } from "@workspace/workspace-context";
import SystemShell from "../system/system-shell";

export { AuthBackdrop } from "../system/system-shell";

/** Auth pages (login, recovery, 2FA): the system shell with a narrow card. */
export default function AuthWorkspace() {
  const workspace = useWorkspace();

  return (
    <BaseWorkspace>
      <SystemShell width="md">
        <div class="flex flex-col gap-4"><workspace.ActiveView /></div>
      </SystemShell>
    </BaseWorkspace>
  );
}
