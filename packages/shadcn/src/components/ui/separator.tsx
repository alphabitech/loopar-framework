import { omit } from "solid-js";
import type { ComponentProps } from "@solidjs/web";
import * as SeparatorPrimitive from "@kobalte/core/separator"
import { cn } from "@cn/lib/utils"

const Separator = (props: ComponentProps<typeof SeparatorPrimitive.Root> & { class?: string }) => (
  <SeparatorPrimitive.Root
    orientation={props.orientation ?? "horizontal"}
    class={cn(
      "shrink-0 border-none bg-border",
      (props.orientation ?? "horizontal") === "horizontal" ? "h-[1px] w-full" : "h-full w-[1px]",
      props.class
    )}
    {...omit(props, "class", "orientation")}
  />
)

export { Separator }
