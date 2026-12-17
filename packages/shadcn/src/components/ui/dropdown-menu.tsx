import { omit } from "solid-js";
import type { ComponentProps, JSX } from "@solidjs/web";
import * as DropdownMenuPrimitive from "@kobalte/core/dropdown-menu"
import { Check, ChevronRight, Circle } from "@@tools/icons"
import { cn } from "@cn/lib/utils"

/**
 * Dropdown menu on Kobalte. Placement goes on the root
 * (`<DropdownMenu placement="bottom-end" gutter={4}>`); the trigger renders
 * its own button (`as` to render another component).
 */
const DropdownMenu = (props: ComponentProps<typeof DropdownMenuPrimitive.Root>) => (
  <DropdownMenuPrimitive.Root gutter={4} {...props} />
)
const DropdownMenuTrigger = DropdownMenuPrimitive.Trigger
const DropdownMenuGroup = DropdownMenuPrimitive.Group
const DropdownMenuPortal = DropdownMenuPrimitive.Portal
const DropdownMenuSub = DropdownMenuPrimitive.Sub
const DropdownMenuRadioGroup = DropdownMenuPrimitive.RadioGroup

const DropdownMenuSubTrigger = (props: ComponentProps<typeof DropdownMenuPrimitive.SubTrigger> & { inset?: boolean; class?: string; children?: JSX.Element }) => (
  <DropdownMenuPrimitive.SubTrigger
    class={cn(
      "flex cursor-default select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none focus:bg-accent data-[expanded]:bg-accent",
      props.inset && "pl-8",
      props.class
    )}
    {...omit(props, "class", "inset", "children")}
  >
    {props.children}
    <ChevronRight class="ml-auto h-4 w-4" />
  </DropdownMenuPrimitive.SubTrigger>
)

const DropdownMenuSubContent = (props: ComponentProps<typeof DropdownMenuPrimitive.SubContent> & { class?: string }) => (
  <DropdownMenuPrimitive.Portal>
    <DropdownMenuPrimitive.SubContent
      class={cn(
        "z-50 min-w-[8rem] overflow-hidden rounded-md border bg-popover p-1 text-popover-foreground shadow-lg data-[expanded]:animate-in data-[closed]:animate-out data-[closed]:fade-out-0 data-[expanded]:fade-in-0 data-[closed]:zoom-out-95 data-[expanded]:zoom-in-95",
        props.class
      )}
      {...omit(props, "class")}
    />
  </DropdownMenuPrimitive.Portal>
)

const DropdownMenuContent = (props: ComponentProps<typeof DropdownMenuPrimitive.Content> & { class?: string }) => (
  <DropdownMenuPrimitive.Portal>
    <DropdownMenuPrimitive.Content
      class={cn(
        "z-50 min-w-[8rem] overflow-hidden rounded-md border bg-popover p-1 text-popover-foreground shadow-md data-[expanded]:animate-in data-[closed]:animate-out data-[closed]:fade-out-0 data-[expanded]:fade-in-0 data-[closed]:zoom-out-95 data-[expanded]:zoom-in-95",
        props.class
      )}
      {...omit(props, "class")}
    />
  </DropdownMenuPrimitive.Portal>
)

const DropdownMenuItem = (props: ComponentProps<typeof DropdownMenuPrimitive.Item> & { inset?: boolean; class?: string }) => (
  <DropdownMenuPrimitive.Item
    class={cn(
      "relative flex cursor-default select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none transition-colors focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
      props.inset && "pl-8",
      props.class
    )}
    {...omit(props, "class", "inset")}
  />
)

const DropdownMenuCheckboxItem = (props: ComponentProps<typeof DropdownMenuPrimitive.CheckboxItem> & { class?: string; children?: JSX.Element }) => (
  <DropdownMenuPrimitive.CheckboxItem
    class={cn(
      "relative flex cursor-default select-none items-center rounded-sm py-1.5 pl-8 pr-2 text-sm outline-none transition-colors focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
      props.class
    )}
    {...omit(props, "class", "children")}
  >
    <span class="absolute left-2 flex h-3.5 w-3.5 items-center justify-center">
      <DropdownMenuPrimitive.ItemIndicator>
        <Check class="h-4 w-4" />
      </DropdownMenuPrimitive.ItemIndicator>
    </span>
    {props.children}
  </DropdownMenuPrimitive.CheckboxItem>
)

const DropdownMenuRadioItem = (props: ComponentProps<typeof DropdownMenuPrimitive.RadioItem> & { class?: string; children?: JSX.Element }) => (
  <DropdownMenuPrimitive.RadioItem
    class={cn(
      "relative flex cursor-default select-none items-center rounded-sm py-1.5 pl-8 pr-2 text-sm outline-none transition-colors focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
      props.class
    )}
    {...omit(props, "class", "children")}
  >
    <span class="absolute left-2 flex h-3.5 w-3.5 items-center justify-center">
      <DropdownMenuPrimitive.ItemIndicator>
        <Circle class="h-2 w-2 fill-current" />
      </DropdownMenuPrimitive.ItemIndicator>
    </span>
    {props.children}
  </DropdownMenuPrimitive.RadioItem>
)

/** A heading inside the menu. A plain element: Kobalte's GroupLabel only works inside a Group. */
const DropdownMenuLabel = (props: ComponentProps<"div"> & { inset?: boolean; class?: string }) => (
  <div
    class={cn("px-2 py-1.5 text-sm font-semibold", props.inset && "pl-8", props.class)}
    {...omit(props, "class", "inset")}
  />
)

const DropdownMenuSeparator = (props: ComponentProps<typeof DropdownMenuPrimitive.Separator> & { class?: string }) => (
  <DropdownMenuPrimitive.Separator class={cn("-mx-1 my-1 h-px bg-muted", props.class)} {...omit(props, "class")} />
)

const DropdownMenuShortcut = (props: ComponentProps<"span">) => (
  <span class={cn("ml-auto text-xs tracking-widest opacity-60", props.class)} {...omit(props, "class")} />
)

export {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
  DropdownMenuRadioItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuGroup,
  DropdownMenuPortal,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuRadioGroup,
}
