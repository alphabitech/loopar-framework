import { createMemo, createSignal, useContext } from "solid-js";
import type { JSX } from "@solidjs/web";
import { mergeViewOptions, pickViewOptions } from "../controller/view-options";
import { ViewOptionsContext } from "./view-options-context";

/**
 * Presentation options of an entry, reactive. Precedence, low → high:
 * layout defaults < entry defaults + view `config` (`base`) < hook patches (useActions...) < layout props.
 * `has*` flags are opt-out: consumers read `x !== false`.
 *
 * The context value exposes `options` as a getter: reading it tracks.
 */
export function ViewOptionsProvider(props: { base?: Record<string, any>; children?: JSX.Element }) {
  // Patches come from views while they mount (useActions, useHandlers…).
  const [dynamic, setDynamic] = createSignal<Record<string, any>>({}, { ownedWrite: true });

  const patch = (updater?) => {
    setDynamic((prev) => (typeof updater === "function" ? updater(prev) : mergeViewOptions(prev, updater)));
  };

  const options = createMemo(() => mergeViewOptions(props.base, dynamic()));

  return <ViewOptionsContext value={{ get options() { return options(); }, patch }}>{props.children}</ViewOptionsContext>;
}

/** Adds options for a subtree: `defaults` go under the inherited ones, `options` (layout props) on top. */
export function ViewOptionsScope(props: { defaults?: Record<string, any>; options?: Record<string, any>; children?: JSX.Element }) {
  const ctx = useContext(ViewOptionsContext);
  const options = createMemo(() => mergeViewOptions(props.defaults, ctx.options, pickViewOptions(props.options)));

  return <ViewOptionsContext value={{ get options() { return options(); }, patch: ctx.patch }}>{props.children}</ViewOptionsContext>;
}
