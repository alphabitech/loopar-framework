import { omit } from "solid-js";
import type { ComponentProps } from "@solidjs/web";
import { cva } from "class-variance-authority"
import { cn } from "@cn/lib/utils"

const labelVariants = cva(
  "text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
)

const Label = (props: ComponentProps<"label">) => (
  <label class={cn(labelVariants(), props.class)} {...omit(props, "class")} />
)

export { Label }
