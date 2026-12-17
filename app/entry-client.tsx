import { hydrate } from "@solidjs/web";
import App from "./App.tsx";
import { Loader } from "@loopar/loader";
// Registers <EntryModal> for the components (see @loopar/entry-modal-host).
import "./entry-modal.tsx";
import { ErrorBoundary } from "@error-boundary";
import { versionWatch } from "@@tools/version/version-watch";
import { LocationProvider } from "@@tools/router/location";
import iconManager from "@services/icon-manager";

(async () => {
  const __META_SCRIPT__ = document.getElementById('__loopar-meta-data__');
  const __META__ = JSON.parse(__META_SCRIPT__?.textContent || "{}");
  globalThis.__INSTALLED_APPS__ = __META__.__INSTALLED_APPS__;
  globalThis.__csrfToken__ = __META__.csrfToken ?? undefined;
  // Signed workspace identity — echoed back on every RPC as X-Workspace-Token.
  globalThis.__wsToken__ = __META__.wsToken ?? undefined;
  globalThis.__user__ = __META__.user?.name;
  globalThis.__site__ = __META__.site ?? undefined;

  // Version skew guard: compare every response's build with the one we booted
  // with, and recover from chunks of an old bundle (see version-watch).
  versionWatch.init(__META__.build);
  // Drafts housekeeping: expired ones, and other users' drafts on this site.
  // Not needed for the first render: loaded once the page is idle.
  const pruneDrafts = () => import("@@tools/version/draft-store")
    .then(({ draftStore }) => draftStore.prune({ site: __META__.site, user: __META__.user?.name }))
    .catch(() => {});
  if ("requestIdleCallback" in window) window.requestIdleCallback(pruneDrafts, { timeout: 5000 });
  else setTimeout(pruneDrafts, 2000);

  // The icons the server drew, so the hydration draws the same SVG.
  iconManager.primeAll(__META__.__ICONS__);

  const { Workspace, View } = await Loader(__META__, "client");

  window.lastY = 0;
  window.verticalDirection = null;

  hydrate(
    () => (
      <LocationProvider>
        <ErrorBoundary>
          <App
            __META__={{
              ...__META__,
              components: { Workspace, View },
              environment: "client",
              services: {},
            }}
            permissions={__META__.permissions}
            // With its query, as the server rendered it: URL-driven views (a list's report) hydrate the same.
            pathname={window.location.pathname + window.location.search}
          />
        </ErrorBoundary>
      </LocationProvider>
    ),
    document.getElementById("__[loopar-root]__")!,
  );
})();
