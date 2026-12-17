import { omit } from "solid-js";
import type { ComponentProps, JSX } from "@solidjs/web";
import * as DialogPrimitive from "@kobalte/core/dialog"
import { X } from "@@tools/icons"
import { cn } from "@cn/lib/utils"

const Dialog = DialogPrimitive.Root
const DialogTrigger = DialogPrimitive.Trigger
const DialogPortal = DialogPrimitive.Portal
const DialogClose = DialogPrimitive.CloseButton

const DialogOverlay = (props: ComponentProps<typeof DialogPrimitive.Overlay> & { class?: string }) => (
  <DialogPrimitive.Overlay
    class={cn(
      "fixed inset-0 z-50 bg-black/80 data-[expanded]:animate-in data-[closed]:animate-out data-[closed]:fade-out-0 data-[expanded]:fade-in-0",
      props.class
    )}
    {...omit(props, "class")}
  />
)

const DialogContent = (props: ComponentProps<typeof DialogPrimitive.Content> & { class?: string; children?: JSX.Element }) => (
  <DialogPortal>
    <DialogOverlay />
    <DialogPrimitive.Content
      class={cn(
        "fixed left-[50%] top-[50%] z-50 grid w-full max-w-lg translate-x-[-50%] translate-y-[-50%] gap-4 border bg-background p-6 shadow-lg duration-200 data-[expanded]:animate-in data-[closed]:animate-out data-[closed]:fade-out-0 data-[expanded]:fade-in-0 data-[closed]:zoom-out-95 data-[expanded]:zoom-in-95 sm:rounded-lg",
        props.class
      )}
      {...omit(props, "class", "children")}
    >
      {props.children}
      <DialogPrimitive.CloseButton class="absolute right-4 top-4 rounded-sm opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:pointer-events-none">
        <X class="h-4 w-4" />
        <span class="sr-only">Close</span>
      </DialogPrimitive.CloseButton>
    </DialogPrimitive.Content>
  </DialogPortal>
)

const DialogHeader = (props: ComponentProps<"div">) => (
  <div class={cn("flex flex-col space-y-1.5 text-center sm:text-left", props.class)} {...omit(props, "class")} />
)

const DialogFooter = (props: ComponentProps<"div">) => (
  <div class={cn("flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2", props.class)} {...omit(props, "class")} />
)

const DialogTitle = (props: ComponentProps<typeof DialogPrimitive.Title> & { class?: string }) => (
  <DialogPrimitive.Title class={cn("text-lg font-semibold leading-none tracking-tight", props.class)} {...omit(props, "class")} />
)

const DialogDescription = (props: ComponentProps<typeof DialogPrimitive.Description> & { class?: string }) => (
  <DialogPrimitive.Description class={cn("text-sm text-muted-foreground", props.class)} {...omit(props, "class")} />
)

export {
  Dialog,
  DialogPortal,
  DialogOverlay,
  DialogClose,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
}
