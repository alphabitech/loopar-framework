import type { JSX } from '@solidjs/web';
import CookiesContext from './context';
import ClientManager from './client-manager';

export default function CookiesProvider(props: { manager?: any; updater?: (value: unknown) => void; children?: JSX.Element }) {
  // The manager is chosen once for the tree's lifetime.
  const manager = props.manager || new ClientManager({ updater: props.updater });

  return (
    <CookiesContext value={manager}>
      {props.children}
    </CookiesContext>
  );
}
