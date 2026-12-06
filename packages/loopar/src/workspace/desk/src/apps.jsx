import { useEffect, useState } from "react";
import { useLocation } from "react-router";
import { LayoutGridIcon } from "lucide-react";
import { useWorkspace } from "@workspace/workspace-context";
import { usePersist } from "@services/persist-state";
import Icon from "@icon";

/** Shared app helpers of the desk chrome (sidebar, top-bar selector, launcher). */

const appOwns = (app, key) =>
  !!key && (app.home === key || (app.modules || []).some(m => m.link === key || (m.submodules || []).includes(key) || (m.routes || []).some(r => r.description === key)));

/** Home of the apps without a Desk Page of their own: their modules and documents as cards. */
export const APP_HOME = "App Home";

/** The app's entry point: its home Desk Page, else the generic App Home. */
export const homePath = (app) => app.home
  ? `/desk/${app.home}/view`
  : `/desk/${APP_HOME}/view?app=${encodeURIComponent(app.name)}`;

/**
 * Active app = the one owning the current route (module page or any entity in
 * its modules). Routes owned by no app (Profile, Desk home…) keep the last
 * active one, persisted per user.
 */
export function useActiveApp(apps) {
  const { activeModule } = useWorkspace();
  const { pathname, search } = useLocation();
  const [stored, setStored] = usePersist("desk-active-app", null);

  const segment = decodeURIComponent(pathname.split("/")[2] || "");
  const query = new URLSearchParams(search);
  const dashboard = segment === "Dashboard" ? query.get("name") : null;
  const appHome = segment === APP_HOME ? query.get("app") : null;
  const fromRoute = (appHome && apps.find(a => a.name === appHome))
    || (dashboard && apps.find(a => (a.dashboards || []).some(d => d.name === dashboard)))
    // The route first: while the next document loads, `activeModule` still names the
    // previous one's module (App Home lives in core → Loopar flashed in between).
    || apps.find(a => appOwns(a, segment))
    // Desk home (/desk, no segment) belongs to no app: keep the stored one. Its
    // document lives in `core`, and `activeModule` is only set in an effect (null
    // during SSR), so asking it here made SSR show the stored app and the client
    // then jump to Loopar.
    || (segment && apps.find(a => appOwns(a, activeModule)));

  useEffect(() => {
    if (fromRoute && fromRoute.name !== stored) setStored(fromRoute.name);
  }, [fromRoute?.name]);

  return fromRoute || apps.find(a => a.name === stored) || apps[0];
}

/** Short name for the rail label: the app's name, humanized ("my_app" → "My app"). */
export const appLabel = (app) => {
  const s = String(app.name || "").replace(/[-_]+/g, " ").trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
};

export function AppIcon({ app, className }) {
  return app.icon
    ? <Icon data={{ icon: app.icon }} className={className} />
    : <LayoutGridIcon className={className} />;
}

/** Closes a popover on navigation (Link takes no onClick without turning into a <button>). */
export function useCloseOnNavigate() {
  const [open, setOpen] = useState(false);
  const { pathname, search } = useLocation();
  useEffect(() => setOpen(false), [pathname, search]);
  return [open, setOpen];
}


/** Tile colors: fixed per app (hashed from its name), so each app keeps its color everywhere. */
const TILE_COLORS = [
  "bg-sky-500/15 text-sky-600 dark:text-sky-400",
  "bg-violet-500/15 text-violet-600 dark:text-violet-400",
  "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  "bg-amber-500/15 text-amber-600 dark:text-amber-400",
  "bg-rose-500/15 text-rose-600 dark:text-rose-400",
  "bg-cyan-500/15 text-cyan-600 dark:text-cyan-400",
  "bg-fuchsia-500/15 text-fuchsia-600 dark:text-fuchsia-400",
  "bg-lime-500/15 text-lime-600 dark:text-lime-400",
  "bg-orange-500/15 text-orange-600 dark:text-orange-400",
  "bg-indigo-500/15 text-indigo-600 dark:text-indigo-400",
];

export const tileColor = (app) => {
  let h = 0;
  for (const ch of String(app.name || "")) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return TILE_COLORS[Math.abs(h) % TILE_COLORS.length];
};

/** Tailwind's lg breakpoint: the sidebar is fixed from here up; below it the desk is in phone/tablet layout. */
const DESKTOP_QUERY = "(min-width: 1024px)";

/** Whether the viewport is lg or wider (true on the server and before mount: desktop is the default render). */
export function useIsDesktop() {
  const [desktop, setDesktop] = useState(true);
  useEffect(() => {
    const mq = window.matchMedia(DESKTOP_QUERY);
    const update = () => setDesktop(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return desktop;
}

/**
 * Locks the page scroll while the caller is mounted. Counted, so two panels that
 * swap (the launcher and the app's modules) don't restore each other's value.
 */
let scrollLocks = 0;
export function useScrollLock() {
  useEffect(() => {
    if (scrollLocks++ === 0) document.body.style.overflow = "hidden";
    return () => {
      if (--scrollLocks === 0) document.body.style.overflow = "";
    };
  }, []);
}
