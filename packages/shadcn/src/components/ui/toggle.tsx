import { omit } from "solid-js";
import type { ComponentProps } from "@solidjs/web";
import * as ToggleButtonPrimitive from "@kobalte/core/toggle-button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@cn/lib/utils"

const toggleVariants = cva(
  "inline-flex items-center justify-center rounded-md text-sm font-medium ring-offset-background transition-colors hover:bg-muted hover:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 data-[pressed]:bg-accent data-[pressed]:text-accent-foreground",
  {
    variants: {
      variant: {
        default: "bg-transparent",
        outline:
          "border border-input bg-transparent hover:bg-accent hover:text-accent-foreground",
      },
      size: {
        default: "h-10 px-3",
        sm: "h-9 px-2.5",
        lg: "h-11 px-5",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

const Toggle = (props: ComponentProps<typeof ToggleButtonPrimitive.Root> & VariantProps<typeof toggleVariants> & { class?: string }) => (
  <ToggleButtonPrimitive.Root
    class={cn(toggleVariants({ variant: props.variant, size: props.size, className: props.class }))}
    {...omit(props, "class", "variant", "size")}
  />
)

export { Toggle, toggleVariants }
