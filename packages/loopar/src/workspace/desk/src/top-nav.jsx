import { MainNav } from "./main-nav"
import { ThemeToggle } from "@workspace/theme-toggle"
import { UserInfo } from "./user-info"
import { CommandPalette } from "./command-palette"
import { DebugChip } from "./debug-chip"
import { NotificationBell } from "./notification-bell"
import { AppCrumb } from "./app-crumb"
import { DeskLauncher } from "./launcher"
import { ChevronRightIcon } from "lucide-react"

/** Where the document header puts its breadcrumbs. */
const DESK_TRAIL_SLOT = "desk-trail"

/**
 * Desk top bar, full width over the sidebar: the logo (Start button: the
 * launcher), the trail (app › the active document's breadcrumbs), then search and
 * the user's tools. The sidebar starts below it.
 */
export function TopNav() {
  return (
    <header className="sticky top-0 z-40 w-full border-b bg-background/80 backdrop-blur-sm">
      <div className="flex h-header-height items-center gap-2 pr-2 sm:justify-between">
        {/* One row, left to right: (drawer toggle on small screens) · logo = launcher › app › the document's breadcrumbs. */}
        <div className="flex shrink-0 items-center gap-1 pl-2">
          {/* Drawer opener on small screens; on lg the sidebar holds its own collapse toggle. */}
          <MainNav logo={false} className="lg:hidden" />
          <DeskLauncher />
        </div>
        {/* Trail: the app, then the active document's breadcrumbs (document/chrome/app-bar, via a portal). */}
        <div className="flex min-w-0 flex-1 items-center gap-1">
          <div className="flex min-w-0 shrink-0 items-center max-sm:hidden">
            <AppCrumb />
          </div>
          <div id={DESK_TRAIL_SLOT} className="flex min-w-0 items-center" />
        </div>
        <div className="flex shrink-0 items-center justify-end gap-2 sm:gap-4">
          <CommandPalette />
          <nav className="flex items-center space-x-3">
            {/* Phones: no room next to the trail and the user's tools. */}
            <span className="contents max-sm:hidden"><DebugChip /></span>
            <NotificationBell />
            <ThemeToggle />
            <UserInfo />
          </nav>
        </div>
      </div>
    </header>
  )
}
