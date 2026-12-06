"use client"

import { useWorkspace } from "@workspace/workspace-context";
import { useEffect, useRef } from "react";
import { useLocation } from "react-router";
import { useActiveApp, useRevealActive } from "./apps";
import { ModuleList } from "./module-list";

/**
 * Desk sidebar (lg and up): the modules of the active app (Odoo pattern),
 * expanded/collapsed from the app chip in the top bar (or Mod+B). Apps are
 * switched from the launcher (the logo, Mod+J). Below lg there is no sidebar:
 * the app chip opens the same module list as a full-screen panel (app-crumb).
 */
export function SideNav({ items = [] }) {
  const { openNav, toogleSidebarNav } = useWorkspace();
  const apps = items.filter(app => app.modules?.length);
  const activeApp = useActiveApp(apps);
  const listRef = useRef(null);
  const { pathname } = useLocation();
  useRevealActive(listRef, [pathname, activeApp?.name, openNav]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const onKeyDown = (e) => {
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
    <div
      // Below the top bar (which spans the full width).
      // overflow-clip, not hidden: a hidden box is still a scroll container that
      // focus()/scrollIntoView can scroll, with no scrollbar to bring it back.
      className={`fixed inset-y-0 left-0 top-header-height z-30 overflow-clip border-r duration-100 ease-in motion-reduce:transition-none max-lg:hidden ${openNav ? 'w-sidebar-width' : 'w-collapse-sidebar-width'}`}
    >
      <div className="relative flex h-[calc(100dvh-var(--spacing-header-height))] w-full flex-col">
        <div className="relative flex min-h-0 flex-1 flex-col text-sm leading-6">
          <div className="flex min-h-0 flex-1">
            {openNav ? (
              <div ref={listRef} className="flex min-w-0 flex-1 flex-col overflow-auto px-2 pt-2">
                <ModuleList app={activeApp} />
              </div>
            ) : (
              <div ref={listRef} className="flex w-full flex-col items-stretch overflow-auto pt-1">
                <ModuleList app={activeApp} compact />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
