import { createSignal, onSettled, Show, type Component } from "solid-js";
import type { JSX } from "@solidjs/web";
import Emitter from "@services/emitter/emitter";
import { CookiesProvider } from '@services/cookie';
import { PersistStateProvider } from '@services/persist-state';
import { WorkspaceProvider } from "@workspace/workspace-provider";
import { RealtimeProvider } from "@services/realtime/RealtimeContext";
import { AuthProvider } from "@context/auth-context";
import { RouterBridge } from "@@tools/router/router-bridge";
import { UpdateBanner } from "@@tools/version/update-banner";
import { Dynamic } from "@solidjs/web";
import loopar from "loopar";

type ViewType = "module" | "app" | "page" | "list" | "view" | "form";
type Environment = "development" | "staging" | "production" | "client" | "server";

interface EntityInterface {
  name: string;
  doc_structure: string;
  id: string | number;
}

interface DocumentInterface {
  name: string;
  meta: {
    action: string;
    title: string;
    type?: ViewType;
    [key: string]: unknown;
  };
  data: Record<string, unknown>;
  Entity: EntityInterface;
  spacing: Record<string, unknown>;
  pathname: string;
}

interface CookieManager {
  get(key: string): any;
  set(key: string, value: any, days?: number): void;
  getAll?(): Record<string, any>;
}

interface RootLayoutProps {
  __META__: {
    name: string;
    services: {
      cookieManager?: CookieManager;
    };
    environment: Environment;
    components: {
      Workspace: Component<any>;
      View: Component<any>;
    };
    Document: DocumentInterface;
    menu_data?: Record<string, unknown>;
    site: string;
    userId: string;
    [key: string]: any;
  };
  pathname: string;
  permissions?: any;
  primary?: boolean;
  onClose?: () => void;
  /** Modal mini-workspace only: called with the saved document's name after a form save. */
  onSaved?: (name: string, response?: unknown) => void;
}

const Main = (props: RootLayoutProps) => {
  const primary = props.primary !== false;
  // Workspace data that can change without a page load (the desk menu after
  // an app is installed or removed): `loopar.emit("workspace-meta", patch)`.
  const [metaPatch, setMetaPatch] = createSignal<Record<string, unknown> | null>(null);
  if (primary) {
    onSettled(() => {
      const onPatch = (patch: Record<string, unknown>) => setMetaPatch((prev) => ({ ...(prev || {}), ...(patch || {}) }));
      Emitter.on("workspace-meta", onPatch);
      return () => { Emitter.off("workspace-meta", onPatch); };
    });

    onSettled(() => {
      const onPop = () => {
        const path = window.location.pathname;
        const isDesk = path.startsWith('/desk');
        const isAuth = !!localStorage.getItem('token');
        if (isDesk && !isAuth) loopar.navigate('/auth/login', { replace: true });
      };
      window.addEventListener('popstate', onPop);
      return () => window.removeEventListener('popstate', onPop);
    });
  }

  const __META__ = () => (metaPatch() ? { ...props.__META__, ...metaPatch() } : props.__META__);
  // The workspace and the server-rendered document are fixed for the tree's life.
  const { Workspace, View } = props.__META__.components;
  const Document = props.__META__.Document;

  const content = (): JSX.Element => (
    <>
      <Show when={primary}>
        <RouterBridge />
        <UpdateBanner />
      </Show>
      <main class="h-full font-sans antialiased">
        <div class="relative flex flex-col">
          <div class="flex-1" translate="yes">
            <AuthProvider permissions={props.permissions} userId={props.__META__.userId}>
              <WorkspaceProvider
                primary={primary}
                onClose={props.onClose}
                onSaved={props.onSaved}
                __META__={props.__META__}
                Documents={Document ? {
                  [Document.name]: {
                    ...props.__META__,
                    View,
                    active: true,
                  },
                } : {}}
                pathname={props.pathname}
              >
                <Dynamic component={Workspace} menuData={__META__().menu_data} />
              </WorkspaceProvider>
            </AuthProvider>
          </div>
        </div>
      </main>
    </>
  );

  // The realtime socket is a global; only the primary (root) opens it. A modal
  // reuses the one already mounted in the base tree above.
  return primary
    ? <RealtimeProvider siteName={props.__META__.site}>{content()}</RealtimeProvider>
    : content();
};

const App = (props: RootLayoutProps) => {
  const cookieManager = props.__META__.services.cookieManager;

  return (
    <CookiesProvider manager={cookieManager}>
      {/* A modal's entity keeps its state in memory: it must not replace the page's context. */}
      <PersistStateProvider workspace={props.__META__.name} cookieManager={cookieManager} persistContext={props.primary !== false}>
        <Main {...props} />
      </PersistStateProvider>
    </CookiesProvider>
  );
};

export default App;
