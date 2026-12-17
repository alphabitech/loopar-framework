import { For, Show } from "solid-js";
import BaseWorkspace from "@workspace/base/base-workspace";
import { useWorkspace } from "@workspace/workspace-context";
import { Link } from "@link";
import { BaseIcon } from "@base-icons";
import { buttonVariants } from "@cn/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@cn/components/ui/dropdown-menu";
import { GlobeIcon, HouseIcon, LayoutDashboardIcon, LogOutIcon, UserRoundCogIcon } from "@@tools/icons";
import { ThemeToggle } from "@workspace/theme-toggle";
import { Logo } from "../web/src/logo";
import { __ } from "@global/i18n";
import { versioned } from "@global/assets-version";

/** Kill the session and reload the current page (same pattern as the web nav). */
function handleLogout() {
  fetch("/auth/logout", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Requested-With": "XMLHttpRequest" },
    body: "{}",
  }).finally(() => window.location.reload());
}

const ghostSm = () => `${buttonVariants({ size: "sm", variant: "ghost" })} justify-start`;

function UserMenu() {
  const workspace = useWorkspace();
  const me = () => workspace.user;
  const initial = () => (me().name || me().email || "?").trim().charAt(0).toUpperCase();
  const picture = () => me().profile_picture || me().profilePicture;

  return (
    <Show when={me()}>
      <DropdownMenu placement="bottom-end">
        <DropdownMenuTrigger
          class={`${buttonVariants({ size: "icon", variant: "ghost" })} cursor-pointer overflow-hidden rounded-full`}
          aria-label={__("User menu")}
        >
          <Show
            when={picture()}
            fallback={<span class="flex h-8 w-8 items-center justify-center rounded-full bg-primary/15 text-sm font-semibold">{initial()}</span>}
          >
            <img src={picture()} alt="" referrerpolicy="no-referrer" class="h-8 w-8 rounded-full object-cover" />
          </Show>
        </DropdownMenuTrigger>
        <DropdownMenuContent class="w-56">
          <div class="border-b px-3 py-2">
            <div class="truncate text-sm font-medium">{me().name}</div>
            <Show when={me().email}><div class="truncate text-xs text-muted-foreground">{me().email}</div></Show>
          </div>
          <div class="grid grid-cols-1 p-1">
            <Link to="/portal/Profile/update" class="justify-start" variant="ghost" size="sm">
              <UserRoundCogIcon class="mr-2 h-4 w-4" /> {__("Profile")}
            </Link>
            <a href="/" class={ghostSm()}>
              <GlobeIcon class="mr-2 h-4 w-4" /> {__("Website")}
            </a>
            <Show when={me().user_type !== "Web"}>
              <a href="/desk" class={ghostSm()}>
                <LayoutDashboardIcon class="mr-2 h-4 w-4" /> {__("Desk")}
              </a>
            </Show>
            <button onClick={handleLogout} class={ghostSm()}>
              <LogOutIcon class="mr-2 h-4 w-4" /> {__("Log Out")}
            </button>
          </div>
        </DropdownMenuContent>
      </DropdownMenu>
    </Show>
  );
}

function PortalNav(props: { menuData: Record<string, any> }) {
  const groups = () => props.menuData?.groups || [];

  return (
    <nav class="flex flex-col gap-4">
      <Show when={props.menuData?.home}>
        {(home) => (
          <Link to={home().link} class="justify-start" variant="ghost" size="sm">
            <HouseIcon class="mr-2 h-4 w-4" /> {__(home().label)}
          </Link>
        )}
      </Show>
      <Show when={props.menuData?.profile}>
        {(profile) => (
          <Link to={profile().link} class="justify-start" variant="ghost" size="sm">
            <UserRoundCogIcon class="mr-2 h-4 w-4" /> {profile().label}
          </Link>
        )}
      </Show>
      <For each={groups()}>{(group) => (
        <div>
          <h5 class="mb-1 px-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{group.name}</h5>
          <ul class="flex flex-col gap-1">
            <For each={group.routes || []}>{(route) => (
              <li>
                <Link to={route.link} class="justify-start" variant="ghost" size="sm">
                  <Show when={route.icon}><BaseIcon icon={route.icon} class="mr-2 h-4 w-4" /></Show>
                  {route.label}
                </Link>
              </li>
            )}</For>
          </ul>
        </div>
      )}</For>
    </nav>
  );
}

/**
 * Portal workspace — the end-user authenticated app. Renders the
 * permission-filtered menu (built server-side in WorkspaceController.portalMenuData),
 * a minimal top bar (brand + theme + user menu) and the active document.
 */
export default function PortalWorkspace(props?) {
  const workspace = useWorkspace();
  const menuData = (): Record<string, any> => props.menuData || {};
  const webApp = (): Record<string, any> => workspace.__META__?.web_app || {};
  const hasNav = () => (menuData().groups || []).length > 0;

  return (
    <BaseWorkspace webApp={webApp()}>
      <div class="vaul-drawer-wrapper flex min-h-screen flex-col">
        <meta name="robots" content="noindex, nofollow" />

        <header class="sticky top-0 z-40 flex h-web-header-height items-center border-b bg-background/80 px-4 backdrop-blur-sm">
          <Show
            when={webApp().name}
            fallback={
              <Link to="/" bare class="font-semibold">
                <img src={versioned("/assets/public/images/loopar.svg")} alt="loopar" style={{ height: "24px" }} />
              </Link>
            }
          >
            <Logo />
          </Show>
          <div class="ml-auto flex items-center gap-1">
            <ThemeToggle />
            <UserMenu />
          </div>
        </header>

        <section class="flex flex-1">
          <Show when={hasNav()}>
            <aside class="hidden w-64 shrink-0 border-r p-3 md:block">
              <PortalNav menuData={menuData()} />
            </aside>
          </Show>

          <div class="flex-1 overflow-auto p-4">
            <div class="mx-auto w-full max-w-3xl"><workspace.ActiveView /></div>
          </div>
        </section>
      </div>
    </BaseWorkspace>
  );
}
