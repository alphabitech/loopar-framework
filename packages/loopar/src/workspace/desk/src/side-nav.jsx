"use client"

import { SideNavItem } from "./side-nav-item";
import { useWorkspace } from "@workspace/workspace-context";
import { ChevronLeftIcon, HouseIcon, LayoutDashboardIcon, PanelLeftCloseIcon, PanelLeftOpenIcon } from "lucide-react";
import { useEffect } from "react";
import { useLocation } from "react-router";
import { cn } from "@cn/lib/utils";
import { Link } from "@link";
import { MainNav } from "./main-nav";
import { APP_HOME, homePath, useActiveApp } from "./apps";
import { DrawerAppPicker } from "./launcher";
import { __ } from "@global/i18n";
import { versioned } from "@global/assets-version";

/** Brand + drawer toggle (phones only: on lg both live in the top bar). */
function PanelTop() {
  return (
    <div className="flex h-header-height shrink-0 items-center justify-between gap-1 lg:hidden">
      <Link award={false} bare to="/desk" title={__("Desk")} className="flex items-center px-1">
        <img src={versioned("/assets/public/images/logo-dark-min.svg")} alt={__("Loopar")} className="h-7 w-8" loading="lazy" decoding="async" />
      </Link>
      <MainNav logo={false} />
    </div>
  );
}


/** The app's home page, first entry of its module list. */
function HomeItem({ app, compact }) {
  const { pathname, search } = useLocation();
  const segment = decodeURIComponent(pathname.split("/")[2] || "");
  const active = app.home
    ? segment === app.home
    : segment === APP_HOME && new URLSearchParams(search).get("app") === app.name;

  return (
    <li>
      <Link
        award={false}
        to={homePath(app)}
        active={active}
        className={cn(
          "flex w-full rounded-md py-2 hover:bg-slate-300/50 dark:hover:bg-slate-700/80",
          compact ? "h-auto flex-col items-center text-center" : "justify-start text-left"
        )}
      >
        <HouseIcon className={compact ? "h-6 w-8 shrink-0" : "mr-2 h-6 w-6 shrink-0"} />
        {compact ? <small className="w-full truncate">{__("Home")}</small> : <span className="min-w-0 flex-1">{__("Home")}</span>}
      </Link>
    </li>
  );
}

/** A dashboard pinned to the app's sidebar (Dashboard: app + "Show in sidebar"). */
function DashboardItem({ dashboard, compact }) {
  const { pathname, search } = useLocation();
  const active = decodeURIComponent(pathname.split("/")[2] || "") === "Dashboard"
    && new URLSearchParams(search).get("name") === dashboard.name;

  return (
    <li>
      <Link
        award={false}
        to={`/desk/Dashboard/view?name=${encodeURIComponent(dashboard.name)}`}
        active={active}
        title={dashboard.description || dashboard.name}
        className={cn(
          "flex w-full rounded-md py-2 hover:bg-slate-300/50 dark:hover:bg-slate-700/80",
          compact ? "h-auto flex-col items-center text-center" : "justify-start text-left"
        )}
      >
        <LayoutDashboardIcon className={compact ? "h-6 w-8 shrink-0" : "mr-2 h-6 w-6 shrink-0"} />
        {compact
          ? <small className="w-full truncate">{dashboard.name}</small>
          : <span className="min-w-0 flex-1 truncate">{dashboard.name}</span>}
      </Link>
    </li>
  );
}

function ModuleList({ app, compact }) {
  return (
    <ul className={cn("flex flex-col gap-1", compact ? "mt-3 px-1" : "px-1")}>
      {app && <HomeItem app={app} compact={compact} />}
      {(app?.modules || []).map((module, key) => (
        <SideNavItem
          key={module.link ?? module.description ?? key}
          active={!!module.link}
          disabled={module.disabled}
          external={module.external}
          icon={module.icon}
          DefaultIcon={ChevronLeftIcon}
          path={module.link}
          to={module.direct}
          submodules={module.submodules}
          title={__(module.description)}
          compact={compact}
          className="rounded-md py-2 hover:bg-slate-300/50 dark:hover:bg-slate-700/80"
        />
      ))}
      {(app?.dashboards || []).length > 0 && !compact && (
        <li className="mt-4 px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{__("Dashboards")}</li>
      )}
      {(app?.dashboards || []).map(d => <DashboardItem key={d.name} dashboard={d} compact={compact} />)}
    </ul>
  );
}

/** Collapse/expand toggle at the foot of the sidebar (lg; Mod+B). Phones use the drawer's ☰/✕. */
function SidebarToggle({ compact }) {
  const { openNav, setOpenNav } = useWorkspace();
  const ToggleIcon = openNav ? PanelLeftCloseIcon : PanelLeftOpenIcon;
  const label = openNav ? __("Collapse sidebar") : __("Expand sidebar");

  return (
    <div className="hidden shrink-0 border-t p-1 lg:block">
      <button
        type="button"
        onClick={() => setOpenNav(!openNav)}
        title={`${label} (Ctrl/Cmd+B)`}
        aria-label={label}
        className={cn(
          "flex w-full items-center gap-2 rounded-md py-2 text-sm text-muted-foreground hover:bg-secondary/60 hover:text-foreground",
          compact ? "justify-center" : "px-2"
        )}
      >
        <ToggleIcon className="h-5 w-5 shrink-0" />
        {!compact && <span className="truncate">{label}</span>}
      </button>
    </div>
  );
}

/**
 * Desk sidebar: the modules of the active app (Odoo pattern). Apps are
 * switched from the launcher — the logo (Mod+J), or the drawer's app picker
 * on small screens. On lg the collapse toggle sits at its foot.
 */
export function SideNav({ items = [] }) {
  const { openNav, setOpenNav, toogleSidebarNav } = useWorkspace();
  const apps = items.filter(app => app.modules?.length);
  const activeApp = useActiveApp(apps);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const onKeyDown = (e) => {
      // Ctrl/Cmd+K belongs to the command palette; Ctrl/Cmd+B toggles the sidebar.
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
        e.preventDefault();
        toogleSidebarNav();
      }
      if (e.key === "Escape") setOpenNav();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toogleSidebarNav, setOpenNav]);

  return (
    <div
      // lg: below the top bar (which spans the full width); phones: a full-height drawer over it.
      // overflow-clip, not hidden: a hidden box is still a scroll container that
      // focus()/scrollIntoView can scroll, with no scrollbar to bring it back.
      className={`fixed inset-0 z-50 overflow-clip duration-100 ease-in bg-popover/90 lg:top-header-height lg:z-30 lg:bg-transparent border-r ${openNav ? '!w-sidebar-width lg:!w-sidebar-width' : 'w-0 lg:!w-collapse-sidebar-width'}`}
    >
      <div
        className={`fixed inset-0 backdrop-blur-sm ${!openNav && "hidden"} lg:hidden`}
        aria-hidden="true"
        data-headlessui-state
        onClick={() => setOpenNav(false)}
      />
      <div className="relative flex h-dvh w-full flex-col bg-background lg:h-[calc(100dvh-var(--spacing-header-height))] lg:bg-transparent">
        <div className="relative flex min-h-0 flex-1 flex-col lg:text-sm lg:leading-6">
          <div className="flex min-h-0 flex-1">
            {openNav ? (
              <>
                <div className="flex min-w-0 flex-1 flex-col overflow-auto px-2 lg:pt-2">
                  <PanelTop />
                  {activeApp && <DrawerAppPicker apps={apps} activeApp={activeApp} />}
                  <ModuleList app={activeApp} />
                </div>
              </>
            ) : (
              <div className="flex w-full flex-col items-stretch overflow-auto lg:pt-1">
                <div className="flex h-header-height shrink-0 items-center justify-center lg:hidden">
                  <MainNav logo={false} />
                </div>
                <ModuleList app={activeApp} compact />
              </div>
            )}
          </div>
          <SidebarToggle compact={!openNav} />
        </div>
      </div>
    </div>
  );
}
