
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@cn/components/ui/dropdown-menu"

import { Link } from "@link"
import { User2Icon, UserRoundCogIcon, LogOutIcon, Globe2Icon } from "@@tools/icons"
import { __ } from "@global/i18n";
import { useWorkspace } from "@workspace/workspace-context";

const MakeButton = ({ Icon, text, link, notControlled, onClick, ...props }: Record<string, any>) => (
  <Link
    {...props}
    to={link}
    variant="ghost"
    notControlled={notControlled}
    {...(onClick ? {onClick} : {})}
  >
    <Icon className="h-7 w-7 mr-2" />
    {text}
  </Link>
)

/** Profile picture, or the user's initial on a soft primary circle. */
function Avatar({ user, className = "h-8 w-8" }: Record<string, any>) {
  const initial = (user?.name || user?.email || "?").trim().charAt(0).toUpperCase();
  return user?.profilePicture
    ? <img src={user.profilePicture} alt="" referrerPolicy="no-referrer" className={`${className} shrink-0 rounded-full object-cover`} />
    : (
      <span className={`${className} flex shrink-0 items-center justify-center rounded-full bg-primary/15 text-sm font-semibold text-primary`}>
        {initial}
      </span>
    );
}

/**
 * Signed-in user in the top bar: avatar and name (name from sm up), and a
 * menu headed by who is signed in.
 */
export function UserInfo() {
  const { __META__, user } = useWorkspace();
  // Only an explicit "no website" hides the link (older payloads don't say).
  const hasWebsite = __META__?.has_website !== false;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={__("User menu")}
          className="flex h-9 min-w-0 cursor-pointer items-center gap-2 rounded-full py-0.5 pl-0.5 pr-0.5 hover:bg-secondary/60 sm:pr-3"
        >
          {user ? <Avatar user={user} /> : <User2Icon className="m-1.5 h-5 w-5" />}
          {user?.name && <span className="hidden max-w-[10rem] truncate text-sm font-medium sm:block">{user.name}</span>}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        {user && (
          <div className="flex items-center gap-3 border-b px-3 py-3">
            <Avatar user={user} className="h-10 w-10" />
            <div className="min-w-0">
              <div className="truncate text-sm font-medium">{user.name}</div>
              {user.email && user.email !== user.name && <div className="truncate text-xs text-muted-foreground">{user.email}</div>}
            </div>
          </div>
        )}
        <div className="grid grid-cols-1 p-2">
          <MakeButton Icon={UserRoundCogIcon} text="Profile" link="/desk/Profile/update" />
          <MakeButton Icon={LogOutIcon} text="Log Out" link="/auth/logout" notControlled="true" award={false}/>
          {hasWebsite && <MakeButton Icon={Globe2Icon} text="Web Site" link="/" award={false} target="_blank" />}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
