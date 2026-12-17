import { createContext, useContext } from "solid-js";

/**
 * Leaf module (imports nothing from the app) so the context keeps its identity
 * when the provider or an importer re-runs under HMR.
 */

export const ViewOptionsContext = createContext<any>({ options: {}, patch: () => {} });

/**
 * The entry's view options, live: reading a property (`options.handlers`)
 * reads the current value, so read it where it is used (JSX, a memo, a
 * handler), not destructured at the top of a component.
 */
export const useViewOptions = (): Record<string, any> => {
  const ctx = useContext(ViewOptionsContext);
  return new Proxy({}, {
    get: (_, key) => ctx.options?.[key as string],
    has: (_, key) => key in (ctx.options || {}),
    ownKeys: () => Reflect.ownKeys(ctx.options || {}),
    getOwnPropertyDescriptor: (_, key) => ({ enumerable: true, configurable: true, value: ctx.options?.[key as string] }),
  });
};

export const useViewOptionsPatch = () => useContext(ViewOptionsContext).patch;
