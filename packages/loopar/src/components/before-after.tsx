import { createMemo, createSignal, Show } from "solid-js";
import { ChevronsLeftRight } from "@@tools/icons";
import fileManager from "@@file/file-manager";
import { cn } from "@cn/lib/utils";
import { __ } from "@global/i18n";
import { rootProps } from "./base/content-lines.ts";

const RATIOS = ["16:9", "4:3", "1:1", "3:4"];
const srcOf = (value?) => fileManager.getMappedFiles(value)[0]?.src || null;

/**
 * Before/after comparison: the "before" image is clipped over the "after"
 * one and a native range input drives the split, so it works with mouse,
 * touch and keyboard without any library.
 */
export default function BeforeAfter(props?) {
  const data = (): Record<string, any> => props.data || {};
  const [position, setPosition] = createSignal((() => {
    const p = parseInt(props.data?.position, 10);
    return Number.isNaN(p) ? 50 : Math.min(100, Math.max(0, p));
  })(), { ownedWrite: true });

  const before = createMemo(() => srcOf(data().before_image));
  const after = createMemo(() => srcOf(data().after_image));
  const ratio = () => (RATIOS.includes(data().aspect_ratio) ? data().aspect_ratio : "16:9").replace(":", " / ");

  const label = "pointer-events-none absolute top-3 rounded-md bg-black/60 px-2 py-1 text-xs font-medium uppercase tracking-wide text-white";

  return (
    <div {...rootProps(props)}>
      <div class="relative w-full select-none overflow-hidden rounded-xl bg-muted" style={{ "aspect-ratio": ratio() }}>
        <Show when={after()}>
          <img src={after()} alt={data().after_label || __("After")} loading="lazy" class="absolute inset-0 h-full w-full object-cover" />
        </Show>
        <Show when={before()}>
          <img
            src={before()}
            alt={data().before_label || __("Before")}
            loading="lazy"
            class="absolute inset-0 h-full w-full object-cover"
            style={{ "clip-path": `inset(0 ${100 - position()}% 0 0)` }}
          />
        </Show>

        <span class={cn(label, "left-3")}>{data().before_label || __("Before")}</span>
        <span class={cn(label, "right-3")}>{data().after_label || __("After")}</span>

        <div class="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow" style={{ left: `${position()}%` }}>
          <span class="absolute left-1/2 top-1/2 flex size-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-black shadow-lg">
            <ChevronsLeftRight class="size-5" />
          </span>
        </div>

        <input
          type="range"
          min="0"
          max="100"
          value={position()}
          onInput={(e) => setPosition(Number(e.currentTarget.value))}
          aria-label={__("Drag to compare before and after")}
          class="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
        />
      </div>
    </div>
  );
}

BeforeAfter.dontHaveMetaElements = ["text", "background_image"];

BeforeAfter.metaFields = () => [
  {
    group: "custom",
    elements: {
      before_image: { element: IMAGE_INPUT, data: { label: "Before Image", accept: "image/*" } },
      after_image: { element: IMAGE_INPUT, data: { label: "After Image", accept: "image/*" } },
      before_label: { element: INPUT, data: { label: "Before Label", placeholder: "Before" } },
      after_label: { element: INPUT, data: { label: "After Label", placeholder: "After" } },
      position: { element: INPUT, data: { label: "Initial Position (%)", format: "number", default_value: 50 } },
      aspect_ratio: {
        element: SELECT,
        data: { label: "Aspect Ratio", options: RATIOS.map((r) => ({ value: r, label: r })), selected: "16:9" },
      },
    },
  },
];
