import { createSignal, For, Match, Show, Switch } from "solid-js";
import { buttonVariants } from "@cn/components/ui/button";
import { cn } from "@cn/lib/utils";
import { Profile } from "./UserSecction.tsx";
import { Link } from "@link";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@cn/components/ui/dropdown-menu";
import { LayoutDashboardIcon, LogOutIcon, PanelsTopLeftIcon, UserRoundCogIcon } from "@@tools/icons";
import { MainNav, MenuItems } from "./main-nav";
import { Logo } from "./logo";
import { ThemeToggle } from "@workspace/theme-toggle";
import { LanguageSwitcher } from "./language-switcher";
import { BaseIcon } from "@base-icons";
import { useWorkspace } from "@workspace/workspace-context";
import { AnnouncementBar, useAnnouncementScroll } from "./announcement-bar";
import { __ } from "@global/i18n";

function UserMenu(props: { onOpenProfile?: () => void }) {
  // `user` is reactive (WorkspaceProvider refreshes it on `auth:changed`), so
  // the menu flips between Sign in / avatar after a modal login with no reload.
  const workspace = useWorkspace();
  const webApp = () => workspace.__META__.web_app;
  const me = () => workspace.user;

  const handleLogout = () => {
    fetch("/auth/logout", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Requested-With": "XMLHttpRequest" },
      body: "{}",
    }).finally(() => window.location.reload());
  };

  const initial = () => (me().name || me().email || "?").trim().charAt(0).toUpperCase();
  const isWeb = () => me().user_type === "Web";

  return (
    <Show when={webApp().show_user_section}>
      <Show
        when={me()}
        fallback={
          <Link to="/auth/login" inModal class={`${buttonVariants({ size: "sm", variant: "ghost" })} hover:text-primary`}>
            {__("Sign in")}
          </Link>
        }
      >
        <DropdownMenu placement="bottom-end">
          <DropdownMenuTrigger
            class={`${buttonVariants({ size: "icon", variant: "ghost" })} cursor-pointer rounded-full overflow-hidden`}
            aria-label={__("User menu")}
          >
            <Show
              when={me().profilePicture}
              fallback={
                <span class="flex h-8 w-8 items-center justify-center rounded-full bg-primary/15 text-sm font-semibold">
                  {initial()}
                </span>
              }
            >
              <img src={me().profilePicture} alt="" referrerpolicy="no-referrer" class="h-8 w-8 rounded-full object-cover" />
            </Show>
          </DropdownMenuTrigger>
          <DropdownMenuContent class="w-56">
            <div class="border-b px-3 py-2">
              <div class="truncate text-sm font-medium">{me().name}</div>
              <Show when={me().email}><div class="truncate text-xs text-muted-foreground">{me().email}</div></Show>
            </div>
            <div class="grid grid-cols-1 p-1">
              {/* Other workspaces: full page loads, each has its own chrome. */}
              <a href="/portal" class={`${buttonVariants({ size: "sm", variant: "ghost" })} justify-start`}>
                <PanelsTopLeftIcon class="mr-2 h-4 w-4" /> {__("Portal")}
              </a>
              <Show when={!isWeb()}>
                <a href="/desk" class={`${buttonVariants({ size: "sm", variant: "ghost" })} justify-start`}>
                  <LayoutDashboardIcon class="mr-2 h-4 w-4" /> {__("Desk")}
                </a>
                <button onClick={() => props.onOpenProfile?.()} class={`${buttonVariants({ size: "sm", variant: "ghost" })} justify-start`}>
                  <UserRoundCogIcon class="mr-2 h-4 w-4" /> {__("Profile")}
                </button>
              </Show>
              <button onClick={handleLogout} class={`${buttonVariants({ size: "sm", variant: "ghost" })} justify-start`}>
                <LogOutIcon class="mr-2 h-4 w-4" /> {__("Log Out")}
              </button>
            </div>
          </DropdownMenuContent>
        </DropdownMenu>
      </Show>
    </Show>
  );
}

function MenuActions(props: { menuActions?: any[]; onOpenProfile?: () => void }) {
  const classVariant = buttonVariants({ size: "icon", variant: "ghost" }).replaceAll("text-primary", "");

  return (
    <nav class="flex items-center space-x-1">
      <For each={props.menuActions || []}>
        {(action) => {
          // Only other sites open in a new tab; site pages stay in this one.
          const external = /^(https?:)?\/\//i.test(action.action || "");
          const target = external ? { target: "_blank", rel: "noreferrer" } : {};

          // With a button text: a button on wide screens, the icon on small ones.
          return (
            <Show
              when={action.label}
              fallback={
                <a href={action.action} {...target} class="hover:text-primary">
                  <div class={`${classVariant} hover:text-primary`}>
                    <BaseIcon icon={action.icon} class="h-5 w-5" />
                    <span class="sr-only">{action.action}</span>
                  </div>
                </a>
              }
            >
              <span class="contents">
                <a href={action.action} {...target} class={cn(buttonVariants({ size: "sm" }), "hidden lg:inline-flex mr-2")}>
                  {__(action.label)}
                </a>
                <a href={action.action} {...target} class="hover:text-primary lg:hidden" aria-label={__(action.label)}>
                  <div class={`${classVariant} hover:text-primary`}>
                    <BaseIcon icon={action.icon} class="h-5 w-5" />
                  </div>
                </a>
              </span>
            </Show>
          );
        }}
      </For>
      <LanguageSwitcher />
      <ThemeToggle />
      <UserMenu onOpenProfile={props.onOpenProfile} />
    </nav>
  );
}

export function TopNav(props: { menuActions?: any[]; announcement?: any; onCloseAnnouncement?: () => void }) {
  const workspace = useWorkspace();
  const [updatingProfile, setUpdatingProfile] = createSignal(false);
  const logoPosition = () =>
    ["left", "center", "right"].includes(workspace.webApp.logo_position) ? workspace.webApp.logo_position : "left";

  const actions = () => <MenuActions menuActions={props.menuActions} onOpenProfile={() => setUpdatingProfile(true)} />;

  // Past the top of the page the header slides up by the bar's height.
  const scrolled = useAnnouncementScroll();

  return (
    <header
      class="fixed top-0 z-40 w-full border-b bg-background/80 backdrop-blur-sm transition-transform duration-300"
      style={props.announcement && scrolled() ? { transform: "translateY(calc(-1 * var(--web-announcement-height)))" } : undefined}
    >
      <Show when={props.announcement}>
        <AnnouncementBar announcement={props.announcement} onClose={props.onCloseAnnouncement} />
      </Show>
      <Show when={updatingProfile()}>
        <Profile onClose={() => setUpdatingProfile(false)} />
      </Show>
      <div class="flex items-center px-2 h-web-header-height">
        <div class="flex lg:hidden flex-1 items-center">
          <MainNav />
          <div class="ml-auto flex items-center space-x-4">{actions()}</div>
        </div>

        <div class="hidden lg:flex w-full items-center">
          <Switch>
            <Match when={logoPosition() === "left"}>
              <Logo variant="desktop" />
              <MenuItems class="ml-2" />
              <div class="ml-auto">{actions()}</div>
            </Match>
            <Match when={logoPosition() === "right"}>
              <MenuItems />
              <div class="ml-auto flex items-center space-x-4">
                {actions()}
                <Logo variant="desktop" />
              </div>
            </Match>
            <Match when={logoPosition() === "center"}>
              <div class="grid grid-cols-3 w-full items-center">
                <MenuItems half="first" class="justify-end" />
                <div class="flex items-center justify-center">
                  <Logo variant="desktop" size="lg" />
                </div>
                <div class="flex items-center justify-between">
                  <MenuItems half="second" />
                  {actions()}
                </div>
              </div>
            </Match>
          </Switch>
        </div>
      </div>
    </header>
  );
}
