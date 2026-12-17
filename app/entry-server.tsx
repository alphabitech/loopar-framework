import { renderToStream, generateHydrationScript } from "@solidjs/web";
import App from "./App.tsx";
import { Loader } from "@loopar/loader";
// Registers <EntryModal> for the components (see @loopar/entry-modal-host).
import "./entry-modal.tsx";
import { ServerCookiesManager } from '@services/cookie';
import { RenderedComponents } from "@loopar/rendered-components";
import { LocationProvider } from "@@tools/router/location";
import iconManager, { RenderedIcons } from "@services/icon-manager";
import { serverIconSvg } from "@services/icon-manager/server-icons";

// Icons drawn by name are resolved here, from lucide-static / simple-icons.
iconManager.setResolver(serverIconSvg);

/** A render that never settles (a module that never resolves) is cut here. */
const SSR_TIMEOUT_MS = Number(process.env.SSR_TIMEOUT_MS ?? 10000);

/**
 * Server render of a page: the HTML of the app (`HTML`) and what goes into
 * the template's <head> (`head`: the hydration bootstrap, the document's
 * title and SEO tags, image preloads). The render is awaited until every
 * element has loaded, so the HTML is complete — what SEO and hydration need.
 */
export async function render(pathname?, __META__?, req?, res?, permissions?) {
  // Workspace, view and the elements listed in doc_structure, preloaded so the
  // render rarely has to wait; anything else is awaited by the render itself.
  const { Workspace, View } = await Loader(__META__, "server");
  global.ENVIRONMENT = "server";

  const rendered = new Set<string>();
  const icons = new Set<string>();
  const cookieManager = new ServerCookiesManager(req, res);
  let head = "";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error(`SSR timed out after ${SSR_TIMEOUT_MS}ms`)), SSR_TIMEOUT_MS);

  let HTML = "";
  try {
    HTML = await renderToStream(
      () => (
        <RenderedComponents value={rendered}>
          <RenderedIcons value={icons}>
            <LocationProvider url={pathname}>
              <App
                __META__={{
                  ...__META__,
                  components: { Workspace, View },
                  services: { cookieManager },
                  environment: "server",
                }}
                permissions={permissions}
                pathname={pathname}
              />
            </LocationProvider>
          </RenderedIcons>
        </RenderedComponents>
      ),
      {
        signal: controller.signal,
        onHead: (tags) => { head = tags; },
        onError: (error) => { console.error("[SSR]", error); },
      },
    );
  } finally {
    clearTimeout(timer);
  }

  // The client loads these before hydrating (MetaComponentsLoader).
  __META__.__REQUIRE_COMPONENTS__ = [...rendered];
  // The SVG of the icons it drew: primed before hydration (no icon bundle).
  __META__.__ICONS__ = Object.fromEntries(
    [...icons].map((name) => [name, iconManager.getCached(name)]).filter(([, entry]) => entry)
  );

  return {
    HTML,
    head: generateHydrationScript() + head,
  };
}
