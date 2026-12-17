import { createSignal, lazy, Loading, omit, onSettled, Show } from "solid-js";
import loopar from "loopar";
import { Loader2 } from "@@tools/icons";

const MapCanvas = lazy(() => import("./map-canvas"));

/** The site's map settings (`Maps/config`), asked once per page load. */
let pending: Promise<any> | null = null;
const FALLBACK = { style: "https://tiles.openfreemap.org/styles/liberty", style_dark: "https://tiles.openfreemap.org/styles/dark", geocoder: false };

export function useMapsConfig() {
  const [config, setConfig] = createSignal<any>(null, { ownedWrite: true });
  onSettled(() => {
    let alive = true;
    pending ??= loopar.call("Maps", "config", { freeze: false, notifyError: false })
      .then((r) => r?.maps || FALLBACK)
      .catch(() => FALLBACK);
    pending.then((maps) => { if (alive) setConfig(maps); });
    return () => { alive = false; };
  });
  return config;
}

/** Whether the dark theme is on (the `dark` class of the page), followed live. */
function useDarkTheme() {
  const [dark, setDark] = createSignal(false, { ownedWrite: true });
  onSettled(() => {
    const root = document.documentElement;
    const read = () => setDark(root.classList.contains("dark"));
    read();
    const observer = new MutationObserver(read);
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  });
  return dark;
}

const Waiting = () => (
  <div class="flex h-full w-full items-center justify-center bg-muted/40">
    <Loader2 class="size-5 animate-spin text-muted-foreground" />
  </div>
);

/**
 * A map with the site's style, in the current theme. Browser only: the
 * server and the first paint show the waiting state, so hydration matches.
 * Props: those of `map-canvas.tsx` but `style`.
 */
export function MapView(props: Record<string, any>) {
  const config = useMapsConfig();
  const dark = useDarkTheme();
  return (
    <Show when={config()} fallback={<Waiting />}>
      <Loading fallback={<Waiting />}>
        <MapCanvas {...omit(props, "style") as any} style={dark() ? config().style_dark : config().style} />
      </Loading>
    </Show>
  );
}
