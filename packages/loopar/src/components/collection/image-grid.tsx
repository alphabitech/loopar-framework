import { createMemo, For, Show } from "solid-js";
import fileManager from "@@file/file-manager";
import { __ } from "@global/i18n";

const GRID_COLS = {
  1: "grid-cols-1",
  2: "grid-cols-1 sm:grid-cols-2",
  3: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
  4: "grid-cols-2 md:grid-cols-3 lg:grid-cols-4",
};

/** A record's images as a grid (collection detail pages). */
export default function ImageGrid(props: {
  images: any;
  columns?: number | string;
  aspect?: string;
  rounded?: string;
  gap?: string;
  onImageClick?: (slide: { src: string; name: string }, index: number) => void;
  class?: string;
}) {
  const aspect = () => props.aspect ?? "aspect-[4/3]";
  const rounded = () => props.rounded ?? "rounded-xl";
  const slides = createMemo(() => (fileManager.getMappedFiles(props.images) || [])
    .filter((f) => f && (f.type === "image" || /^image\//.test(f.type || "")))
    .map((f) => ({ src: f.src, thumb: f.previewSrc || f.src, name: f.name })));
  const cols = () => Math.max(1, Math.min(4, parseInt(String(props.columns ?? 3), 10) || 3));

  return (
    <Show
      when={slides().length}
      fallback={
        <div class={`flex items-center justify-center bg-secondary text-sm text-secondary-foreground opacity-60 ${rounded()} ${aspect()} ${props.class || ""}`}>
          {__("No images")}
        </div>
      }
    >
      <div class={`grid ${GRID_COLS[cols()]} ${props.gap ?? "gap-4"} ${props.class || ""}`}>
        <For each={slides()}>{(s, i) => (
          <button
            type="button"
            onClick={() => props.onImageClick?.(s, i())}
            class={`group relative overflow-hidden bg-secondary ${rounded()} ${aspect()} ${props.onImageClick ? "cursor-zoom-in" : "cursor-default"}`}
            aria-label={s.name || `Image ${i() + 1}`}
          >
            <img
              src={s.src}
              alt={s.name || `Image ${i() + 1}`}
              loading={i() < 3 ? "eager" : "lazy"}
              draggable={false}
              class="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
            />
          </button>
        )}</For>
      </div>
    </Show>
  );
}
