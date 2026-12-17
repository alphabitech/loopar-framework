import type { JSX } from '@solidjs/web';
import PersistStateContext from './persist-state-context';
import { createPersistStateStore } from './persist-state-store';

/**
 * Provides the persist-state store to the tree.
 * @param props.workspace - Current workspace name (`__META__.name`).
 * @param props.cookieManager - Server cookie manager, present only during SSR.
 * @param props.persistContext - false for a modal's tree: its entity's state
 * stays in memory instead of replacing the page's.
 */
export default function PersistStateProvider(props: { workspace?: string; cookieManager?: any; persistContext?: boolean; children?: JSX.Element }) {
  // One store per tree, created once (per request on the server).
  const store = createPersistStateStore({
    workspace: props.workspace,
    serverManager: props.cookieManager,
    persistContext: props.persistContext ?? true,
  });

  return (
    <PersistStateContext value={store}>
      {props.children}
    </PersistStateContext>
  );
}
