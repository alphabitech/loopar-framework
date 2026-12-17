import { createMemo, createSignal, onSettled, Show, useContext } from "solid-js";
import type { JSX } from "@solidjs/web";
import { Dynamic } from "@solidjs/web";
import loopar from "loopar";
import { CrosshairIcon, Loader2, LocateFixedIcon, MapPinIcon, MapPinOffIcon, NavigationIcon } from "@@tools/icons";
import { Button } from "@cn/components/ui/button";
import { cn } from "@cn/lib/utils";
import { useDesigner } from "@context/designer-context";
import { BaseFormContext } from "./form-context";
import { useComponentDefaults } from "./base/ComponentDefaults";
import { rootProps } from "./base/root-props.ts";
import { MapView, useMapsConfig } from "./maps";
import { geoFields, addressText, coordinatesOf, roundCoordinate } from "@global/geo";
import { __ } from "@global/i18n";

/**
 * map — a place on a map (MapLibre GL, the site's style: integrations › Maps).
 *
 * On a page it shows the point its own data names (`latitude` / `longitude`;
 * the designer looks up `address` and lets the pin be dragged).
 *
 * In the form of an entity with a place (global/geo.ts: fields `latitude`
 * and `longitude`) it shows the record's point and edits it: the pin can be
 * dragged, a click places it when there is none, and "Locate address" asks
 * the geocoder for the address typed in the form. Saving an address without
 * a point looks it up by itself (core-document). Without a geocoder the pin
 * is placed by hand: the map opens where this browser last placed one (a
 * business works around the same area), and "My location" drops it where
 * the device is.
 */

const DEFAULT_ZOOM = 14;
const DEFAULT_HEIGHT = 360;
// Somewhere to start from before there is a point: the whole world.
const WORLD = { latitude: 20, longitude: 0 };
const NEARBY_ZOOM = 11;
const truthy = (v?) => [true, "true", 1, "1"].includes(v);

/** Where this browser last placed a pin: the next empty map opens around it. */
const LAST_PLACE = "loopar-map-last-place";
function lastPlace() {
  try { const [lat, lng] = String(localStorage.getItem(LAST_PLACE) || "").split(","); return coordinatesOf(lat, lng); } catch { return null; }
}
function rememberPlace(at?) {
  try { localStorage.setItem(LAST_PLACE, `${roundCoordinate(at.latitude)},${roundCoordinate(at.longitude)}`); } catch { /* private mode: nothing to remember */ }
}

const heightOf = (value?) => {
  const text = String(value ?? "").trim();
  if (!text) return DEFAULT_HEIGHT;
  return /^\d+(\.\d+)?$/.test(text) ? Number(text) : text;
};

const directionsUrl = (point?) => `https://www.google.com/maps/dir/?api=1&destination=${point.latitude},${point.longitude}`;

function Placeholder(props: { icon?: any; children?: JSX.Element }) {
  return (
    <div class="flex h-full w-full flex-col items-center justify-center gap-2 bg-muted/40 p-4 text-center text-sm text-muted-foreground">
      <Dynamic component={props.icon || MapPinIcon} class="size-6" />
      <p class="max-w-sm">{props.children}</p>
    </div>
  );
}

export default function MapElement(props?) {
  const data = (): Record<string, any> => props.data || {};
  const designer = useDesigner();
  const inDesigner = () => !!(designer.designing || designer.designerMode);
  const defaults = useComponentDefaults(props);
  const config = useMapsConfig();
  const form = useContext(BaseFormContext);
  const [locating, setLocating] = createSignal(false, { ownedWrite: true });
  const [finding, setFinding] = createSignal(false, { ownedWrite: true });
  // Known only in the browser: asked after mounting so hydration matches.
  const [canFind, setCanFind] = createSignal(false, { ownedWrite: true });
  // Read once: placing a pin must not move the map it is being placed on.
  const [nearby, setNearby] = createSignal<{ latitude: number; longitude: number } | null>(null, { ownedWrite: true });
  onSettled(() => {
    setCanFind(!!navigator.geolocation);
    setNearby(lastPlace());
  });

  // In the form of an entity with a place, the map is the record's.
  const Entity = () => form?.docRef?.Document?.Entity;
  const geo = createMemo(() => (inDesigner() || !Entity()?.doc_structure ? null : geoFields(Entity().doc_structure)));
  const values = (): Record<string, any> => form?.values || {};

  const zoom = () => (Number(data().zoom) > 0 ? Number(data().zoom) : DEFAULT_ZOOM);
  const height = () => {
    const h = heightOf(data().height);
    return typeof h === "number" ? `${h}px` : h;
  };
  const Frame = (p: { toolbar?: JSX.Element; children?: JSX.Element }) => (
    <div {...rootProps(props)} class={cn("flex w-full flex-col gap-2", props.class)}>
      {p.toolbar}
      <div class="w-full overflow-hidden rounded-xl border" style={{ height: height() }}>{p.children}</div>
    </div>
  );

  // ----- A record's place (form) -----
  const RecordPlace = () => {
    const g = () => geo();
    const point = () => coordinatesOf(values()[g().latitude], values()[g().longitude]);
    const address = () => addressText(values(), g().address);
    const editable = () => g().editable && !Entity().read_only;

    const place = (at?: { latitude: number; longitude: number } | null) => {
      form.setValue(g().latitude, at ? roundCoordinate(at.latitude) : "", { shouldDirty: true });
      form.setValue(g().longitude, at ? roundCoordinate(at.longitude) : "", { shouldDirty: true });
      if (at) rememberPlace(at);
    };

    const here = () => {
      setFinding(true);
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => { place({ latitude: coords.latitude, longitude: coords.longitude }); setFinding(false); },
        () => { loopar.notify(__("The location of this device is not available."), "warning"); setFinding(false); },
        { enableHighAccuracy: true, timeout: 10000 },
      );
    };

    const locate = () => {
      setLocating(true);
      loopar.call(Entity().name, "geocode", { body: { address: address() }, freeze: false })
        .then((r) => (r?.place ? place(r.place) : loopar.notify(__("This address was not found. Place the pin by hand."), "warning")))
        .catch(() => {})
        .finally(() => setLocating(false));
    };

    const toolbar = (
      <Show when={editable()}>
        <div class="flex flex-wrap items-center gap-2">
          <Show when={g().address.length > 0 && config()?.geocoder}>
            <Button type="button" variant="secondary" size="sm" onClick={locate} disabled={!address() || locating()}>
              <Show when={locating()} fallback={<LocateFixedIcon />}><Loader2 class="animate-spin" /></Show>
              {__("Locate address")}
            </Button>
          </Show>
          <Show when={canFind()}>
            <Button type="button" variant="secondary" size="sm" onClick={here} disabled={finding()}>
              <Show when={finding()} fallback={<CrosshairIcon />}><Loader2 class="animate-spin" /></Show>
              {__("My location")}
            </Button>
          </Show>
          <Show when={point()}>
            <Button type="button" variant="ghost" size="sm" onClick={() => place(null)}>
              <MapPinOffIcon />{__("Remove pin")}
            </Button>
          </Show>
          <span class="text-xs text-muted-foreground">
            {point() ? __("Drag the pin to adjust it.") : __("Click the map to place the pin.")}
          </span>
          <Show when={point()}>
            <a class="ml-auto inline-flex items-center gap-1 text-xs text-primary hover:underline" href={directionsUrl(point())} target="_blank" rel="noopener noreferrer">
              <NavigationIcon class="size-3.5" />{__("Directions")}
            </a>
          </Show>
        </div>
      </Show>
    );

    return (
      <Show
        when={point() || editable()}
        fallback={<Frame><Placeholder icon={MapPinOffIcon}>{__("This record has no place on the map yet.")}</Placeholder></Frame>}
      >
        <Frame toolbar={toolbar}>
          <MapView
            center={point() || nearby() || WORLD}
            zoom={point() ? zoom() : nearby() ? NEARBY_ZOOM : 1}
            markers={point() ? [{ id: "record", ...point(), label: address(), draggable: editable() }] : []}
            onMove={editable() ? (_id, at) => place(at) : undefined}
            onPick={editable() && !point() ? place : undefined}
          />
        </Frame>
      </Show>
    );
  };

  // ----- A fixed place (page) -----
  const FixedPlace = () => {
    const point = () => coordinatesOf(data().latitude, data().longitude);
    const address = () => String(data().address || "").trim();

    const locate = () => {
      setLocating(true);
      loopar.call("Maps", "geocode", { body: { address: address() }, freeze: false })
        .then((r) => (r?.place
          ? defaults.set({ latitude: roundCoordinate(r.place.latitude), longitude: roundCoordinate(r.place.longitude) })
          : loopar.notify(__("This address was not found. Set the latitude and longitude instead."), "warning")))
        .catch(() => {})
        .finally(() => setLocating(false));
    };

    const toolbar = (
      <Show when={inDesigner() && address() && config()?.geocoder}>
        <div class="flex items-center gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={locate} disabled={locating()}>
            <Show when={locating()} fallback={<LocateFixedIcon />}><Loader2 class="animate-spin" /></Show>
            {__("Locate address")}
          </Button>
        </div>
      </Show>
    );

    return (
      <Show
        when={!(inDesigner() && form && !point() && !address() && !data().label)}
        fallback={
          // Dropped in an entity's form: it will draw each record's place.
          <Frame><Placeholder>{__("Map. In a form with latitude and longitude fields it shows and edits the record's place; on a page, set its address or coordinates.")}</Placeholder></Frame>
        }
      >
        <Show
          when={point()}
          fallback={
            <Frame toolbar={toolbar}>
              <Placeholder icon={MapPinOffIcon}>
                {inDesigner() ? __("Set the latitude and longitude of the place (or its address and \"Locate address\").") : (address() || __("Map"))}
              </Placeholder>
            </Frame>
          }
        >
          <Frame
            toolbar={
              <>
                {toolbar}
                <Show when={!inDesigner() && !truthy(data().hide_directions)}>
                  <div class="order-last flex items-center justify-between gap-3 text-sm">
                    <span class="min-w-0 truncate text-muted-foreground">{address() || data().label}</span>
                    <a class="inline-flex shrink-0 items-center gap-1 text-primary hover:underline" href={directionsUrl(point())} target="_blank" rel="noopener noreferrer">
                      <NavigationIcon class="size-4" />{__("Directions")}
                    </a>
                  </div>
                </Show>
              </>
            }
          >
            <MapView
              center={point()}
              zoom={zoom()}
              cooperative={!inDesigner()}
              markers={[{ id: "place", ...point(), label: data().label || address(), draggable: inDesigner() }]}
              onMove={inDesigner() ? (_id, at) => defaults.set({ latitude: roundCoordinate(at.latitude), longitude: roundCoordinate(at.longitude) }) : undefined}
            />
          </Frame>
        </Show>
      </Show>
    );
  };

  return (
    <Show when={geo()} fallback={<FixedPlace />}>
      <RecordPlace />
    </Show>
  );
}

MapElement.metaFields = () => [[
  {
    group: "custom",
    elements: {
      address: {
        element: INPUT,
        data: { label: "Address", description: "Shown under the map. In the designer, \"Locate address\" turns it into the point (when a geocoder is set in Integrations › Maps)." },
      },
      latitude: { element: INPUT, data: { label: "Latitude", description: "Decimal degrees, e.g. 42.3601. Dragging the pin in the designer sets it." } },
      longitude: { element: INPUT, data: { label: "Longitude", description: "Decimal degrees, e.g. -71.0589." } },
      label: { element: INPUT, data: { label: "Pin label", description: "Shown when the pin is clicked. Empty: the address." } },
      zoom: {
        element: SELECT,
        data: {
          label: "Zoom",
          options: [
            { option: "Region", value: "9" },
            { option: "City", value: "12" },
            { option: "Neighborhood", value: "14" },
            { option: "Street", value: "16" },
            { option: "Building", value: "18" },
          ],
          default: "14",
        },
      },
      height: { element: INPUT, data: { label: "Height", description: "Pixels (360) or any CSS size (50vh). Default 360." } },
      hide_directions: { element: SWITCH, data: { label: "Hide directions link" } },
    },
  },
]];
