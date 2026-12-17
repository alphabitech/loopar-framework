import { createMemo, Show } from "solid-js";
import { Droppable } from "@droppable";
import { ChevronDownIcon, ChevronUpIcon } from "@@tools/icons";
import { usePersist } from "@services/persist-state";
import { useDesigner } from "@context/designer-context";
import { useDocument } from "@loopar/document";
import { cn } from "@cn/lib/utils";
import { rootProps } from "./base/root-props.ts";

const DEFAULTS = {
  gap: 4,
  padding_y: "md",
  full_width: false,
};

const MIN_HEIGHT = { half: "min-h-[50vh]", screen: "min-h-[calc(100vh-var(--spacing-web-header-height,0px))]" };
const CONTENT_ALIGN = { center: "justify-center", end: "justify-end" };
const VIDEO_OVERLAY = { light: "bg-black/20", medium: "bg-black/40", strong: "bg-black/60" };
// Background video: a direct file (.mp4/.webm). Streaming platforms belong in video_embed.
const VIDEO_FILE = /^https?:\/\/\S+\.(mp4|webm|ogv|mov)(\?\S*)?$/i;

const PADDING_Y = {
  none: "py-0",
  sm: "py-4 md:py-6 lg:py-8",
  md: "py-8 md:py-12 lg:py-24",
  lg: "py-12 md:py-16 lg:py-32",
  xl: "py-16 md:py-24 lg:py-40",
};

export default function Section(props?) {
  const designer = useDesigner();
  const doc = useDocument();
  const data = (): Record<string, any> => props.data || {};

  const [collapsed, setCollapsed] = usePersist(() => props.node, false);

  const config = createMemo((): Record<string, any> => ({
    ...DEFAULTS,
    ...data(),
    gap: data().gap ?? (doc.spacing || {}).gap ?? DEFAULTS.gap,
  }));

  // The collapse toggle is an editing aid: visitors never see it, and a
  // section collapsed while designing still renders on the public page.
  const collapsible = () => !!designer.designing;
  const hidden = () => collapsible() && collapsed();

  const videoSrc = () => (VIDEO_FILE.test(String(data().background_video || "").trim()) ? String(data().background_video).trim() : null);

  const gap = () => {
    const sp = parseInt(config().gap);
    return Number.isNaN(sp) ? DEFAULTS.gap : sp;
  };

  const paddingY = () => PADDING_Y[config().padding_y] || PADDING_Y.md;

  return (
    <div>
      <div class="absolute z-10 flex h-8 w-8">
        <Show when={collapsible()}>
          <Show
            when={collapsed()}
            fallback={<ChevronUpIcon class="h-4 w-4 cursor-pointer text-white" onClick={() => setCollapsed(true)} />}
          >
            <ChevronDownIcon class="h-4 w-4 cursor-pointer text-white" onClick={() => setCollapsed(false)} />
          </Show>
        </Show>
      </div>
      <div class={cn(!config().full_width && "container mx-auto", hidden() && "h-10 overflow-hidden")}>
        <Show when={!hidden()}>
          <section
            {...rootProps(props)}
            class={cn(
              "mx-auto flex",
              !config().full_width && "max-w-[1280px]",
              "flex-col",
              paddingY(),
              MIN_HEIGHT[config().min_height],
              CONTENT_ALIGN[config().content_align],
              videoSrc() && "relative overflow-hidden",
              props.class
            )}
            style={{ gap: `${gap()}rem`, ...props.style }}
          >
            <Show when={videoSrc()}>
              <video
                class="pointer-events-none absolute inset-0 -z-0 h-full w-full object-cover"
                src={videoSrc()}
                autoplay
                muted
                loop
                playsinline
                preload="metadata"
                aria-hidden="true"
              />
              <Show when={config().video_overlay && config().video_overlay !== "none"}>
                <div class={cn("pointer-events-none absolute inset-0", VIDEO_OVERLAY[config().video_overlay])} aria-hidden="true" />
              </Show>
            </Show>
            <Droppable
              {...props}
              class={cn("flex flex-col w-full p-4 lg:p-0", videoSrc() && "relative z-10")}
              style={{ gap: `${gap()}rem` }}
            />
          </section>
        </Show>
      </div>
    </div>
  );
}

Section.metaFields = () => {
  return [
    {
      group: "layout",
      elements: {
        gap: {
          element: SELECT,
          data: {
            label: "Gap",
            options: [0, 1, 2, 3, 4, 5, 6],
            selected: DEFAULTS.gap,
            description: "Gap between rows in rem.",
          },
        },
        padding_y: {
          element: SELECT,
          data: {
            label: "Vertical Padding",
            options: [
              { option: "none", value: "None" },
              { option: "sm", value: "Small" },
              { option: "md", value: "Medium" },
              { option: "lg", value: "Large" },
              { option: "xl", value: "Extra Large" },
            ],
            selected: DEFAULTS.padding_y,
          },
        },
        full_width: {
          element: SWITCH,
          data: {
            label: "Full Width",
            description: "Remove max-width constraint",
          },
        },
        min_height: {
          element: SELECT,
          data: {
            label: "Min Height",
            options: [{ value: "", label: "Content" }, { value: "half", label: "Half screen" }, { value: "screen", label: "Full screen" }],
          },
        },
        content_align: {
          element: SELECT,
          data: {
            label: "Vertical Align",
            description: "Where the content sits when the section is taller than it.",
            options: [{ value: "", label: "Top" }, { value: "center", label: "Center" }, { value: "end", label: "Bottom" }],
          },
        },
        background_video: {
          element: INPUT,
          data: { label: "Background Video", description: "URL of an .mp4/.webm file; plays muted in a loop behind the content." },
        },
        video_overlay: {
          element: SELECT,
          data: {
            label: "Video Overlay",
            options: [{ value: "none", label: "None" }, { value: "light", label: "Light" }, { value: "medium", label: "Medium" }, { value: "strong", label: "Strong" }],
          },
        },
      },
    },
  ];
};