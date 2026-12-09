import { useContext, useMemo, useState, useCallback } from "react";
import { mergeViewOptions, pickViewOptions } from "../controller/view-options";
import { ViewOptionsContext } from "./view-options-context";

/**
 * Presentation options of an entry as React state. Precedence, low → high:
 * layout defaults < entry defaults + view `config` (`base`) < hook patches (useActions...) < layout props.
 * `has*` flags are opt-out: consumers read `x !== false`.
 */
export function ViewOptionsProvider({ base, children }: Record<string, any>) {
  const [dynamic, setDynamic] = useState<Record<string, any>>({});

  const patch = useCallback((updater?) => {
    setDynamic((prev) => (typeof updater === "function" ? updater(prev) : mergeViewOptions(prev, updater)));
  }, []);

  const value = useMemo(() => ({ options: mergeViewOptions(base, dynamic), patch }), [base, dynamic, patch]);

  return <ViewOptionsContext.Provider value={value}>{children}</ViewOptionsContext.Provider>;
}

/** Adds options for a subtree: `defaults` go under the inherited ones, `options` (layout props) on top. */
export function ViewOptionsScope({ defaults, options: extra, children }: Record<string, any>) {
  const ctx = useContext(ViewOptionsContext);
  const value = useMemo(
    () => ({ ...ctx, options: mergeViewOptions(defaults, ctx.options, pickViewOptions(extra)) }),
    [ctx, defaults, extra]
  );

  return <ViewOptionsContext.Provider value={value}>{children}</ViewOptionsContext.Provider>;
}
