import { createEffect, onSettled, Show } from "solid-js";
import { Portal } from "@solidjs/web";
import { ChevronDownIcon } from "@@tools/icons";
import { cn } from "@cn/lib/utils";
import { useWorkspace } from "@workspace/workspace-context";
import { __ } from "@global/i18n";
import { AppIcon, appLabel, tileColor, useActiveApp, useCloseOnNavigate, useIsDesktop, usePanelFocus, useRevealActive, useScrollLock } from "./apps";
import { ModuleList } from "./module-list";
import { closeLauncher, openStore } from "./launcher-store";

const CHIP =
  "flex min-w-0 cursor-pointer items-center gap-2 rounded-lg py-0.5 pl-0.5 pr-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary/60 hover:text-foreground data-[state=open]:bg-secondary/60 data-[state=open]:text-foreground";

/**
 * First crumb of the desk trail: the active app. The active document puts the
 * rest of the trail after it (#desk-trail). It shows the app's modules — it
 * never navigates, so a click on it can't take the user out of the app: on lg
 * it expands/collapses the sidebar, which already lists them (so does Mod+B
 * and the sidebar's edge handle; the sidebar itself shows the state); on phones
 * and tablets, where there is no sidebar, it opens them as a panel covering the
 * screen below the top bar. Apps are switched from the launcher (the logo, Mod+J).
 */
export function AppCrumb() {
  const workspace = useWorkspace();
  const apps = () => (Array.isArray(workspace.__META__?.menu_data) ? workspace.__META__.menu_data : []).filter((app) => app.modules?.length);
  const activeApp = useActiveApp(apps);
  const isDesktop = useIsDesktop();
  const [open, setOpen] = useCloseOnNavigate();

  // The logo and the chip are the desk's two menus: opening one closes the other.
  createEffect(() => openStore.get(), (launcherOpen) => { if (launcherOpen) setOpen(false); });

  const toggle = () => (workspace.openNav ? __("Collapse sidebar") : __("Expand sidebar"));

  return (
    <Show when={activeApp()}>
      {(app) => (
        <Show
          when={!isDesktop()}
          fallback={
            <button
              type="button"
              onClick={() => workspace.setOpenNav(!workspace.openNav)}
              aria-label={toggle()}
              aria-expanded={workspace.openNav ? "true" : "false"}
              title={`${toggle()} (Ctrl/Cmd+B)`}
              class={cn(CHIP, "relative overflow-hidden border pr-5")}
            >
              <AppMark app={app()} />
              <span class="truncate">{__(appLabel(app()))}</span>
              <SidebarWedge app={app()} open={!!workspace.openNav} />
            </button>
          }
        >
          <button
            type="button"
            onClick={() => { if (!open()) closeLauncher(); setOpen(!open()); }}
            aria-label={__("App modules")}
            aria-expanded={open() ? "true" : "false"}
            data-state={open() ? "open" : "closed"}
            class={cn(CHIP, "border")}
          >
            <AppMark app={app()} />
            <span class="truncate">{__(appLabel(app()))}</span>
            <ChevronDownIcon class={cn("h-3.5 w-3.5 shrink-0 opacity-60 transition-transform motion-reduce:transition-none", open() && "rotate-180")} />
          </button>
          <Show when={open()}><AppPanel app={app()} setOpen={setOpen} /></Show>
        </Show>
      )}
    </Show>
  );
}

/**
 * The sidebar's state on the chip's right edge: a horizontal triangle the
 * chip's full height — its vertex points left while the sidebar is open (a
 * click collapses it), right while it is collapsed (a click expands it). It
 * takes the app icon's color, so the chip keeps a single accent.
 */
function SidebarWedge(props: { app: any; open: boolean }) {
  const iconColor = () => tileColor(props.app).split(" ").filter((c) => !c.startsWith("bg-")).join(" ");
  return (
    <span
      aria-hidden="true"
      class={cn("absolute inset-y-0 right-0 w-2.5 bg-current opacity-80 transition-[clip-path] duration-200 ease-out motion-reduce:transition-none", iconColor())}
      style={{ "clip-path": props.open ? "polygon(100% 0, 0 50%, 100% 100%)" : "polygon(0 0, 100% 50%, 0 100%)" }}
    />
  );
}

/** The app's icon on its launcher tile color: where in the system the user is, at a glance. */
function AppMark(props: { app: any }) {
  return (
    <span class={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-md", tileColor(props.app))}>
      <AppIcon app={props.app} class="h-[18px] w-[18px]" />
    </span>
  );
}

/** Phones and tablets: the app's modules over the whole screen below the top bar (which stays, so the chip closes it). */
function AppPanel(props: { app: any; setOpen: (open: boolean) => void }) {
  const ref: { current: HTMLElement | null } = { current: null };
  useScrollLock();
  usePanelFocus(ref);
  useRevealActive(ref, () => true);
  onSettled(() => {
    const onKeyDown = (e?) => e.key === "Escape" && props.setOpen(false);
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  return (
    <Portal>
      <nav
        ref={(el) => (ref.current = el)}
        aria-label={__("App modules")}
        tabindex={-1}
        class="fixed inset-x-0 bottom-0 top-header-height z-40 overflow-auto border-t bg-muted dark:bg-black px-2 py-2 outline-none animate-in fade-in-0 slide-in-from-top-2 motion-reduce:animate-none"
      >
        <ModuleList app={props.app} />
      </nav>
    </Portal>
  );
}
