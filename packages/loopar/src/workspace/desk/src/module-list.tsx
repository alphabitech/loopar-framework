import { createMemo, createSignal, createEffect, For, Show } from "solid-js";
import { ChevronLeftIcon, HistoryIcon, HouseIcon, LayoutDashboardIcon } from "@@tools/icons";
import { useLocation } from "@@tools/router/location";
import { cn } from "@cn/lib/utils";
import { Link } from "@link";
import { __ } from "@global/i18n";
import { SideNavItem } from "./side-nav-item";
import { APP_HOME, homePath } from "./apps";
import { readRecent } from "./launcher-store";
import { useSidebarAnchor } from "./desk-context";
import { useWorkspace } from "@workspace/workspace-context";

const RECENT_IN_APP = 5;

type Anchor = () => { pathname: string; search: string; module?: string | null } | null;

/** The app's home page, first entry of its module list. */
function HomeItem(props: { app: any; compact?: boolean; anchor: Anchor }) {
  const location = useLocation();
  const active = () => {
    const { pathname, search } = props.anchor() || location();
    const segment = decodeURIComponent(pathname.split("/")[2] || "");
    return props.app.home
      ? segment === props.app.home
      : segment === APP_HOME && new URLSearchParams(search).get("app") === props.app.name;
  };

  return (
    <li>
      <Link
        award={false}
        to={homePath(props.app)}
        active={active()}
        class={cn(
          "flex w-full rounded-md py-2 hover:bg-slate-300/50 dark:hover:bg-slate-700/80",
          props.compact ? "h-auto flex-col items-center text-center" : "justify-start text-left"
        )}
      >
        <HouseIcon class={props.compact ? "h-6 w-8 shrink-0" : "mr-2 h-6 w-6 shrink-0"} />
        <Show when={props.compact} fallback={<span class="min-w-0 flex-1">{__("Home")}</span>}>
          <small class="w-full truncate">{__("Home")}</small>
        </Show>
      </Link>
    </li>
  );
}

/** A dashboard pinned to the app's sidebar (Dashboard: app + "Show in sidebar"). */
function DashboardItem(props: { dashboard: any; compact?: boolean; anchor: Anchor }) {
  const location = useLocation();
  const active = () => {
    const { pathname, search } = props.anchor() || location();
    return decodeURIComponent(pathname.split("/")[2] || "") === "Dashboard"
      && new URLSearchParams(search).get("name") === props.dashboard.name;
  };

  return (
    <li>
      <Link
        award={false}
        to={`/desk/Dashboard/view?name=${encodeURIComponent(props.dashboard.name)}`}
        active={active()}
        title={props.dashboard.description || props.dashboard.name}
        class={cn(
          "flex w-full rounded-md py-2 hover:bg-slate-300/50 dark:hover:bg-slate-700/80",
          props.compact ? "h-auto flex-col items-center text-center" : "justify-start text-left"
        )}
      >
        <LayoutDashboardIcon class={props.compact ? "h-6 w-8 shrink-0" : "mr-2 h-6 w-6 shrink-0"} />
        <Show when={props.compact} fallback={<span class="min-w-0 flex-1 truncate">{props.dashboard.name}</span>}>
          <small class="w-full truncate">{props.dashboard.name}</small>
        </Show>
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
function AppRecents(props: { app: any }) {
  const location = useLocation();
  const entities = createMemo(() => appEntities(props.app));
  const [items, setItems] = createSignal<any[]>([]);

  // localStorage: read after mount (the server has none), again on every navigation.
  createEffect(
    () => ({ entities: entities(), at: location().pathname + location().search }),
    ({ entities }) => {
      setItems(readRecent().filter((r) => r.record && entities.has(r.entity)).slice(0, RECENT_IN_APP));
    },
  );

  return (
    <Show when={items().length}>
      <li class="mt-4 flex items-center gap-1.5 px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        <HistoryIcon class="h-3.5 w-3.5" />{__("Recent")}
      </li>
      <For each={items()}>
        {(item) => (
          <li>
            <Link
              award={false}
              to={item.link}
              title={`${item.label} · ${__(item.sub)}`}
              class="flex w-full justify-start rounded-md py-1.5 text-left text-sm hover:bg-slate-300/50 dark:hover:bg-slate-700/80"
            >
              <span class="min-w-0 flex-1 truncate">
                {item.label} <span class="text-muted-foreground">· {__(item.sub)}</span>
              </span>
            </Link>
          </li>
        )}
      </For>
    </Show>
  );
}

/**
 * The active app's navigation: its home, its modules, its sidebar dashboards
 * and (expanded) the records of it opened last. Used by the sidebar and the app panel.
 */
export function ModuleList(props: { app: any; compact?: boolean }) {
  const workspace = useWorkspace();
  const apps = () => (Array.isArray(workspace.__META__?.menu_data) ? workspace.__META__.menu_data : []).filter((a) => a.modules?.length);
  const anchor = useSidebarAnchor(apps);
  return (
    <ul class={cn("flex flex-col gap-1", props.compact ? "mt-3 px-1" : "px-1")}>
      <Show when={props.app}><HomeItem app={props.app} compact={props.compact} anchor={anchor} /></Show>
      <For each={props.app?.modules || []}>
        {(module) => (
          <SideNavItem
            active={!!module.link}
            disabled={module.disabled}
            external={module.external}
            icon={module.icon}
            DefaultIcon={ChevronLeftIcon}
            path={module.link}
            to={module.direct}
            submodules={module.submodules}
            title={__(module.description)}
            compact={props.compact}
            anchor={anchor}
            class="rounded-md py-2 hover:bg-slate-300/50 dark:hover:bg-slate-700/80"
          />
        )}
      </For>
      <Show when={(props.app?.dashboards || []).length > 0 && !props.compact}>
        <li class="mt-4 px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{__("Dashboards")}</li>
      </Show>
      <For each={props.app?.dashboards || []}>
        {(d) => <DashboardItem dashboard={d} compact={props.compact} anchor={anchor} />}
      </For>
      <Show when={props.app && !props.compact}><AppRecents app={props.app} /></Show>
    </ul>
  );
}
