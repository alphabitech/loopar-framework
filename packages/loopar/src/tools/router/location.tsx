/**
 * Loopar's own location layer (it replaced react-router, of which Loopar only
 * used the location, `navigate` and the navigation type: documents are
 * resolved by the server, not by a route table).
 *
 *   <LocationProvider url="/path?query">   ← entry-server (static, per request)
 *   <LocationProvider>                     ← entry-client (follows the History API)
 *
 *   useLocation()       → accessor of { pathname, search, hash, key, state }
 *   useNavigationType() → accessor of "PUSH" | "REPLACE" | "POP"
 *   useNavigate()       → (to, { replace, state }) => void
 *
 * Each history entry carries a `key` in `history.state` (scroll memory keeps
 * positions per key), as react-router did, so entries written before the
 * switch still restore their scroll.
 */
import { createContext, createSignal, onSettled, useContext, type Accessor } from "solid-js";
import type { JSX } from "@solidjs/web";

export type NavigationType = "PUSH" | "REPLACE" | "POP";

export interface Location {
  pathname: string;
  search: string;
  hash: string;
  key: string;
  state: unknown;
}

export interface NavigateOptions {
  replace?: boolean;
  state?: unknown;
}

interface LocationApi {
  location: Accessor<Location>;
  navigationType: Accessor<NavigationType>;
  navigate: (to: string, options?: NavigateOptions) => void;
}

const LocationContext = createContext<LocationApi>();

const newKey = () => Math.random().toString(36).slice(2, 10);

function parse(url: string, key = "default", state: unknown = null): Location {
  const u = new URL(url || "/", "http://loopar.local");
  return { pathname: u.pathname, search: u.search, hash: u.hash, key, state };
}

function current(): Location {
  const st = window.history.state as { key?: string; usr?: unknown } | null;
  return parse(window.location.pathname + window.location.search + window.location.hash, st?.key || "default", st?.usr ?? null);
}

export function LocationProvider(props: { url?: string; children?: JSX.Element }) {
  const isServer = typeof window === "undefined";
  // eslint-disable-next-line solid/reactivity -- the initial URL seeds the signal once
  const [location, setLocation] = createSignal<Location>(isServer ? parse(props.url || "/") : current());
  const [navigationType, setNavigationType] = createSignal<NavigationType>("POP");

  const navigate = (to: string, options: NavigateOptions = {}) => {
    if (isServer) return;
    const key = newKey();
    const entry = { key, usr: options.state ?? null };
    if (options.replace) window.history.replaceState(entry, "", to);
    else window.history.pushState(entry, "", to);
    setNavigationType(options.replace ? "REPLACE" : "PUSH");
    setLocation(current());
  };

  // Called on both sides: the server's onSettled takes a hydration id too, so
  // calling it only in the browser would shift every key below it.
  {
    onSettled(() => {
      // The first entry gets a key too, so it is told apart from the others.
      if (!(window.history.state as { key?: string } | null)?.key) {
        window.history.replaceState({ key: newKey(), usr: null }, "");
      }
      const onPop = () => {
        setNavigationType("POP");
        setLocation(current());
      };
      window.addEventListener("popstate", onPop);
      return () => window.removeEventListener("popstate", onPop);
    });
  }

  return (
    <LocationContext value={{ location, navigationType, navigate }}>
      {props.children}
    </LocationContext>
  );
}

export const useLocation = (): Accessor<Location> => useContext(LocationContext).location;
export const useNavigationType = (): Accessor<NavigationType> => useContext(LocationContext).navigationType;
export const useNavigate = () => useContext(LocationContext).navigate;
