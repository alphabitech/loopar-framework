import BaseWorkspace from "@workspace/base/base-workspace";
import { SideNav } from './src/side-nav';
import { TopNav } from "./src/top-nav";
import { SignedInElsewhere } from "./src/signed-in-elsewhere";
import { Assistant } from "@assistant";
import { useWorkspace, useWorkspaceNav } from "@workspace/workspace-context";
import { usePersist } from "@services/persist-state";
import { DOCK_WIDTH, dockWidth } from "../../components/dock/dock-store";

export default function DeskWorkspace(props?){
  const {ActiveView} = useWorkspace();
  const openNav = useWorkspaceNav();
 const menuData = props.menuData || [];

  return (
    <BaseWorkspace menuData={menuData}>
      <DeskFrame menuData={menuData} openNav={openNav}>{ActiveView}</DeskFrame>
    </BaseWorkspace>
  );
}

function DeskFrame({ menuData, openNav, children }: Record<string, any>) {
  // The dock's width, of whichever panel is in it (components/dock).
  const [width] = usePersist(DOCK_WIDTH.key, undefined, { scope: "workspace" });

  return (
      <div
        data-desk-root
        style={{ "--dock-width": dockWidth(width) } as any}
        className="group/desk vaul-drawer-wrapper flex flex-col min-h-screen"
      >
        <meta name="robots" content="noindex, nofollow"/>
        <div className="contents" data-print-hide>
          <TopNav/>
        </div>
        <section
          // The room of the panel in the dock, one at a time.
          className="flex flex-1 flex-col lg:has-[[data-docked-panel]]:pr-[var(--dock-width)] lg:transition-[padding] lg:duration-200 lg:ease-out group-data-[dock-resizing]/desk:transition-none motion-reduce:transition-none print:!pr-0"
        >
          <div className="contents" data-print-hide>
            <SideNav
              items={menuData}
            />
            <Assistant />
          </div>
         <div
            data-print-root
            // overflow-x-clip, not overflow-auto: a scroll container here would break `sticky` in the views
            // (the window scrolls, not this box) — the document header and record panel stick to the viewport.
            // The margin follows the sidebar's width with the same timing (side-nav.jsx), so nothing jumps.
            className={`flex flex-col flex-1 min-w-0 px-4 pt-2 pb-4 overflow-x-clip lg:transition-[margin] lg:duration-200 lg:ease-out motion-reduce:transition-none ${
              openNav ? "lg:ml-sidebar-width" : "lg:ml-collapse-sidebar-width"
            }`}
          >
              <SignedInElsewhere />
              {children}
          </div>
        </section>
      </div>
  )
}