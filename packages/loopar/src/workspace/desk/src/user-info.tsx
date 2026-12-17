import { Show } from "solid-js";
import { Dynamic } from "@solidjs/web";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@cn/components/ui/dropdown-menu";
import { Link } from "@link";
import { User2Icon, UserRoundCogIcon, LogOutIcon, Globe2Icon } from "@@tools/icons";
import { __ } from "@global/i18n";
import { useWorkspace } from "@workspace/workspace-context";

const MakeButton = (props: Record<string, any>) => (
  <Link
    to={props.link}
    variant="ghost"
    notControlled={props.notControlled}
    award={props.award}
    target={props.target}
  >
    <Dynamic component={props.Icon} class="h-7 w-7 mr-2" />
    {__(props.text)}
  </Link>
);

/** Profile picture, or the user's initial on a soft primary circle. */
function Avatar(props: { user: any; class?: string }) {
  const size = () => props.class || "h-8 w-8";
  const initial = () => (props.user?.name || props.user?.email || "?").trim().charAt(0).toUpperCase();
  return (
    <Show
      when={props.user?.profilePicture}
      fallback={
        <span class={`${size()} flex shrink-0 items-center justify-center rounded-full bg-primary/15 text-sm font-semibold text-primary`}>
          {initial()}
        </span>
      }
    >
      <img src={props.user.profilePicture} alt="" referrerpolicy="no-referrer" class={`${size()} shrink-0 rounded-full object-cover`} />
    </Show>
  );
}

/**
 * Signed-in user in the top bar: avatar and name (name from sm up), and a
 * menu headed by who is signed in.
 */
export function UserInfo() {
  const workspace = useWorkspace();
  const user = () => workspace.user;
  // Only an explicit "no website" hides the link (older payloads don't say).
  const hasWebsite = () => workspace.__META__?.has_website !== false;

  return (
    <DropdownMenu placement="bottom-end">
      <DropdownMenuTrigger
        as="button"
        type="button"
        aria-label={__("User menu")}
        class="flex h-9 min-w-0 cursor-pointer items-center gap-2 rounded-full py-0.5 pl-0.5 pr-0.5 hover:bg-secondary/60 sm:pr-3"
      >
        <Show when={user()} fallback={<User2Icon class="m-1.5 h-5 w-5" />}><Avatar user={user()} /></Show>
        <Show when={user()?.name}><span class="hidden max-w-[10rem] truncate text-sm font-medium sm:block">{user().name}</span></Show>
      </DropdownMenuTrigger>
      <DropdownMenuContent class="w-60">
        <Show when={user()}>
          <div class="flex items-center gap-3 border-b px-3 py-3">
            <Avatar user={user()} class="h-10 w-10" />
            <div class="min-w-0">
              <div class="truncate text-sm font-medium">{user().name}</div>
              <Show when={user().email && user().email !== user().name}><div class="truncate text-xs text-muted-foreground">{user().email}</div></Show>
            </div>
          </div>
        </Show>
        <div class="grid grid-cols-1 p-2">
          <MakeButton Icon={UserRoundCogIcon} text="Profile" link="/desk/Profile/update" />
          <MakeButton Icon={LogOutIcon} text="Log Out" link="/auth/logout" notControlled="true" award={false} />
          <Show when={hasWebsite()}><MakeButton Icon={Globe2Icon} text="Web Site" link="/" award={false} target="_blank" /></Show>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
