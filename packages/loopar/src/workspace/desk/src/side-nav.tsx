import { onSettled, Show } from "solid-js";
import { useWorkspace } from "@workspace/workspace-context";
import { ChevronLeftIcon, ChevronRightIcon } from "@@tools/icons";
import { __ } from "@global/i18n";
import { useLocation } from "@@tools/router/location";
import { useActiveApp, useRevealActive } from "./apps";
import { ModuleList } from "./module-list";

/**
 * Desk sidebar (lg and up): the modules of the active app (Odoo pattern),
 * expanded/collapsed from the app chip in the top bar (or Mod+B). Apps are
 * switched from the launcher (the logo, Mod+J). Below lg there is no sidebar:
 * the app chip opens the same module list as a full-screen panel (app-crumb).
 */
export function SideNav(props: { items?: any[] }) {
  const workspace = useWorkspace();
  const apps = () => (props.items || []).filter((app) => app.modules?.length);
  const activeApp = useActiveApp(apps);
  const list: { current: HTMLDivElement | null } = { current: null };
  const location = useLocation();
  useRevealActive(list, () => [location().pathname, activeApp()?.name, workspace.openNav]);

  onSettled(() => {
    const onKeyDown = (e?) => {
      // Ctrl/Cmd+K belongs to the command palette; Ctrl/Cmd+B toggles the sidebar.
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
        e.preventDefault();
        workspace.toogleSidebarNav();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  return (
    <>
      <div
        // Below the top bar (which spans the full width). `peer`: the edge handle shows while it is hovered.
        // overflow-clip, not hidden: a hidden box is still a scroll container that
        // focus()/scrollIntoView can scroll, with no scrollbar to bring it back.
        class={`peer fixed inset-y-0 left-0 top-header-height z-30 overflow-clip border-r bg-muted/70 dark:bg-black/60 transition-[width] duration-200 ease-out motion-reduce:transition-none max-lg:hidden ${workspace.openNav ? "w-sidebar-width" : "w-collapse-sidebar-width"}`}
      >
        <div class="relative flex h-[calc(100dvh-var(--spacing-header-height))] w-full flex-col">
          <div class="relative flex min-h-0 flex-1 flex-col text-sm leading-6">
            <div class="flex min-h-0 flex-1">
              <Show
                when={workspace.openNav}
                fallback={
                  // Same for the icons: they stay put while the sidebar narrows to them.
                  <div ref={(el) => (list.current = el)} class="flex w-collapse-sidebar-width shrink-0 flex-col items-stretch overflow-auto pt-1">
                    <ModuleList app={activeApp()} compact />
                  </div>
                }
              >
                {/* Laid out at its final width from the first frame: while the sidebar widens, its edge
                    uncovers the text instead of the text reflowing as the box grows. */}
                <div ref={(el) => (list.current = el)} class="flex w-sidebar-width shrink-0 flex-col overflow-auto px-2 pt-2">
                  <ModuleList app={activeApp()} />
                </div>
              </Show>
            </div>
          </div>
        </div>
      </div>
      <EdgeHandle open={!!workspace.openNav} onToggle={workspace.toogleSidebarNav} />
    </>
  );
}

/**
 * Collapse/expand handle on the sidebar's right edge, at mid height (Notion,
 * VS Code): it shows while the sidebar or the handle is hovered or focused. An
 * arrow fits here — it sits on the panel it moves, far from the top bar's trail.
 */
function EdgeHandle(props: { open: boolean; onToggle: () => void }) {
  const label = () => (props.open ? __("Collapse sidebar") : __("Expand sidebar"));
  return (
    <button
      type="button"
      onClick={() => props.onToggle()}
      aria-label={label()}
      title={`${label()} (Ctrl/Cmd+B)`}
      class={`fixed top-1/2 z-40 flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border bg-background text-muted-foreground opacity-0 shadow-sm transition-[opacity,left] duration-200 ease-out hover:text-foreground focus-visible:opacity-100 hover:opacity-100 peer-hover:opacity-100 motion-reduce:transition-none max-lg:hidden ${props.open ? "left-sidebar-width" : "left-collapse-sidebar-width"}`}
    >
      <Show when={props.open} fallback={<ChevronRightIcon class="h-4 w-4" />}><ChevronLeftIcon class="h-4 w-4" /></Show>
    </button>
  );
}
