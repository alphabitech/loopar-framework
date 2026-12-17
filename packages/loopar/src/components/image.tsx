import { createMemo, createSignal, Show } from "solid-js";
import { ImageIcon } from "@@tools/icons";
import { cn } from "@cn/lib/utils";
import fileManager from "@@file/file-manager";
import { rootProps } from "./base/root-props.ts";

const OBJECT_FIT = { cover: "object-cover", contain: "object-contain", auto: "object-none" };

/**
 * A real <img> (alt text, native lazy loading, indexable) inside a box that
 * keeps the aspect ratio, so the layout never shifts while it loads. Shows a
 * placeholder icon when the source is missing or broken.
 */
export function FallbackImage(props?) {
  const coverProps = (): Record<string, any> => props.coverProps || {};
  const imageProps = (): Record<string, any> => props.imageProps || {};
  const data = (): Record<string, any> => props.data || {};
  const root = (): Record<string, any> => props.root || {};
  const src = () => imageProps().src;
  // Keyed by src: picking another image clears a previous failure.
  const [failedSrc, setFailedSrc] = createSignal<string | null>(null);
  const failed = () => failedSrc() === src();

  const aspectRatio = createMemo(() => {
    if (data().aspect_ratio) {
      const [w = 1, h = 1] = String(data().aspect_ratio).split(":").map(Number);
      return (h / w) * 100;
    }
    return 60;
  });

  const backgroundColor = () => (coverProps().style || {})["background-color"];

  return (
    <div
      {...root()}
      class={cn("relative w-full h-full overflow-hidden", root().class)}
      style={{ ...(root().style || {}), "padding-top": `${aspectRatio()}%`, ...(backgroundColor() ? { "background-color": backgroundColor() } : {}) }}
    >
      <Show
        when={src() && !failed()}
        fallback={<ImageIcon class="absolute inset-0 h-full w-full opacity-10 border-primary/70 rounded" aria-hidden="true" />}
      >
        <img
          src={src()}
          alt={imageProps().alt || ""}
          title={imageProps().title || undefined}
          loading={data().eager ? "eager" : "lazy"}
          fetchpriority={data().eager ? "high" : undefined}
          decoding="async"
          onError={() => setFailedSrc(src())}
          class={cn("absolute inset-0 w-full h-full", OBJECT_FIT[data().background_size] || OBJECT_FIT.cover)}
          style={{ "object-position": data().background_position || "center" }}
        />
      </Show>
    </div>
  );
}

export default function MetaImage(props?) {
  const src = createMemo(() => fileManager.getMappedFiles(props.data?.background_image)[0]?.src || null);

  return (
    <FallbackImage {...props} root={rootProps(props)} imageProps={{ src: src(), ...(props.imageProps || {}) }} />
  );
}

MetaImage.metaFields = () => {
  return [[
    {
      group: "custom",
      elements: {
        aspect_ratio: {
          element: SELECT,
          data: {
            options: [
              { option: "1:1", value: "1:1" },
              { option: "4:3", value: "4:3" },
              { option: "16:9", value: "16:9" },
              { option: "21:9", value: "21:9" },
              { option: "3:4", value: "3:4" },
              { option: "9:16", value: "9:16" },
              { option: "9:21", value: "9:21" },
            ],
            default: "16:9",
          },
        },
      },
    },
    {
      group: "general",
      elements: {
        background_image: {
          element: IMAGE_INPUT,
          data: { 
            accept: "image/*",
          }
        },
        alt: {
          element: INPUT,
          data: {
            label: "Alt Text",
            description: "Describes the image for search engines and screen readers. Falls back to the label.",
          },
        },
        eager: {
          element: SWITCH,
          data: {
            label: "Load Immediately",
            description: "Turn on for the main image above the fold (hero); others load lazily.",
          },
        },
      }
    }
  ]];
}