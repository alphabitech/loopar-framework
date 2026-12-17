import { createEffect, createSignal, For, onSettled, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { PlusIcon, Maximize2Icon, Loader2 } from "@@tools/icons";
import { Droppable } from "@droppable";
import { Button } from "@cn/components/ui/button";
import { getSlideThumbnail, isRenderedSlide } from "./utils.ts";
import { __ } from "@global/i18n";

export const GRID_LAYOUTS = ["uniform", "masonry", "quilted"];

const GRID_COLUMN_CLASSES = {
  "2": "grid-cols-1 sm:grid-cols-2",
  "3": "grid-cols-2 md:grid-cols-3",
  "4": "grid-cols-2 md:grid-cols-3 lg:grid-cols-4",
  "5": "grid-cols-2 md:grid-cols-3 lg:grid-cols-5",
};

const QUILTED_COLUMN_CLASSES = {
  "2": "grid-cols-2",
  "3": "grid-cols-3",
  "4": "grid-cols-2 md:grid-cols-4",
  "5": "grid-cols-3 md:grid-cols-5",
};

// The grid pattern OWNS the cell sizes; images adapt to their container
// (object-cover crop). Containers never resize to match the image — that
// inversion (the removed auto_ratio feature) made cells re-measure and
// reflow as each image loaded, on both SSR hydration and infinite scroll.
const MASONRY_RATIOS = ["72%", "100%", "133%", "86%", "115%", "64%"];
const QUILTED_SPANS = [
  "md:col-span-2 md:row-span-2",
  "",
  "md:row-span-2",
  "",
  "md:col-span-2",
  "",
  "md:row-span-2",
  "",
];

/**
 * Tracks whether the cell's image is ready so the content can fade in
 * instead of popping. Probes via Image() (shares the browser cache with
 * the real render, so nothing downloads twice); cached images resolve
 * synchronously through `img.complete` and skip the fade entirely.
 * `enabled: false` (designer, or cells without an image) reports ready
 * immediately. The server and the hydration render report "ready" too, so
 * both draw the same; the probe runs after mount.
 */
function useImageReady(src: () => string | null, enabled: () => boolean) {
  const [state, setState] = createSignal({ ready: true, failed: false }, { ownedWrite: true });

  onSettled(() => {
    const url = src();
    if (!enabled() || !url) return;
    let cancelled = false;
    const img = new window.Image();
    const done = (failed: boolean) => {
      if (cancelled) return;
      if (failed) console.warn("[gallery] dead image link:", url);
      setState({ ready: true, failed });
    };
    img.onload = () => done(false);
    img.onerror = () => done(true);
    img.src = url;
    if (img.complete) done(img.naturalWidth === 0);
    else setState({ ready: false, failed: false });
    return () => { cancelled = true; };
  });

  return state;
}

const DOWN_KEYS = new Set(["ArrowDown", "PageDown", "End", " ", "Spacebar"]);
const UP_KEYS = new Set(["ArrowUp", "PageUp", "Home"]);

function isTyping(t?) {
  return !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
}

/**
 * Loads the next page when its sentinel is in view, but only after the
 * user did something (scroll, wheel, keys): a short page never chains loads.
 */
function useInfiniteScroll(opts: { hasMore: () => boolean; onLoadMore: () => void; isLoadingMore: () => boolean }) {
  let sentinel: HTMLDivElement | undefined;
  const st = { interacted: false, intersecting: false, scrollReady: false };

  onSettled(() => {
    const t = setTimeout(() => { st.scrollReady = true; }, 600);
    return () => clearTimeout(t);
  });

  // The sentinel is drawn while there is more to load.
  createEffect(() => !!opts.hasMore(), (has) => {
    const el = sentinel;
    if (!has || !el || typeof IntersectionObserver === "undefined") return;

    const maybeLoad = () => {
      if (opts.hasMore() && st.interacted && st.intersecting && !opts.isLoadingMore()) {
        st.interacted = false;
        opts.onLoadMore?.();
      }
    };

    const observer = new IntersectionObserver(
      (entries) => { st.intersecting = entries[0].isIntersecting; maybeLoad(); },
      { rootMargin: "200px", threshold: 0 },
    );
    observer.observe(el);

    const mark = () => { st.interacted = true; maybeLoad(); };
    const onScroll = () => { if (st.scrollReady) mark(); };
    const onKeyDown = (e: KeyboardEvent) => { if (!isTyping(e.target) && DOWN_KEYS.has(e.key)) mark(); };

    window.addEventListener("wheel", mark, { passive: true });
    window.addEventListener("touchmove", mark, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("keydown", onKeyDown);

    return () => {
      observer.disconnect();
      window.removeEventListener("wheel", mark);
      window.removeEventListener("touchmove", mark);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("keydown", onKeyDown);
    };
  });

  return (el: HTMLDivElement) => { sentinel = el; };
}

/** At the top of the page, pulling further up (wheel, touch, keys) loads the previous page. */
function useReverseScrollIntent(opts: { hasPrev: () => boolean; onLoadPrev?: () => void; isLoadingPrev: () => boolean }) {
  const threshold = 40;
  const atTopPx = 2;
  let acc = 0;
  let touchY: number | null = null;

  onSettled(() => {
    const atTop = () => window.scrollY <= atTopPx;
    const active = () => opts.hasPrev() && !!opts.onLoadPrev;
    const trigger = () => { if (!opts.isLoadingPrev()) opts.onLoadPrev?.(); };

    const onWheel = (e: WheelEvent) => {
      if (!active() || e.deltaY >= 0 || !atTop()) { acc = 0; return; }
      acc += -e.deltaY;
      if (acc >= threshold) { acc = 0; trigger(); }
    };
    const onTouchStart = (e: TouchEvent) => { touchY = e.touches[0].clientY; };
    const onTouchMove = (e: TouchEvent) => {
      if (!active() || touchY == null || !atTop()) return;
      const dy = e.touches[0].clientY - touchY;
      if (dy >= threshold) { touchY = null; trigger(); }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (active() && !isTyping(e.target) && atTop() && UP_KEYS.has(e.key)) trigger();
    };

    window.addEventListener("wheel", onWheel, { passive: true });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("keydown", onKeyDown);
    };
  });
}

type CellProps = {
  item: any;
  index: number;
  data: Record<string, any>;
  node?: string;
  gridLayout: string;
  lightboxAvailable: boolean;
  designerMode: boolean;
  openLightbox: (i: number) => void;
};

function GridCell(props: CellProps) {
  const image = useImageReady(() => getSlideThumbnail(props.item), () => !props.designerMode);
  const i = props.index;

  const cellData = () => ({
    ...props.item?.data,
    isActive: true,
    static_content: props.data.static_content,
    background_color: props.item?.data?.background_color || props.data.background_color,
    background_blend_mode: props.item?.data?.background_blend_mode || props.data.background_blend_mode,
    node: props.node,
  });

  // Deterministic, index-keyed sizing — identical on server and client,
  // independent of when (or whether) each image loads.
  const layoutClass = () => (props.gridLayout === "quilted" ? QUILTED_SPANS[i % QUILTED_SPANS.length] : "");
  const cellStyle = (): JSX.CSSProperties | undefined => (props.gridLayout === "masonry"
    ? { "padding-top": MASONRY_RATIOS[i % MASONRY_RATIOS.length] }
    : props.gridLayout === "quilted" ? undefined
    : { "padding-top": props.data.cell_aspect_ratio || "75%" });

  const bodyClickable = () => props.lightboxAvailable && !props.designerMode;

  // A dead link would otherwise reserve its full cell (bg-card + aspect
  // ratio) forever. Collapse it instead — except in the designer, where the
  // author needs to see (and fix or remove) the broken slide.
  return (
    <Show when={props.item && !(image().failed && !props.designerMode)}>
      <div
        class={`group relative w-full overflow-hidden rounded-xl bg-card ${layoutClass()} ${bodyClickable() ? "cursor-zoom-in" : ""}`}
        style={cellStyle()}
        role={bodyClickable() ? "button" : undefined}
        tabindex={bodyClickable() ? 0 : undefined}
        aria-label={bodyClickable() ? `Open item ${i + 1}` : undefined}
        onClick={(e) => { if (!bodyClickable()) return; e.preventDefault(); props.openLightbox(i); }}
        onKeyDown={(e) => {
          if (!bodyClickable()) return;
          if (e.key === "Enter" || e.key === " ") { e.preventDefault(); props.openLightbox(i); }
        }}
      >
        {/* The fade wrapper owns the absolute fill; the cell's bg-card is the placeholder until the image is ready. */}
        <div class={`absolute inset-0 h-full w-full transition-opacity duration-700 ease-out ${image().ready ? "opacity-100" : "opacity-0"}`}>
          <Show
            when={!isRenderedSlide(props.item)}
            fallback={typeof props.item === "function" ? props.item() : props.item}
          >
            <Droppable
              class="absolute inset-0 h-full w-full"
              data={cellData()}
              index={i}
              elements={[{ ...props.item, element: props.item.element || "banner", data: cellData(), haveCarousel: true, elements: props.item.elements }]}
            />
          </Show>
        </div>
        <Show when={bodyClickable()}>
          <span class="absolute inset-0 z-10 bg-black/0 transition-colors group-hover:bg-black/15 group-focus-visible:bg-black/15" />
        </Show>
        <Show when={props.lightboxAvailable}>
          <button
            type="button"
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); props.openLightbox(i); }}
            class="absolute right-2 top-2 z-20 inline-flex h-8 w-8 items-center justify-center rounded-full bg-background/70 text-foreground/80 opacity-0 backdrop-blur transition-all hover:bg-background hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring group-hover:opacity-100"
            aria-label={`Open item ${i + 1} fullscreen`}
          >
            <Maximize2Icon class="h-4 w-4" />
          </button>
        </Show>
      </div>
    </Show>
  );
}

export default function GridView(props: {
  items?: any[];
  data?: Record<string, any>;
  node?: string;
  designerMode?: boolean;
  lightboxAvailable?: boolean;
  openLightbox?: (i: number) => void;
  onLoadMore?: () => void;
  hasMore?: boolean;
  isLoadingMore?: boolean;
  onLoadPrev?: () => void;
  hasPrev?: boolean;
  isLoadingPrev?: boolean;
  addSlide?: () => void;
  page?: any;
}) {
  const items = () => props.items || [];
  const data = () => props.data || {};
  const gridLayout = () => (GRID_LAYOUTS.includes(data().grid_layout) ? data().grid_layout : "uniform");
  const sentinel = useInfiniteScroll({
    hasMore: () => !!props.hasMore,
    onLoadMore: () => props.onLoadMore?.(),
    isLoadingMore: () => !!props.isLoadingMore,
  });
  useReverseScrollIntent({
    hasPrev: () => !!props.hasPrev,
    get onLoadPrev() { return props.onLoadPrev; },
    isLoadingPrev: () => !!props.isLoadingPrev,
  });

  const cols = () => String(data().grid_columns || "3");

  const cell = (item: any, i: number) => (
    <GridCell
      item={item}
      index={i}
      data={data()}
      node={props.node}
      gridLayout={gridLayout()}
      lightboxAvailable={!!props.lightboxAvailable}
      designerMode={!!props.designerMode}
      openLightbox={(index) => props.openLightbox?.(index)}
    />
  );

  // Explicit round-robin columns instead of CSS multi-columns: assigning
  // by index (i % colCount) is deterministic on server and client, and
  // appended pages (infinite scroll) never re-balance existing cards.
  const masonry = () => {
    const colCount = Math.max(1, parseInt(cols(), 10) || 3);
    const columns: [any, number][][] = Array.from({ length: colCount }, () => []);
    items().forEach((item, i) => columns[i % colCount].push([item, i]));
    return columns;
  };

  return (
    <div class="flex w-full flex-col gap-3">
      <Show when={props.onLoadPrev && props.hasPrev}>
        <button
          type="button"
          onClick={(e) => { e.preventDefault(); if (!props.isLoadingPrev) props.onLoadPrev(); }}
          disabled={props.isLoadingPrev}
          class="flex w-full items-center justify-center rounded-md py-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          style={{ "min-height": "32px" }}
          aria-label={__("Load previous items")}
        >
          <Show when={props.isLoadingPrev} fallback={<span class="text-xs text-muted-foreground hover:text-foreground">{__("↑ Load previous")}</span>}>
            <Loader2 class="h-5 w-5 animate-spin text-muted-foreground" />
          </Show>
        </button>
      </Show>
      <Show when={gridLayout() === "masonry"}>
        <div class="flex w-full items-start gap-3">
          <For each={masonry()}>{(column) => (
            <div class="flex min-w-0 flex-1 flex-col gap-3">
              <For each={column}>{([item, i]) => cell(item, i)}</For>
            </div>
          )}</For>
        </div>
      </Show>
      <Show when={gridLayout() === "quilted"}>
        <div
          class={`grid ${QUILTED_COLUMN_CLASSES[cols()] || QUILTED_COLUMN_CLASSES["3"]} w-full grid-flow-dense gap-3`}
          style={{ "grid-auto-rows": data().quilt_row_height || "11rem" }}
        >
          <For each={items()}>{(item, i) => cell(item, i())}</For>
        </div>
      </Show>
      <Show when={gridLayout() === "uniform"}>
        <div class={`grid ${GRID_COLUMN_CLASSES[cols()] || GRID_COLUMN_CLASSES["3"]} w-full gap-3`}>
          <For each={items()}>{(item, i) => cell(item, i())}</For>
        </div>
      </Show>
      <Show when={props.onLoadMore && props.hasMore}>
        <div ref={sentinel} class="flex w-full items-center justify-center py-4" style={{ "min-height": "40px" }}>
          <Show when={props.isLoadingMore} fallback={<span class="text-xs text-muted-foreground">{__("Scroll for more…")}</span>}>
            <Loader2 class="h-5 w-5 animate-spin text-muted-foreground" />
          </Show>
        </div>
      </Show>
      <Show when={props.designerMode && props.addSlide}>
        <Button
          variant="secondary"
          size="sm"
          class="h-8 self-start bg-primary px-3 text-primary-foreground shadow-lg hover:bg-primary/90"
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); props.addSlide(); }}
        >
          <PlusIcon class="mr-1 h-4 w-4" />
          {__("Add Item")}
        </Button>
      </Show>
    </div>
  );
}
