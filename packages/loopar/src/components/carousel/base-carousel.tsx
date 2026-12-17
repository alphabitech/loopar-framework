import { createMemo, createSignal, For, Show, untrack } from "solid-js";
import type { JSX } from "@solidjs/web";
import loopar from "loopar";
import { useDesigner } from "@context/designer-context";
import { PlusIcon, Maximize2Icon } from "@@tools/icons";
import { Droppable } from "@droppable";
import { Button } from "@cn/components/ui/button";
import CarouselBase, { type SlideContext } from "./carousel.tsx";
import GridView from "./grid-view.tsx";
import CarouselLightbox from "./lightbox.tsx";
import ThumbStrip from "./thumb-strip.tsx";
import ArrowButton from "./arrow-button.tsx";
import { makeContainerStyle, isRenderedSlide } from "./utils.ts";
import carouselMetaFields from "./meta-fields.ts";
import { __ } from "@global/i18n";

const VIEW_MODES = ["slides", "gallery", "grid"];
const CONTENT_EXIT_DURATION = 300;

/**
 * Slides, a gallery (thumbs + counter) or a grid of the element's children
 * (banners, images…), with an optional full-screen lightbox. The current
 * slide is kept in a cookie per node, so a reload starts where it was.
 */
const BaseCarousel = (props?) => {
  const designer = useDesigner();
  const data = (): Record<string, any> => props.data || {};
  const node = () => props.node;

  const [index, setIndex] = createSignal(untrack(() => {
    const fromData = data()?._cookie_index;
    if (fromData != null && fromData !== "") {
      const n = parseInt(fromData, 10);
      if (!Number.isNaN(n)) return n;
    }
    const saved = loopar.cookie.get(node());
    const n = saved ? parseInt(saved, 10) : 0;
    return Number.isNaN(n) ? 0 : n;
  }), { ownedWrite: true });

  // Slides animate in only after the visitor navigated (not on the first paint).
  const [navigated, setNavigated] = createSignal(false, { ownedWrite: true });

  const handleChange = (next: number) => {
    setNavigated(true);
    setIndex(next);
    loopar.cookie.set(node(), next);
  };

  const [lightboxIndex, setLightboxIndex] = createSignal<number | null>(null, { ownedWrite: true });
  const items = createMemo<any[]>(() => props.items || props.elements || []);
  const itemCount = () => items().length;
  const transitionDurationMs = () => parseInt(data().animation_duration, 10) || 500;
  const viewMode = () => (VIEW_MODES.includes(data().view_mode) ? data().view_mode : "slides");
  const lightboxAvailable = () => loopar.utils.trueValue(data().lightbox);
  const openLightbox = (i: number) => setLightboxIndex(i);
  const closeLightbox = () => setLightboxIndex(null);

  const slideData = (item: any, ctx: SlideContext) => ({
    ...item.data,
    ...(!ctx.isPrev && !designer.designerMode && navigated() ? {
      animation: data().animation,
      animation_duration: data().animation_duration,
      animation_delay: data().animation_delay,
    } : {}),
    isActive: ctx.isCurrent && !ctx.isExiting,
    static_content: data().static_content,
    background_color: item.data?.background_color || data().background_color,
    background_blend_mode: item.data?.background_blend_mode || data().background_blend_mode,
    text_background: loopar.utils.trueValue(data().text_background) ? 1 : item.data?.text_background,
    text_background_class: data().text_background_class || item.data?.text_background_class,
    content_animation: data().content_animation || item.data?.content_animation,
    is_prev_slide: ctx.isPrev ? 1 : 0,
    node: node(),
  });

  // The current slide, and the one leaving (under it, for the transition).
  // A slide that turns from current into the leaving one mounts again, so
  // its entrance animation plays the next time it comes back.
  const renderSlide = (item: any, ctx: SlideContext): JSX.Element => {
    if (!item) return null;
    if (isRenderedSlide(item)) {
      return <Show when={ctx.isCurrent}>{typeof item === "function" ? item() : item}</Show>;
    }
    const visible = () => ctx.isCurrent || (!designer.designerMode && ctx.isPrev);
    return (
      <Show when={visible()}>
        <For each={[ctx.isPrev ? "prev" : "current"]}>{(role) => (
          <Droppable
            class={`w-full [grid-area:1/1] ${role === "prev" ? "z-0" : "z-10"} ${designer.designerMode ? "overflow-x-auto pt-3" : ""}`}
            data={slideData(item, ctx)}
            index={ctx.index}
            elements={[{ ...item, element: item.element || "banner", data: slideData(item, ctx), haveCarousel: true, elements: item.elements }]}
          />
        )}</For>
      </Show>
    );
  };

  const arrows = () => data().arrows !== false && itemCount() > 1;
  const renderArrowLeft = (slots: { onClick: () => void; hovered: boolean }) => (
    <Show when={arrows()}><ArrowButton variant={viewMode()} direction="left" onClick={slots.onClick} hovered={slots.hovered} /></Show>
  );
  const renderArrowRight = (slots: { onClick: () => void; hovered: boolean }) => (
    <Show when={arrows()}><ArrowButton variant={viewMode()} direction="right" onClick={slots.onClick} hovered={slots.hovered} /></Show>
  );

  const renderIndicators = (slots: { current: number; count: number; goTo: (i: number) => void }) => (
    <Show when={data().indicators !== false && slots.count > 1}>
      <div class="absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1.5 md:bottom-4">
        <For each={Array.from({ length: slots.count }, (_, i) => i)}>{(i) => {
          const active = () => i === slots.current;
          const cls = () => (viewMode() === "gallery"
            ? `h-2 rounded-full transition-all ${active() ? "w-5 bg-primary" : "w-2 bg-background/70 hover:bg-background"}`
            : `h-2.5 w-2.5 rounded-full transition-all duration-200 ${active() ? "scale-110 bg-white" : "bg-white/50 hover:bg-white/75"}`);
          return (
            <button
              type="button"
              class={`${cls()} focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2`}
              onClick={(e) => { e.preventDefault(); slots.goTo(i); }}
              aria-label={`Go to slide ${i + 1}`}
              aria-current={active() ? "true" : "false"}
            />
          );
        }}</For>
      </div>
    </Show>
  );

  const renderBefore = (slots: { index: number; count: number }) => (
    <>
      <Show when={viewMode() === "gallery" && slots.count > 1 && !designer.designerMode}>
        <div class="absolute right-2 top-2 z-20 rounded-md bg-background/70 px-2 py-1 text-xs text-foreground backdrop-blur">
          {slots.index + 1} / {slots.count}
        </div>
      </Show>
      <Show when={designer.designerMode}>
        <div class="absolute bottom-4 left-4 z-30 flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            class="h-8 bg-primary px-3 text-primary-foreground shadow-lg hover:bg-primary/90"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              props.addSlide?.();
              setTimeout(() => handleChange(Math.max(0, (props.elements || []).length)), 0);
            }}
          >
            <PlusIcon class="mr-1 h-4 w-4" />
            {__("Add Slide")}
          </Button>
          <div class="flex items-center gap-1 rounded-md bg-background/80 px-3 py-1.5 text-sm font-medium shadow-lg backdrop-blur-sm">
            <span class="text-foreground">{index() + 1}</span>
            <span class="text-muted-foreground">/</span>
            <span class="text-muted-foreground">{itemCount() || 0}</span>
          </div>
        </div>
      </Show>
    </>
  );

  const carousel = () => (
    <div
      class={`relative w-full ${designer.designerMode ? "overflow-visible" : "overflow-hidden"} ${viewMode() === "gallery" ? " bg-card" : ""} ${data().touch && !designer.designerMode ? "cursor-grab active:cursor-grabbing" : ""}`}
    >
      <Show
        when={!props.content}
        fallback={<div class="w-full" style={makeContainerStyle(data())}>{props.content}</div>}
      >
        <CarouselBase
          slides={items()}
          renderSlide={renderSlide}
          renderArrowLeft={renderArrowLeft}
          renderArrowRight={renderArrowRight}
          renderIndicators={renderIndicators}
          renderBefore={renderBefore}
          current={index()}
          onChange={handleChange}
          autoplay={!designer.designerMode && (data().autoplay == null ? true : loopar.utils.trueValue(data().autoplay))}
          intervalMs={(parseInt(data().interval, 10) || 5) * 1000}
          pauseOnHover={data().pause == null ? true : loopar.utils.trueValue(data().pause)}
          loop={data().loop !== false}
          keyboard={!!data().keyboard && !designer.designerMode}
          touch={!!data().touch && !designer.designerMode}
          exitDurationMs={CONTENT_EXIT_DURATION}
          transitionDurationMs={transitionDurationMs()}
          containerClassName="group grid w-full select-none grid-cols-1 [grid-template-rows:1fr]"
          containerStyle={makeContainerStyle(data())}
        />
      </Show>

      <Show when={lightboxAvailable()}>
        <button
          type="button"
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); openLightbox(index()); }}
          class="absolute left-2 top-2 z-30 inline-flex h-9 w-9 items-center justify-center rounded-full bg-background/70 text-foreground/80 opacity-0 backdrop-blur transition-all hover:bg-background hover:text-foreground hover:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring group-hover:opacity-100"
          aria-label={__("Open fullscreen")}
        >
          <Maximize2Icon class="h-4 w-4" />
        </button>
      </Show>
    </div>
  );

  const lightbox = () => (
    <Show when={lightboxAvailable()}>
      <CarouselLightbox
        open={lightboxIndex() != null}
        index={lightboxIndex()}
        onChange={setLightboxIndex}
        onClose={closeLightbox}
        slides={items()}
        renderSlide={renderSlide}
        renderArrowLeft={renderArrowLeft}
        renderArrowRight={renderArrowRight}
        renderIndicators={renderIndicators}
        loop={data().loop !== false}
        exitDurationMs={CONTENT_EXIT_DURATION}
        transitionDurationMs={transitionDurationMs()}
      />
    </Show>
  );

  return (
    <Show
      when={itemCount() || props.content}
      fallback={
        <div class="relative w-full overflow-hidden" style={makeContainerStyle(data())}>
          <div class="absolute inset-0 flex items-center justify-center bg-muted/20">
            <p class="text-muted-foreground">{__("No slides available")}</p>
          </div>
        </div>
      }
    >
      <Show when={viewMode() !== "grid"} fallback={
        <>
          <GridView
            items={items()}
            page={props.page}
            data={data()}
            node={node()}
            designerMode={!!designer.designerMode}
            lightboxAvailable={lightboxAvailable()}
            openLightbox={openLightbox}
            onLoadMore={props.onLoadMore}
            hasMore={!!props.hasMore}
            isLoadingMore={!!props.isLoadingMore}
            onLoadPrev={props.onLoadPrev}
            hasPrev={!!props.hasPrev}
            isLoadingPrev={!!props.isLoadingPrev}
            addSlide={props.addSlide}
          />
          {lightbox()}
        </>
      }>
        <Show when={viewMode() === "gallery"} fallback={<>{carousel()}{lightbox()}</>}>
          <div class="flex w-full flex-col gap-3">
            {carousel()}
            <Show when={itemCount() > 1 && data().thumbs !== false}>
              <ThumbStrip items={items()} current={index()} onSelect={handleChange} />
            </Show>
            {lightbox()}
          </div>
        </Show>
      </Show>
    </Show>
  );
};

export default BaseCarousel;

BaseCarousel.metaFields = carouselMetaFields;
