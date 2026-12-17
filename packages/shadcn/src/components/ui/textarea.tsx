import { omit } from "solid-js";
import type { ComponentProps } from "@solidjs/web";
import { cn } from "@cn/lib/utils"

export type TextareaProps = ComponentProps<"textarea">

const Textarea = (props: TextareaProps) => (
  <textarea
    class={cn(
      "flex min-h-[80px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50",
      props.class
    )}
    {...omit(props, "class")}
  />
)

export { Textarea }
