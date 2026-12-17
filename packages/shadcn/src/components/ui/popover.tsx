import { omit } from "solid-js";
import type { ComponentProps } from "@solidjs/web";
import * as PopoverPrimitive from "@kobalte/core/popover"
import { cn } from "@cn/lib/utils"

/**
 * Popover on Kobalte. Placement goes on the root
 * (`<Popover placement="bottom-start" gutter={4}>`).
 */
const Popover = (props: ComponentProps<typeof PopoverPrimitive.Root>) => (
  <PopoverPrimitive.Root gutter={4} {...props} />
)
const PopoverTrigger = PopoverPrimitive.Trigger
const PopoverAnchor = PopoverPrimitive.Anchor

const PopoverContent = (props: ComponentProps<typeof PopoverPrimitive.Content> & { class?: string }) => (
  <PopoverPrimitive.Portal>
    <PopoverPrimitive.Content
      class={cn(
        "z-50 w-72 rounded-md border bg-popover p-4 text-popover-foreground shadow-md outline-none data-[expanded]:animate-in data-[closed]:animate-out data-[closed]:fade-out-0 data-[expanded]:fade-in-0 data-[closed]:zoom-out-95 data-[expanded]:zoom-in-95",
        props.class
      )}
      {...omit(props, "class")}
    />
  </PopoverPrimitive.Portal>
)

export { Popover, PopoverTrigger, PopoverAnchor, PopoverContent }
