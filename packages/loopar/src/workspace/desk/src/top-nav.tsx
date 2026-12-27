import { ThemeToggle } from "@workspace/theme-toggle"
import { UserInfo } from "./user-info"
import { CommandPalette } from "./command-palette"
import { DebugChip } from "./debug-chip"
import { NotificationBell } from "./notification-bell"
import { AssistantButton } from "@assistant"
import { AppCrumb } from "./app-crumb"
import { DeskLauncher } from "./launcher"
import { DeskTrail } from "../../../document/chrome/trail"

/**
 * Desk top bar, full width over the sidebar: the logo (Start button: the
 * launcher), the trail (app › the active document's breadcrumbs), then search and
 * the user's tools. The sidebar starts below it.
 */
export function TopNav() {
  return (
    <header className="sticky top-0 z-40 w-full border-b bg-muted/70 dark:bg-black/60 backdrop-blur-sm">
      <div className="flex h-header-height items-center gap-2 pr-2 sm:justify-between">
        {/* One row, left to right: logo = launcher › app (below lg: the drawer) › the document's breadcrumbs. */}
        <div className="flex shrink-0 items-center gap-1 pl-2">
          <DeskLauncher />
        </div>
        {/* Trail: the app, then the active document's breadcrumbs. */}
        <div className="flex min-w-0 flex-1 items-center gap-1">
          <div className="flex min-w-0 shrink-0 items-center max-lg:shrink">
            <AppCrumb />
          </div>
          <DeskTrail />
        </div>
        <div className="flex shrink-0 items-center justify-end gap-2 sm:gap-4">
          <CommandPalette />
          <nav className="flex items-center space-x-3">
            {/* Phones: no room next to the trail and the user's tools. */}
            <span className="contents max-sm:hidden"><DebugChip /></span>
            <AssistantButton />
            <NotificationBell />
            <ThemeToggle />
            <UserInfo />
          </nav>
        </div>
      </div>
    </header>
  )
}
