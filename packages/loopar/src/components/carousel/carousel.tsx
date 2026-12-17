import { createEffect, createSignal, For, onCleanup, onSettled, Show, untrack } from "solid-js";
import type { JSX } from "@solidjs/web";

/** What a slide knows about itself: getters, read where they are used. */
export type SlideContext = {
  readonly index: number;
  readonly isCurrent: boolean;
  readonly isPrev: boolean;
  readonly isActive: boolean;
  readonly isExiting: boolean;
  readonly isTransitioning: boolean;
};

type Slots = { index: number; prevIndex: number; count: number; hovered: boolean; goTo: (i: number) => void; next: () => void; prev: () => void };

type CarouselProps = {
  slides?: any[];
  renderSlide: (slide: any, ctx: SlideContext) => JSX.Element;
  defaultIndex?: number;
  current?: number;
  onChange?: (index: number, previous: number) => void;
  autoplay?: boolean;
  intervalMs?: number;
  pauseOnHover?: boolean;
  loop?: boolean;
  keyboard?: boolean;
  touch?: boolean;
  swipeThreshold?: number;
  swipeVelocity?: number;
  exitDurationMs?: number;
  transitionDurationMs?: number;
  containerClassName?: string;
  containerStyle?: JSX.CSSProperties;
  ariaLabel?: string;
  renderArrowLeft?: (slots: { onClick: () => void; hovered: boolean; count: number; disabled: boolean }) => JSX.Element;
  renderArrowRight?: (slots: { onClick: () => void; hovered: boolean; count: number; disabled: boolean }) => JSX.Element;
  renderIndicators?: (slots: { current: number; count: number; goTo: (i: number) => void }) => JSX.Element;
  renderBefore?: (slots: Slots) => JSX.Element;
  renderAfter?: (slots: { current: number; count: number; goTo: (i: number) => void; slides: any[] }) => JSX.Element;
  onSlideEnter?: (index: number) => void;
};

/**
 * Slides with exit/enter timing, autoplay (restarted after every human
 * navigation, paused while hovered), keyboard and swipe. Controlled through
 * `current`/`onChange` or on its own (`defaultIndex`).
 */
export default function CarouselBase(props: CarouselProps) {
  const slides = () => props.slides || [];
  const count = () => slides().length;
  const loop = () => props.loop !== false;
  const isControlled = () => typeof props.current === "number";
  const exitMs = () => props.exitDurationMs ?? 0;
  const transitionMs = () => props.transitionDurationMs ?? 500;

  // The controlled `current` seeds both: a remount (a cookie-restored slide) starts where it was.
  const start = untrack(() => clampIndex(typeof props.current === "number" ? props.current : props.defaultIndex ?? 0, count()));
  const [internalIndex, setInternalIndex] = createSignal(start, { ownedWrite: true });
  const [prevIndex, setPrevIndex] = createSignal(start, { ownedWrite: true });
  const [isExiting, setIsExiting] = createSignal(false, { ownedWrite: true });
  const [isTransitioning, setIsTransitioning] = createSignal(false, { ownedWrite: true });
  const [isHovered, setIsHovered] = createSignal(false, { ownedWrite: true });

  // Plain mirrors: read in the same tick they are written.
  let indexNow = start;
  let hovered = false;
  let exitTimeout: ReturnType<typeof setTimeout> | null = null;
  let transitionTimeout: ReturnType<typeof setTimeout> | null = null;
  let interval: ReturnType<typeof setInterval> | null = null;
  const touchState = { startX: 0, startY: 0, endX: 0, endY: 0, isDragging: false, startTime: 0 };

  const index = () => (isControlled() ? clampIndex(props.current, count()) : internalIndex());

  const goTo = (nextIndex: number) => {
    if (count() === 0) return;
    const wrapped = wrapIndex(nextIndex, count(), loop());
    if (wrapped === null || wrapped === indexNow) return;

    const commit = () => {
      const previous = indexNow;
      setPrevIndex(previous);
      if (!isControlled()) setInternalIndex(wrapped);
      indexNow = wrapped;
      props.onChange?.(wrapped, previous);
      props.onSlideEnter?.(wrapped);

      if (transitionMs() > 0) {
        setIsTransitioning(true);
        if (transitionTimeout) clearTimeout(transitionTimeout);
        transitionTimeout = setTimeout(() => setIsTransitioning(false), transitionMs());
      }
    };

    if (exitMs() > 0) {
      if (exitTimeout) clearTimeout(exitTimeout);
      if (transitionTimeout) clearTimeout(transitionTimeout);
      setIsTransitioning(false);
      setIsExiting(true);
      exitTimeout = setTimeout(() => {
        setIsExiting(false);
        commit();
      }, exitMs());
      return;
    }
    commit();
  };

  const next = () => goTo(indexNow + 1);
  const prev = () => goTo(indexNow - 1);

  const clearAutoplay = () => {
    if (interval) {
      clearInterval(interval);
      interval = null;
    }
  };

  const startAutoplay = () => {
    if (!props.autoplay || count() <= 1) return;
    clearAutoplay();
    interval = setInterval(next, Math.max(1000, props.intervalMs ?? 5000));
  };

  const pauseOnHover = () => props.pauseOnHover !== false;

  // After a human navigation the countdown starts again (or stays paused while hovered).
  const restartAutoplay = () => {
    if (pauseOnHover() && hovered) {
      clearAutoplay();
      return;
    }
    startAutoplay();
  };

  const userGoTo = (i: number) => { goTo(i); restartAutoplay(); };
  const userNext = () => { next(); restartAutoplay(); };
  const userPrev = () => { prev(); restartAutoplay(); };

  // A controlled change from outside (another view, a cookie) moves this one too.
  createEffect(() => props.current, (current) => {
    if (typeof current !== "number" || current === indexNow) return;
    indexNow = current;
    restartAutoplay();
  });

  // Autoplay follows its options.
  createEffect(
    () => [!!props.autoplay, count(), props.intervalMs] as const,
    () => {
      if (!(pauseOnHover() && hovered)) startAutoplay();
      return clearAutoplay;
    },
  );

  onCleanup(() => {
    clearAutoplay();
    if (exitTimeout) clearTimeout(exitTimeout);
    if (transitionTimeout) clearTimeout(transitionTimeout);
  });

  const setHover = (on: boolean) => {
    hovered = on;
    setIsHovered(on);
    if (!pauseOnHover()) return;
    if (on) clearAutoplay();
    else startAutoplay();
  };

  createEffect(() => !!props.keyboard, (enabled) => {
    if (!enabled) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") { e.preventDefault(); userPrev(); }
      else if (e.key === "ArrowRight") { e.preventDefault(); userNext(); }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  });

  const touchEnabled = () => props.touch !== false;

  const pointerStart = (x: number, y: number) => {
    if (!touchEnabled() || count() <= 1) return;
    Object.assign(touchState, { startX: x, startY: y, endX: x, endY: y, isDragging: true, startTime: Date.now() });
    clearAutoplay();
  };

  const pointerMove = (x: number, y: number, e?: Event) => {
    if (!touchState.isDragging) return;
    touchState.endX = x;
    touchState.endY = y;
    if (e?.cancelable) {
      const dx = Math.abs(x - touchState.startX);
      const dy = Math.abs(y - touchState.startY);
      if (dx > dy && dx > 10) e.preventDefault();
    }
  };

  const pointerEnd = () => {
    if (!touchState.isDragging) return;
    const { startX, endX, startY, endY, startTime } = touchState;
    const dx = endX - startX;
    const dy = endY - startY;
    const dt = Math.max(1, Date.now() - startTime);
    const velocity = Math.abs(dx) / dt;
    if (Math.abs(dx) > Math.abs(dy) && (Math.abs(dx) > (props.swipeThreshold ?? 50) || velocity > (props.swipeVelocity ?? 0.3))) {
      if (dx > 0) prev(); else next();
    }
    touchState.isDragging = false;
    restartAutoplay();
  };

  const onMouseLeave = () => {
    if (touchState.isDragging) touchState.isDragging = false;
    setHover(false);
  };

  // Touch moves must be able to cancel the page's scroll: a non-passive listener.
  let container!: HTMLDivElement;
  onSettled(() => {
    const move = (e: TouchEvent) => { const t = e.touches?.[0]; if (t) pointerMove(t.clientX, t.clientY, e); };
    container?.addEventListener("touchmove", move, { passive: false });
    return () => container?.removeEventListener("touchmove", move);
  });

  const ctx = (i: number): SlideContext => ({
    index: i,
    get isCurrent() { return i === index(); },
    get isPrev() { return i === prevIndex() && i !== index(); },
    get isActive() { return i === index() && !isExiting(); },
    get isExiting() { return isExiting(); },
    get isTransitioning() { return isTransitioning(); },
  });

  return (
    <div
      ref={container}
      class={props.containerClassName || ""}
      style={props.containerStyle}
      role={props.ariaLabel ? "region" : undefined}
      aria-label={props.ariaLabel}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={onMouseLeave}
      onTouchStart={(e) => { const t = e.touches?.[0]; if (t) pointerStart(t.clientX, t.clientY); }}
      onTouchEnd={pointerEnd}
      onMouseDown={(e) => pointerStart(e.clientX, e.clientY)}
      onMouseMove={(e) => { if (touchState.isDragging) pointerMove(e.clientX, e.clientY); }}
      onMouseUp={pointerEnd}
    >
      <Show when={count() > 0}>
        {props.renderBefore?.({
          get index() { return index(); },
          get prevIndex() { return prevIndex(); },
          get count() { return count(); },
          get hovered() { return isHovered(); },
          goTo: userGoTo,
          next: userNext,
          prev: userPrev,
        } as Slots)}

        <For each={slides()}>{(slide, i) => props.renderSlide(slide, ctx(i()))}</For>

        {props.renderArrowLeft?.({
          onClick: userPrev,
          get hovered() { return isHovered(); },
          get count() { return count(); },
          get disabled() { return !loop() && index() === 0; },
        })}
        {props.renderArrowRight?.({
          onClick: userNext,
          get hovered() { return isHovered(); },
          get count() { return count(); },
          get disabled() { return !loop() && index() === count() - 1; },
        })}
        {props.renderIndicators?.({ get current() { return index(); }, get count() { return count(); }, goTo: userGoTo })}
        {props.renderAfter?.({ get current() { return index(); }, get count() { return count(); }, goTo: userGoTo, get slides() { return slides(); } })}
      </Show>
    </div>
  );
}

function clampIndex(i?, count?) {
  if (count <= 0) return 0;
  const n = Math.floor(Number(i) || 0);
  return Math.max(0, Math.min(count - 1, n));
}

function wrapIndex(i?, count?, loop?) {
  if (count <= 0) return null;
  if (loop) return ((i % count) + count) % count;
  if (i < 0 || i >= count) return null;
  return i;
}
