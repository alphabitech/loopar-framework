import { omit } from "solid-js";
import type { ComponentProps, JSX } from "@solidjs/web";
import * as ContextMenuPrimitive from "@kobalte/core/context-menu"
import { Check, ChevronRight, Circle } from "@@tools/icons"
import { cn } from "@cn/lib/utils"

/** Context menu (right click) on Kobalte. The trigger is the area that opens it. */
const ContextMenu = ContextMenuPrimitive.Root
const ContextMenuTrigger = ContextMenuPrimitive.Trigger
const ContextMenuGroup = ContextMenuPrimitive.Group
const ContextMenuPortal = ContextMenuPrimitive.Portal
const ContextMenuSub = ContextMenuPrimitive.Sub
const ContextMenuRadioGroup = ContextMenuPrimitive.RadioGroup

const ContextMenuSubTrigger = (props: ComponentProps<typeof ContextMenuPrimitive.SubTrigger> & { inset?: boolean; class?: string; children?: JSX.Element }) => (
  <ContextMenuPrimitive.SubTrigger
    class={cn(
      "flex cursor-default select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none focus:bg-accent data-[expanded]:bg-accent",
      props.inset && "pl-8",
      props.class
    )}
    {...omit(props, "class", "inset", "children")}
  >
    {props.children}
    <ChevronRight class="ml-auto h-4 w-4" />
  </ContextMenuPrimitive.SubTrigger>
)

const ContextMenuSubContent = (props: ComponentProps<typeof ContextMenuPrimitive.SubContent> & { class?: string }) => (
  <ContextMenuPrimitive.Portal>
    <ContextMenuPrimitive.SubContent
      class={cn(
        "z-50 min-w-[8rem] overflow-hidden rounded-md border bg-popover p-1 text-popover-foreground shadow-lg data-[expanded]:animate-in data-[closed]:animate-out data-[closed]:fade-out-0 data-[expanded]:fade-in-0 data-[closed]:zoom-out-95 data-[expanded]:zoom-in-95",
        props.class
      )}
      {...omit(props, "class")}
    />
  </ContextMenuPrimitive.Portal>
)

const ContextMenuContent = (props: ComponentProps<typeof ContextMenuPrimitive.Content> & { class?: string }) => (
  <ContextMenuPrimitive.Portal>
    <ContextMenuPrimitive.Content
      class={cn(
        "z-50 min-w-[8rem] overflow-hidden rounded-md border bg-popover p-1 text-popover-foreground shadow-md data-[expanded]:animate-in data-[closed]:animate-out data-[closed]:fade-out-0 data-[expanded]:fade-in-0 data-[closed]:zoom-out-95 data-[expanded]:zoom-in-95",
        props.class
      )}
      {...omit(props, "class")}
    />
  </ContextMenuPrimitive.Portal>
)

const ContextMenuItem = (props: ComponentProps<typeof ContextMenuPrimitive.Item> & { inset?: boolean; class?: string }) => (
  <ContextMenuPrimitive.Item
    class={cn(
      "relative flex cursor-default select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none transition-colors focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
      props.inset && "pl-8",
      props.class
    )}
    {...omit(props, "class", "inset")}
  />
)

const ContextMenuCheckboxItem = (props: ComponentProps<typeof ContextMenuPrimitive.CheckboxItem> & { class?: string; children?: JSX.Element }) => (
  <ContextMenuPrimitive.CheckboxItem
    class={cn(
      "relative flex cursor-default select-none items-center rounded-sm py-1.5 pl-8 pr-2 text-sm outline-none transition-colors focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
      props.class
    )}
    {...omit(props, "class", "children")}
  >
    <span class="absolute left-2 flex h-3.5 w-3.5 items-center justify-center">
      <ContextMenuPrimitive.ItemIndicator>
        <Check class="h-4 w-4" />
      </ContextMenuPrimitive.ItemIndicator>
    </span>
    {props.children}
  </ContextMenuPrimitive.CheckboxItem>
)

const ContextMenuRadioItem = (props: ComponentProps<typeof ContextMenuPrimitive.RadioItem> & { class?: string; children?: JSX.Element }) => (
  <ContextMenuPrimitive.RadioItem
    class={cn(
      "relative flex cursor-default select-none items-center rounded-sm py-1.5 pl-8 pr-2 text-sm outline-none transition-colors focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
      props.class
    )}
    {...omit(props, "class", "children")}
  >
    <span class="absolute left-2 flex h-3.5 w-3.5 items-center justify-center">
      <ContextMenuPrimitive.ItemIndicator>
        <Circle class="h-2 w-2 fill-current" />
      </ContextMenuPrimitive.ItemIndicator>
    </span>
    {props.children}
  </ContextMenuPrimitive.RadioItem>
)

/** A heading inside the menu. A plain element: Kobalte's GroupLabel only works inside a Group. */
const ContextMenuLabel = (props: ComponentProps<"div"> & { inset?: boolean; class?: string }) => (
  <div
    class={cn("px-2 py-1.5 text-sm font-semibold text-foreground", props.inset && "pl-8", props.class)}
    {...omit(props, "class", "inset")}
  />
)

const ContextMenuSeparator = (props: ComponentProps<typeof ContextMenuPrimitive.Separator> & { class?: string }) => (
  <ContextMenuPrimitive.Separator class={cn("-mx-1 my-1 h-px bg-muted", props.class)} {...omit(props, "class")} />
)

const ContextMenuShortcut = (props: ComponentProps<"span">) => (
  <span class={cn("ml-auto text-xs tracking-widest opacity-60", props.class)} {...omit(props, "class")} />
)

export {
  ContextMenu,
  ContextMenuTrigger,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuCheckboxItem,
  ContextMenuRadioItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuGroup,
  ContextMenuPortal,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuRadioGroup,
}
