import { createEffect, onSettled } from "solid-js";
import loopar from "loopar";
import { scrollMemory } from "@@tools/router/scroll-memory";
import { useLocation, useNavigate, useNavigationType } from "@@tools/router/location";

/**
 * Bridge between the location layer and the singleton `loopar`.
 *
 * `loopar` is instantiated at module level (singleton), outside the component
 * tree: the bridge registers the tree's `navigate` in it so that any code
 * outside the tree (controllers, callbacks, imperative code) can call
 * `loopar.navigate(url)` and get a real SPA navigation.
 *
 * It also tells the scroll memory how every location was reached (link vs
 * back/forward), so the next document opens at the top or where it was left.
 *
 * Mounted once, as close as possible to the root. On the server nothing
 * settles, so the bind never occurs (desired behavior).
 */
export function RouterBridge() {
  const navigate = useNavigate();
  const location = useLocation();
  const navigationType = useNavigationType();

  onSettled(() => {
    loopar._bindRouter({ navigate });
    return () => loopar._unbindRouter();
  });

  createEffect(
    () => {
      const l = location();
      return { location: l, type: navigationType(), id: `${l.key}|${l.pathname}${l.search}` };
    },
    ({ location, type }) => scrollMemory.navigated(location, type),
  );

  return null;
}

export default RouterBridge;
