import type { JSX } from "@solidjs/web";
import { ErrorBoundary } from "@error-boundary";
import { RenderedComponents } from "@loopar/rendered-components";
import { RenderedIcons } from "@services/icon-manager";
import { LocationProvider } from "@@tools/router/location";

/**
 * The tree around <App>, the same on the server and the client. Hydration
 * matches nodes by the position of each owner in the tree, so both sides must
 * render the same components here; only the values differ (the server collects
 * the components and icons it drew, the client has nothing to collect).
 */
export function Root(props: {
  url?: string;
  rendered?: Set<string> | null;
  icons?: Set<string> | null;
  children: JSX.Element;
}) {
  return (
    <RenderedComponents value={props.rendered ?? null}>
      <RenderedIcons value={props.icons ?? null}>
        <LocationProvider url={props.url}>
          <ErrorBoundary>{props.children}</ErrorBoundary>
        </LocationProvider>
      </RenderedIcons>
    </RenderedComponents>
  );
}
