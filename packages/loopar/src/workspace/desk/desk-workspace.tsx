import BaseWorkspace from "@workspace/base/base-workspace";
import { SideNav } from "./src/side-nav";
import { TopNav } from "./src/top-nav";
import { useWorkspace } from "@workspace/workspace-context";

export default function DeskWorkspace(props?) {
  const workspace = useWorkspace();
  const menuData = () => props.menuData || [];

  return (
    <BaseWorkspace menuData={menuData()}>
      <div class="vaul-drawer-wrapper flex flex-col min-h-screen">
        <meta name="robots" content="noindex, nofollow" />
        <div class="contents" data-print-hide>
          <TopNav />
        </div>
        <section class="flex flex-col flex-1">
          <div class="contents" data-print-hide>
            <SideNav items={menuData()} />
          </div>
          <div
            data-print-root
            // overflow-x-clip, not overflow-auto: a scroll container here would break `sticky` in the views
            // (the window scrolls, not this box) — the document header and record panel stick to the viewport.
            // The margin follows the sidebar's width with the same timing (side-nav), so nothing jumps.
            class={`flex flex-col flex-1 min-w-0 px-4 pt-2 pb-4 overflow-x-clip lg:transition-[margin] lg:duration-200 lg:ease-out motion-reduce:transition-none ${
              workspace.openNav ? "lg:ml-sidebar-width" : "lg:ml-collapse-sidebar-width"
            }`}
          >
            <workspace.ActiveView />
          </div>
        </section>
      </div>
    </BaseWorkspace>
  );
}
