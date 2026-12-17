import { createMemo, createSignal, For, Show } from "solid-js";
import { ChevronLeftIcon, ChevronRightIcon } from "@@tools/icons";
import fileManager from "@@file/file-manager";
import CarouselBase from "../carousel/carousel.tsx";
import { __ } from "@global/i18n";

type Slide = { src: string; thumb: string; name: string };

/** A record's images as a carousel with thumbnails (collection detail pages). */
export default function ImageCarousel(props: {
  images: any;
  aspect?: string;
  rounded?: string;
  showThumbs?: boolean;
  showCounter?: boolean;
  showDots?: boolean;
  showArrows?: boolean;
  onImageClick?: (slide: Slide, index: number) => void;
  class?: string;
  autoplay?: boolean;
  intervalMs?: number;
  loop?: boolean;
  keyboard?: boolean;
  touch?: boolean;
  pauseOnHover?: boolean;
  defaultIndex?: number;
  current?: number;
  onChange?: (next: number, prev: number) => void;
}) {
  const aspect = () => props.aspect ?? "aspect-[16/10]";
  const rounded = () => props.rounded ?? "rounded-xl";
  const slides = createMemo<Slide[]>(() => (fileManager.getMappedFiles(props.images) || [])
    .filter((f) => f && (f.type === "image" || /^image\//.test(f.type || "")))
    .map((f) => ({ src: f.src, thumb: f.previewSrc || f.src, name: f.name })));

  const [localIndex, setLocalIndex] = createSignal(props.defaultIndex ?? 0, { ownedWrite: true });
  const controlled = () => typeof props.current === "number";
  const activeIndex = () => (controlled() ? props.current : localIndex());

  const handleChange = (nextIndex: number, prevIndex: number) => {
    if (!controlled()) setLocalIndex(nextIndex);
    props.onChange?.(nextIndex, prevIndex);
  };

  const arrowBtnCls = "absolute top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-background/70 text-foreground backdrop-blur flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity";
  const many = () => slides().length > 1;

  return (
    <Show
      when={slides().length}
      fallback={
        <div class={`flex items-center justify-center bg-secondary text-sm text-secondary-foreground opacity-60 ${rounded()} ${aspect()} ${props.class || ""}`}>
          {__("No images")}
        </div>
      }
    >
      <div class={`flex flex-col gap-3 ${props.class || ""}`}>
        <CarouselBase
          slides={slides()}
          renderSlide={(slide, ctx) => (
            <img
              src={slide.src}
              alt={slide.name || `Image ${ctx.index + 1}`}
              loading={ctx.index === 0 ? "eager" : "lazy"}
              draggable={false}
              onClick={() => props.onImageClick?.(slide, ctx.index)}
              class={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ${
                ctx.isCurrent ? "opacity-100" : "pointer-events-none opacity-0"
              } ${props.onImageClick ? "cursor-zoom-in" : ""}`}
            />
          )}
          renderArrowLeft={(slots) => (
            <Show when={props.showArrows !== false && many()}>
              <button type="button" aria-label={__("Previous image")} onClick={slots.onClick} class={`${arrowBtnCls} left-2`}>
                <ChevronLeftIcon class="h-5 w-5" />
              </button>
            </Show>
          )}
          renderArrowRight={(slots) => (
            <Show when={props.showArrows !== false && many()}>
              <button type="button" aria-label={__("Next image")} onClick={slots.onClick} class={`${arrowBtnCls} right-2`}>
                <ChevronRightIcon class="h-5 w-5" />
              </button>
            </Show>
          )}
          renderIndicators={(slots) => (
            <Show when={props.showDots !== false && slots.count > 1}>
              <div class="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-1.5">
                <For each={slides()}>{(_, i) => (
                  <button
                    type="button"
                    aria-label={`Go to image ${i() + 1}`}
                    onClick={() => slots.goTo(i())}
                    class={`h-2 w-2 rounded-full transition-all ${i() === slots.current ? "w-5 bg-primary" : "bg-background/70 hover:bg-background"}`}
                  />
                )}</For>
              </div>
            </Show>
          )}
          renderBefore={(slots) => (
            <Show when={props.showCounter !== false && slots.count > 1}>
              <div class="absolute right-2 top-2 rounded-md bg-background/70 px-2 py-1 text-xs text-foreground backdrop-blur">
                {slots.index + 1} / {slots.count}
              </div>
            </Show>
          )}
          autoplay={!!props.autoplay}
          intervalMs={props.intervalMs ?? 5000}
          loop={props.loop !== false}
          keyboard={!!props.keyboard}
          touch={props.touch !== false}
          pauseOnHover={props.pauseOnHover !== false}
          current={activeIndex()}
          onChange={handleChange}
          containerClassName={`group relative select-none overflow-hidden bg-card ${rounded()} ${aspect()}`}
        />

        <Show when={props.showThumbs !== false && many()}>
          <div class="flex gap-2 overflow-x-auto pb-1">
            <For each={slides()}>{(s, i) => (
              <button
                type="button"
                onClick={() => handleChange(i(), activeIndex())}
                class={`relative h-14 w-20 shrink-0 overflow-hidden rounded-md border-2 transition-all ${
                  i() === activeIndex() ? "border-primary" : "border-transparent opacity-70 hover:opacity-100"
                }`}
                aria-label={`Show image ${i() + 1}`}
              >
                <img src={s.thumb || s.src} alt={s.name || `Thumbnail ${i() + 1}`} loading="lazy" class="h-full w-full object-cover" />
              </button>
            )}</For>
          </div>
        </Show>
      </div>
    </Show>
  );
}
