import { createEffect, createMemo, createSignal, useContext, type Accessor } from "solid-js";
import iconManager from "./icon-manager";
import { RenderedIcons } from "./rendered-icons";

type IconRef = { value?: string; formattedValue?: string; source?: string; hex?: string } | null | undefined;

/**
 * SVG entry of an icon drawn by name, as an accessor. Synchronous for the
 * icons the server drew (primed before hydration) and on the server itself;
 * an icon first needed later is fetched and paints when it arrives.
 */
export function useDynamicIcon(icon: Accessor<IconRef>) {
  const rendered = useContext(RenderedIcons);

  const cached = createMemo(() => {
    const ref = icon();
    const value = ref?.value;
    if (!value) return null;
    // Server render: note it, so its SVG goes to the client with the page.
    rendered?.add(value);
    const result = iconManager.resolve(ref);
    return result instanceof Promise ? null : result;
  });

  const [fetched, setFetched] = createSignal<any>(null);

  createEffect(
    () => ({ ref: icon(), ready: cached() }),
    ({ ref, ready }) => {
      if (ready || !ref?.value) return;
      let cancelled = false;
      Promise.resolve(iconManager.resolve(ref)).then((entry) => {
        if (!cancelled && entry) setFetched(() => ({ name: ref.value, entry }));
      });
      return () => { cancelled = true; };
    },
  );

  return () => {
    const f = fetched();
    // No icon asked and none fetched: both names are undefined, not a match.
    return cached() || (f && f.name === icon()?.value ? f.entry : null);
  };
}

export default useDynamicIcon;
