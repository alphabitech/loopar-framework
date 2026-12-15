import React from "react";
import App from "./App.tsx";
import { StaticRouter } from "react-router";
import { Loader } from "@loopar/loader";
// Registers <EntryModal> for the components (see @loopar/entry-modal-host).
import "./entry-modal.tsx";
import { ServerCookiesManager } from '@services/cookie';
import { RenderedComponents } from "@loopar/rendered-components";
import { renderToHTML } from "./render-to-html.ts";
import iconManager, { RenderedIcons } from "@services/icon-manager";
import { serverIconSvg } from "@services/icon-manager/server-icons";

// Icons drawn by name are resolved here, from lucide-static / simple-icons.
iconManager.setResolver(serverIconSvg);

/** A render that never settles (a module that never resolves) is cut here. */
const SSR_TIMEOUT_MS = Number(process.env.SSR_TIMEOUT_MS ?? 10000);

const Main = ({ __META__, pathname, context, req, res, permissions, rendered, icons }: Record<string, any>) => {
  const cookieManager = new ServerCookiesManager(req, res);

  return (
    <React.StrictMode>
      <RenderedComponents.Provider value={rendered}>
      <RenderedIcons.Provider value={icons}>
        <StaticRouter
          location={pathname}
        >
          <App
            __META__={{
              ...__META__,
              services: { cookieManager },
              environment: "server"
            }}
            permissions={permissions}
            pathname={pathname}
          />
        </StaticRouter>
      </RenderedIcons.Provider>
      </RenderedComponents.Provider>
    </React.StrictMode>
  );
};

export async function render(pathname?, __META__?, req?, res?, permissions?) {
  // Workspace, view and the elements listed in doc_structure, preloaded so the
  // render rarely has to suspend; anything else is awaited by React itself.
  const { Workspace, View } = await Loader(__META__, "server");
  global.ENVIRONMENT = "server";

  const context: Record<string, any> = {};
  const rendered = new Set<any>();
  const icons = new Set<string>();

  const HTML = await renderToHTML(
    <Main
      pathname={pathname}
      __META__={{
        ...__META__,
        components: { Workspace, View }
      }}
      req={req}
      res={res}
      permissions={permissions}
      rendered={rendered}
      icons={icons}
    />,
    { timeoutMs: SSR_TIMEOUT_MS }
  );

  if (context.url) {
    return {
      redirect: context.url,
    };
  }

  // The client loads these before hydrating (MetaComponentsLoader).
  __META__.__REQUIRE_COMPONENTS__ = [...rendered];
  // The SVG of the icons it drew: primed before hydration (no icon bundle).
  __META__.__ICONS__ = Object.fromEntries(
    [...icons].map((name) => [name, iconManager.getCached(name)]).filter(([, entry]) => entry)
  );
  return {
    HTML
  };
}
