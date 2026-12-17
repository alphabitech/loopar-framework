import { omit } from "solid-js";
import type { ComponentProps } from "@solidjs/web";
import { cn } from "@cn/lib/utils"

const Card = (props: ComponentProps<"div">) => (
  <div class={cn("rounded-lg border bg-card text-card-foreground shadow-sm", props.class)} {...omit(props, "class")} />
)

const CardHeader = (props: ComponentProps<"div">) => (
  <div class={cn("flex flex-col space-y-1.5 p-6", props.class)} {...omit(props, "class")} />
)

const CardTitle = (props: ComponentProps<"h3">) => (
  <h3 class={cn("text-2xl font-semibold leading-none tracking-tight", props.class)} {...omit(props, "class")} />
)

const CardDescription = (props: ComponentProps<"p">) => (
  <p class={cn("text-sm text-muted-foreground", props.class)} {...omit(props, "class")} />
)

const CardContent = (props: ComponentProps<"div">) => (
  <div class={cn("p-6 pt-0", props.class)} {...omit(props, "class")} />
)

const CardFooter = (props: ComponentProps<"div">) => (
  <div class={cn("flex items-center p-6 pt-0", props.class)} {...omit(props, "class")} />
)

export { Card, CardHeader, CardFooter, CardTitle, CardDescription, CardContent }
