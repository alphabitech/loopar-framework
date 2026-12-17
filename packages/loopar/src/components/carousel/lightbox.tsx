import { Show } from "solid-js";
import { Dialog, DialogContent, DialogTitle } from "@cn/components/ui/dialog";
import CarouselBase from "./carousel.tsx";
import { __ } from "@global/i18n";

/** The slides full screen, one at a time (keys and swipes, no autoplay). */
export default function CarouselLightbox(props: {
  open: boolean;
  index: number | null;
  onChange: (i: number) => void;
  onClose?: () => void;
  slides?: any[];
  renderSlide: (slide: any, ctx: any) => any;
  renderArrowLeft?: (slots: any) => any;
  renderArrowRight?: (slots: any) => any;
  renderIndicators?: (slots: any) => any;
  loop?: boolean;
  exitDurationMs?: number;
  transitionDurationMs?: number;
}) {
  return (
    <Dialog open={props.open} onOpenChange={(o) => { if (!o) props.onClose?.(); }}>
      <DialogContent class="h-[92vh] w-full max-w-[96vw] gap-0 overflow-hidden border-0 bg-black/95 p-0 sm:rounded-xl md:max-w-[92vw]">
        <DialogTitle class="sr-only">{__("Image viewer")}</DialogTitle>
        <Show when={props.open && props.index != null}>
          <div class="absolute inset-0">
            <CarouselBase
              slides={props.slides || []}
              renderSlide={props.renderSlide}
              renderArrowLeft={props.renderArrowLeft}
              renderArrowRight={props.renderArrowRight}
              renderIndicators={props.renderIndicators}
              current={props.index}
              onChange={props.onChange}
              autoplay={false}
              loop={props.loop !== false}
              keyboard
              touch
              exitDurationMs={props.exitDurationMs ?? 0}
              transitionDurationMs={props.transitionDurationMs ?? 500}
              containerClassName="group absolute inset-0 grid h-full w-full select-none grid-cols-1 items-center overflow-hidden [grid-template-rows:1fr]"
            />
          </div>
        </Show>
      </DialogContent>
    </Dialog>
  );
}
