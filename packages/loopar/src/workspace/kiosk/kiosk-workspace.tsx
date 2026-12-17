import BaseWorkspace from "@workspace/base/base-workspace";
import { useWorkspace } from "@workspace/workspace-context";
import { getImage } from "@@file/file-manager";
import { ThemeToggle } from "@workspace/theme-toggle";

/** The app's logo (light/dark), not a link: a kiosk never leaves its page. */
function KioskLogo(props: { webApp: Record<string, any> }) {
  const logo = (field: string) => getImage(props.webApp, field);
  return (
    <div class="flex items-center">
      <img alt={props.webApp.name || ""} src={logo("logo")} class="h-10 w-auto dark:hidden" />
      <img alt={props.webApp.name || ""} src={logo("logo_dark")} class="hidden h-10 w-auto dark:block" />
    </div>
  );
}

/**
 * Kiosk workspace: a web app page on a shared device (a station tablet, a
 * check-in screen) — the app's logo and the page, no site navigation, no
 * footer. The page authenticates the device itself (see WORKSPACE_CAPABILITIES).
 */
export default function KioskWorkspace() {
  const workspace = useWorkspace();
  const webApp = (): Record<string, any> => workspace.__META__.web_app || {};
  const activePage = () => workspace.__META__.Document?.Entity?.name;

  return (
    <BaseWorkspace activePage={activePage()} webApp={webApp()}>
      <div class="flex min-h-dvh flex-col bg-background">
        <header class="flex items-center justify-between gap-4 border-b px-4 py-2 sm:px-6">
          <KioskLogo webApp={webApp()} />
          <ThemeToggle />
        </header>
        <main class="flex-1"><workspace.ActiveView /></main>
      </div>
    </BaseWorkspace>
  );
}
