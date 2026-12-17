import { For, Show } from "solid-js";
import { getSlideThumbnail } from "./utils.ts";

export default function ThumbStrip(props: { items?: any[]; current?: number; onSelect?: (i: number) => void }) {
  return (
    <div class="mt-3 flex gap-2 overflow-x-auto pb-1">
      <For each={props.items || []}>{(item, i) => {
        const thumb = () => getSlideThumbnail(item);
        const active = () => i() === (props.current ?? 0);
        return (
          <button
            type="button"
            onClick={() => props.onSelect?.(i())}
            class={`relative h-14 w-20 shrink-0 overflow-hidden rounded-md border-2 bg-secondary transition-all ${
              active() ? "border-primary" : "border-transparent opacity-70 hover:opacity-100"
            }`}
            aria-label={`Show slide ${i() + 1}`}
          >
            <Show
              when={thumb()}
              fallback={<span class="absolute inset-0 flex items-center justify-center text-xs text-muted-foreground">{i() + 1}</span>}
            >
              <img src={thumb()} alt={`Thumbnail ${i() + 1}`} loading="lazy" class="h-full w-full object-cover" />
            </Show>
          </button>
        );
      }}</For>
    </div>
  );
}
