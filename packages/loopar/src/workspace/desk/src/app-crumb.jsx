import { useWorkspace } from "@workspace/workspace-context";
import { Link } from "@link";
import { __ } from "@global/i18n";
import { AppIcon, appLabel, homePath, useActiveApp } from "./apps";

/**
 * First crumb of the desk trail: the active app, linking to its home. The
 * active document puts the rest of the trail after it (#desk-trail). Apps are
 * switched from the launcher (the logo, Mod+J).
 */
export function AppCrumb() {
  const { __META__ } = useWorkspace();
  const apps = (Array.isArray(__META__?.menu_data) ? __META__.menu_data : []).filter(app => app.modules?.length);
  const activeApp = useActiveApp(apps);
  if (!activeApp) return null;

  // Neutral crumb (the logo, the launcher, carries the primary color): the app icon in primary, then its name.
  return (
    <Link
      award={false}
      bare
      to={homePath(activeApp)}
      title={__(activeApp.description)}
      className="flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary/60 hover:text-foreground"
    >
      <AppIcon app={activeApp} className="h-4 w-4 shrink-0 text-primary" />
      <span className="truncate">{__(appLabel(activeApp))}</span>
    </Link>
  );
}
