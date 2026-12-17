import { omit } from "solid-js";
import type { ComponentProps } from "@solidjs/web";
import { cn } from "@cn/lib/utils"

function Skeleton(props: ComponentProps<"div">) {
  return <div class={cn("animate-pulse rounded-md bg-primary/10", props.class)} {...omit(props, "class")} />
}

export { Skeleton }
