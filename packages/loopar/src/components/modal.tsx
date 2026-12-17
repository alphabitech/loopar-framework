import { Show } from "solid-js";
import { Droppable } from "@droppable";
import { Button } from "@cn/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@cn/components/ui/dialog";
import { useDesigner } from "@context/designer-context";
import { DynamicIcon } from "@icon";
import { VARIANTS } from "./base/ComponentDefaults";
import { rootProps } from "./base/root-props.ts";
import { cn } from "@cn/lib/utils";

const WIDTH = { sm: "sm:max-w-sm", md: "sm:max-w-lg", lg: "sm:max-w-2xl", xl: "sm:max-w-4xl" };

/**
 * A button that opens a dialog with any content dropped inside (a form, a
 * video, terms…). While designing, the content is shown inline below the
 * trigger so it can be edited.
 */
export default function Modal(props?) {
  const designer = useDesigner();
  const data = () => props.data || {};
  const triggerContent = () => (
    <>
      <Show when={data().trigger_icon}><DynamicIcon icon={{ value: data().trigger_icon }} class="size-4" /></Show>
      {data().trigger_label || "Open"}
    </>
  );
  const variant = () => VARIANTS[data().trigger_variant] || VARIANTS.default;

  return (
    <Show
      when={!designer?.designerMode}
      fallback={
        <div {...rootProps(props)} class={cn("space-y-3", props.class)}>
          <Button type="button" variant={variant()}>{triggerContent()}</Button>
          <div class="rounded-lg border border-dashed p-4">
            <Show when={data().title}><h3 class="text-lg font-semibold">{data().title}</h3></Show>
            <Show when={data().description}><p class="text-sm text-muted-foreground">{data().description}</p></Show>
            <Droppable {...props} class="min-h-16" />
          </div>
        </div>
      }
    >
      <div {...rootProps(props)}>
        <Dialog>
          <DialogTrigger as={Button} type="button" variant={variant()}>{triggerContent()}</DialogTrigger>
          <DialogContent class={cn("max-h-[90vh] overflow-y-auto", WIDTH[data().width] || WIDTH.md)}>
            <Show when={data().title || data().description}>
              <DialogHeader>
                <Show when={data().title}><DialogTitle>{data().title}</DialogTitle></Show>
                <Show when={data().description}><DialogDescription>{data().description}</DialogDescription></Show>
              </DialogHeader>
            </Show>
            <Droppable {...props} class="space-y-4" />
          </DialogContent>
        </Dialog>
      </div>
    </Show>
  );
}

Modal.metaFields = () => [
  {
    group: "custom",
    elements: {
      trigger_variant: {
        element: SELECT,
        data: { label: "Button style", options: Object.keys(VARIANTS).map((k) => ({ value: VARIANTS[k], label: k })) },
      },
      trigger_icon: { element: ICON_INPUT, data: { label: "Button icon" } },
      width: {
        element: SELECT,
        data: { label: "Width", options: [{ value: "sm", label: "Small" }, { value: "md", label: "Medium" }, { value: "lg", label: "Large" }, { value: "xl", label: "Extra large" }], selected: "md" },
      },
    },
  },
];
