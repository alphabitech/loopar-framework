import { ChevronLeftIcon, HouseIcon, LayoutDashboardIcon } from "lucide-react";
import { useLocation } from "react-router";
import { cn } from "@cn/lib/utils";
import { Link } from "@link";
import { __ } from "@global/i18n";
import { SideNavItem } from "./side-nav-item";
import { APP_HOME, homePath } from "./apps";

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

/** The active app's navigation: its home, its modules, its sidebar dashboards. Used by the sidebar and the app panel. */
export function ModuleList({ app, compact }) {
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
