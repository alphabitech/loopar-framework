"use client"

import { useWorkspace, useWorkspaceNav } from "@workspace/workspace-context";
import { useEffect, useRef } from "react";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { __ } from "@global/i18n";
import { useLocation } from "react-router";
import { useActiveApp, useRevealActive } from "./apps";
import { ModuleList } from "./module-list";

/**
 * Desk sidebar (lg and up): the modules of the active app (Odoo pattern),
 * expanded/collapsed from the app chip in the top bar (or Mod+B). Apps are
 * switched from the launcher (the logo, Mod+J). Below lg there is no sidebar:
 * the app chip opens the same module list as a full-screen panel (app-crumb).
 */
export function SideNav({ items = [] }: Record<string, any>) {
  const { toogleSidebarNav } = useWorkspace();
  const openNav = useWorkspaceNav();
  const apps = items.filter(app => app.modules?.length);
  const activeApp = useActiveApp(apps);
  const listRef = useRef(null);
  const { pathname } = useLocation();
  useRevealActive(listRef, [pathname, activeApp?.name, openNav]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const onKeyDown = (e?) => {
      // Ctrl/Cmd+K belongs to the command palette; Ctrl/Cmd+B toggles the sidebar.
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
        e.preventDefault();
        toogleSidebarNav();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toogleSidebarNav]);

  return (
    <>
    <div
      // Below the top bar (which spans the full width). `peer`: the edge handle shows while it is hovered.
      // overflow-clip, not hidden: a hidden box is still a scroll container that
      // focus()/scrollIntoView can scroll, with no scrollbar to bring it back.
      className={`peer fixed inset-y-0 left-0 top-header-height z-30 overflow-clip border-r bg-muted/70 dark:bg-black/60 transition-[width] duration-200 ease-out motion-reduce:transition-none max-lg:hidden ${openNav ? 'w-sidebar-width' : 'w-collapse-sidebar-width'}`}
    >
      <div className="relative flex h-[calc(100dvh-var(--spacing-header-height))] w-full flex-col">
        <div className="relative flex min-h-0 flex-1 flex-col text-sm leading-6">
          <div className="flex min-h-0 flex-1">
            {openNav ? (
              // Laid out at its final width from the first frame: while the sidebar widens, its edge
              // uncovers the text instead of the text reflowing as the box grows.
              <div ref={listRef} className="flex w-sidebar-width shrink-0 flex-col overflow-auto px-2 pt-2">
                <ModuleList app={activeApp} />
              </div>
            ) : (
              // Same for the icons: they stay put while the sidebar narrows to them.
              <div ref={listRef} className="flex w-collapse-sidebar-width shrink-0 flex-col items-stretch overflow-auto pt-1">
                <ModuleList app={activeApp} compact />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
    <EdgeHandle open={!!openNav} onToggle={toogleSidebarNav} />
    </>
  );
}

/**
 * Collapse/expand handle on the sidebar's right edge, at mid height (Notion,
 * VS Code): it shows while the sidebar or the handle is hovered or focused. An
 * arrow fits here — it sits on the panel it moves, far from the top bar's trail.
 */
function EdgeHandle({ open, onToggle }: Record<string, any>) {
  const label = open ? __("Collapse sidebar") : __("Expand sidebar");
  const Chevron = open ? ChevronLeftIcon : ChevronRightIcon;
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={label}
      title={`${label} (Ctrl/Cmd+B)`}
      className={`fixed top-1/2 z-40 flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border bg-background text-muted-foreground opacity-0 shadow-sm transition-[opacity,left] duration-200 ease-out hover:text-foreground focus-visible:opacity-100 hover:opacity-100 peer-hover:opacity-100 motion-reduce:transition-none max-lg:hidden ${open ? "left-sidebar-width" : "left-collapse-sidebar-width"}`}
    >
      <Chevron className="h-4 w-4" />
    </button>
  );
}
