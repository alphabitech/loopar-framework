import { createContext, createSignal, omit, Show, useContext } from "solid-js"
import type { ComponentProps, JSX } from "@solidjs/web"
import { Search } from "@@tools/icons"
import { cn } from "@cn/lib/utils"

/**
 * A command list (the cmdk shape): an input that drives a list of items with
 * the keyboard — ↑/↓ move the highlight, Enter picks. Filtering is the
 * caller's (it renders the items that match). Items are found in DOM order,
 * so groups and conditional items need no registration.
 */
type CommandApi = { root: () => HTMLElement | undefined; onKeyDown: (e: KeyboardEvent) => void }
const CommandContext = createContext<CommandApi | null>(null)

const ITEM = "[data-command-item]:not([data-disabled])"

const Command = (props: ComponentProps<"div">) => {
  let root: HTMLDivElement | undefined
  const items = () => [...(root?.querySelectorAll<HTMLElement>(ITEM) || [])]
  const current = () => items().findIndex((el) => el.hasAttribute("data-selected"))
  const select = (index: number) => {
    const list = items()
    list.forEach((el, i) => (i === index ? el.setAttribute("data-selected", "") : el.removeAttribute("data-selected")))
    list[index]?.scrollIntoView({ block: "nearest" })
  }
  const onKeyDown = (e: KeyboardEvent) => {
    const list = items()
    if (!list.length) return
    const at = current()
    if (e.key === "ArrowDown") {
      e.preventDefault()
      select(at < 0 ? 0 : Math.min(at + 1, list.length - 1))
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      select(Math.max(at - 1, 0))
    } else if (e.key === "Enter") {
      e.preventDefault()
      ;(list[at < 0 ? 0 : at] as HTMLElement).click()
    }
  }
  return (
    <CommandContext value={{ root: () => root, onKeyDown }}>
      <div
        ref={root}
        class={cn("flex h-full w-full flex-col overflow-hidden rounded-md bg-popover text-popover-foreground", props.class)}
        {...omit(props, "class")}
      />
    </CommandContext>
  )
}

const CommandInput = (props: Omit<ComponentProps<"input">, "onInput"> & { onValueChange?: (value: string) => void }) => {
  const command = useContext(CommandContext)
  return (
    <div class="flex items-center border-b px-3" data-command-input-wrapper>
      <Search class="mr-2 h-4 w-4 shrink-0 opacity-50" />
      <input
        class={cn("flex h-11 w-full rounded-md bg-transparent py-3 text-sm outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50", props.class)}
        onInput={(e) => props.onValueChange?.(e.currentTarget.value)}
        onKeyDown={(e) => command?.onKeyDown(e)}
        {...omit(props, "class", "onValueChange")}
      />
    </div>
  )
}

const CommandList = (props: ComponentProps<"div">) => (
  <div class={cn("max-h-[300px] overflow-y-auto overflow-x-hidden", props.class)} role="listbox" {...omit(props, "class")} />
)

const CommandEmpty = (props: ComponentProps<"div">) => (
  <div class={cn("py-6 text-center text-sm", props.class)} {...omit(props, "class")} />
)

const CommandGroup = (props: ComponentProps<"div"> & { heading?: JSX.Element }) => (
  <div class={cn("overflow-hidden p-1 text-foreground", props.class)} role="group" {...omit(props, "class", "heading", "children")}>
    <Show when={props.heading}>
      <div class="px-2 py-1.5 text-xs font-medium text-muted-foreground">{props.heading}</div>
    </Show>
    {props.children}
  </div>
)

const CommandSeparator = (props: ComponentProps<"div">) => (
  <div class={cn("-mx-1 h-px bg-border", props.class)} {...omit(props, "class")} />
)

const CommandItem = (props: Omit<ComponentProps<"div">, "onSelect"> & { value?: string; disabled?: boolean; onSelect?: (value?: string) => void }) => {
  const [hover, setHover] = createSignal(false)
  return (
    <div
      role="option"
      data-command-item
      data-value={props.value}
      data-disabled={props.disabled ? "" : undefined}
      data-hover={hover() ? "" : undefined}
      class={cn(
        "relative flex cursor-pointer select-none items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-none hover:bg-accent hover:text-accent-foreground data-[selected]:bg-accent data-[selected]:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
        props.class
      )}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onClick={() => props.onSelect?.(props.value)}
      {...omit(props, "class", "value", "disabled", "onSelect")}
    />
  )
}

const CommandShortcut = (props: ComponentProps<"span">) => (
  <span class={cn("ml-auto text-xs tracking-widest text-muted-foreground", props.class)} {...omit(props, "class")} />
)

export {
  Command,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandShortcut,
  CommandSeparator,
}
