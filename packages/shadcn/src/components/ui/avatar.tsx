import { omit } from "solid-js";
import type { ComponentProps } from "@solidjs/web";
import * as ImagePrimitive from "@kobalte/core/image"
import { cn } from "@cn/lib/utils"

const Avatar = (props: ComponentProps<typeof ImagePrimitive.Root> & { class?: string }) => (
  <ImagePrimitive.Root class={cn("relative flex h-10 w-10 shrink-0 overflow-hidden rounded-full", props.class)} {...omit(props, "class")} />
)

const AvatarImage = (props: ComponentProps<typeof ImagePrimitive.Img> & { class?: string }) => (
  <ImagePrimitive.Img class={cn("aspect-square h-full w-full", props.class)} {...omit(props, "class")} />
)

const AvatarFallback = (props: ComponentProps<typeof ImagePrimitive.Fallback> & { class?: string }) => (
  <ImagePrimitive.Fallback class={cn("flex h-full w-full items-center justify-center rounded-full bg-muted", props.class)} {...omit(props, "class")} />
)

export { Avatar, AvatarImage, AvatarFallback }
