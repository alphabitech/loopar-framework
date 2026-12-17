import { useEffect, useMemo, useState } from "react";
import { ChevronLeftIcon, HistoryIcon, HouseIcon, LayoutDashboardIcon } from "@@tools/icons";
import { useLocation } from "react-router";
import { cn } from "@cn/lib/utils";
import { Link } from "@link";
import { __ } from "@global/i18n";
import { SideNavItem } from "./side-nav-item";
import { APP_HOME, homePath } from "./apps";
import { readRecent } from "./launcher-store";
import { useSidebarAnchor } from "./desk-context";
import { useWorkspace } from "@workspace/workspace-context";

const RECENT_IN_APP = 5;

/** The app's home page, first entry of its module list. */
function HomeItem({ app, compact, anchor }: Record<string, any>) {
  const location = useLocation();
  const { pathname, search } = anchor || location;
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
function DashboardItem({ dashboard, compact, anchor }: Record<string, any>) {
  const location = useLocation();
  const { pathname, search } = anchor || location;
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

/** The entities an app's menu reaches (`/desk/<Entity>/…` links of its modules). */
function appEntities(app?) {
  const entities = new Set<any>();
  for (const module of app?.modules || []) {
    for (const doc of [...(module.docs || []), ...(module.sections || []).flatMap((s) => s.docs || [])]) {
      const match = /^\/desk\/([^/?]+)/.exec(doc?.link || "");
      if (match) entities.add(decodeURIComponent(match[1]));
    }
  }
  return entities;
}

/**
 * The records of this app the user opened last (from the launcher's recents,
 * per browser): the shortest way back to the invoice or customer they were on.
 */
function AppRecents({ app }: Record<string, any>) {
  const { pathname, search } = useLocation();
  const entities = useMemo(() => appEntities(app), [app]);
  const [items, setItems] = useState([]);

  // localStorage: read after mount (the server has none), again on every navigation.
  useEffect(() => {
    setItems(readRecent().filter((r) => r.record && entities.has(r.entity)).slice(0, RECENT_IN_APP));
  }, [entities, pathname, search]);

  if (!items.length) return null;
  return (
    <>
      <li className="mt-4 flex items-center gap-1.5 px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        <HistoryIcon className="h-3.5 w-3.5" />{__("Recent")}
      </li>
      {items.map((item) => (
        <li key={item.link}>
          <Link
            award={false}
            to={item.link}
            title={`${item.label} · ${__(item.sub)}`}
            className="flex w-full justify-start rounded-md py-1.5 text-left text-sm hover:bg-slate-300/50 dark:hover:bg-slate-700/80"
          >
            <span className="min-w-0 flex-1 truncate">
              {item.label} <span className="text-muted-foreground">· {__(item.sub)}</span>
            </span>
          </Link>
        </li>
      ))}
    </>
  );
}

/**
 * The active app's navigation: its home, its modules, its sidebar dashboards
 * and (expanded) the records of it opened last. Used by the sidebar and the app panel.
 */
export function ModuleList({ app, compact }: Record<string, any>) {
  const { __META__ } = useWorkspace();
  const apps = (Array.isArray(__META__?.menu_data) ? __META__.menu_data : []).filter(a => a.modules?.length);
  const anchor = useSidebarAnchor(apps);
  return (
    <ul className={cn("flex flex-col gap-1", compact ? "mt-3 px-1" : "px-1")}>
      {app && <HomeItem app={app} compact={compact} anchor={anchor} />}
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
          anchor={anchor}
          className="rounded-md py-2 hover:bg-slate-300/50 dark:hover:bg-slate-700/80"
        />
      ))}
      {(app?.dashboards || []).length > 0 && !compact && (
        <li className="mt-4 px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{__("Dashboards")}</li>
      )}
      {(app?.dashboards || []).map(d => <DashboardItem key={d.name} dashboard={d} compact={compact} anchor={anchor} />)}
      {app && !compact && <AppRecents app={app} />}
    </ul>
  );
}
