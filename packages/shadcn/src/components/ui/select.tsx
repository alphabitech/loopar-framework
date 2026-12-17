import { createContext, createSignal, onSettled, omit, Show, useContext, type Accessor } from "solid-js"
import type { ComponentProps, JSX } from "@solidjs/web"
import { Check, ChevronDown } from "@@tools/icons"
import { cn } from "@cn/lib/utils"

/**
 * A single choice from a short fixed list, with the shadcn shape:
 *
 *   <Select value={v} onValueChange={setV}>
 *     <SelectTrigger><SelectValue placeholder="…" /></SelectTrigger>
 *     <SelectContent><SelectItem value="a">A</SelectItem></SelectContent>
 *   </Select>
 *
 * The list drops below the trigger (no portal: it stays inside dialogs). Its
 * items are always mounted (hidden while closed), so the trigger shows the
 * chosen item's label before the list was ever opened. Keyboard: ↑/↓ move,
 * Enter/Space pick, Esc closes.
 */
type SelectApi = {
  value: Accessor<string | undefined>
  pick: (value: string) => void
  open: Accessor<boolean>
  setOpen: (open: boolean) => void
  labels: Accessor<Record<string, string>>
  setLabel: (value: string, label: string) => void
  disabled: Accessor<boolean>
  root: { current?: HTMLElement }
}
const SelectContext = createContext<SelectApi | null>(null)
const useSelect = () => useContext(SelectContext)!

type SelectProps = {
  value?: string
  defaultValue?: string
  onValueChange?: (value: string) => void
  disabled?: boolean
  children?: JSX.Element
}

const Select = (props: SelectProps) => {
  const [own, setOwn] = createSignal<string | undefined>(props.defaultValue)
  const [open, setOpen] = createSignal(false)
  const [labels, setLabels] = createSignal<Record<string, string>>({})
  const root: { current?: HTMLElement } = {}
  const value = () => (props.value !== undefined ? props.value : own())

  onSettled(() => {
    const onDown = (e: PointerEvent) => {
      if (open() && root.current && !root.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener("pointerdown", onDown)
    return () => document.removeEventListener("pointerdown", onDown)
  })

  const api: SelectApi = {
    value,
    pick: (v) => {
      setOwn(v)
      setOpen(false)
      props.onValueChange?.(v)
    },
    open,
    setOpen,
    labels,
    setLabel: (v, label) => setLabels((l) => (l[v] === label ? l : { ...l, [v]: label })),
    disabled: () => !!props.disabled,
    root,
  }

  return (
    <SelectContext value={api}>
      <div class="relative" ref={(el) => (root.current = el)}>{props.children}</div>
    </SelectContext>
  )
}

const items = (root?: HTMLElement) => [...(root?.querySelectorAll<HTMLElement>("[data-select-item]") || [])]

const SelectTrigger = (props: ComponentProps<"button">) => {
  const select = useSelect()
  const onKeyDown = (e: KeyboardEvent) => {
    if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key) && !select.open()) {
      e.preventDefault()
      select.setOpen(true)
      queueMicrotask(() => (items(select.root.current).find((el) => el.dataset.value === select.value()) || items(select.root.current)[0])?.focus())
    }
  }
  return (
    <button
      type="button"
      role="combobox"
      aria-expanded={select.open() ? "true" : "false"}
      disabled={select.disabled()}
      class={cn(
        "flex h-10 w-full items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 [&>span]:line-clamp-1",
        props.class
      )}
      onClick={() => select.setOpen(!select.open())}
      onKeyDown={onKeyDown}
      {...omit(props, "class", "children")}
    >
      {props.children}
      <ChevronDown class="h-4 w-4 opacity-50" />
    </button>
  )
}

const SelectValue = (props: { placeholder?: JSX.Element }) => {
  const select = useSelect()
  const label = () => {
    const v = select.value()
    return v === undefined || v === "" ? undefined : select.labels()[v] ?? v
  }
  return (
    <span class={cn("truncate", label() === undefined && "text-muted-foreground")}>
      {label() ?? props.placeholder}
    </span>
  )
}

const SelectContent = (props: ComponentProps<"div">) => {
  const select = useSelect()
  const move = (e: KeyboardEvent) => {
    const list = items(select.root.current)
    const at = list.indexOf(document.activeElement as HTMLElement)
    if (e.key === "ArrowDown") { e.preventDefault(); list[Math.min(at + 1, list.length - 1)]?.focus() }
    else if (e.key === "ArrowUp") { e.preventDefault(); list[Math.max(at - 1, 0)]?.focus() }
    else if (e.key === "Escape") { e.preventDefault(); select.setOpen(false) }
  }
  return (
    <div
      role="listbox"
      hidden={!select.open()}
      onKeyDown={move}
      class={cn(
        "absolute left-0 top-full z-50 mt-1 max-h-72 min-w-full overflow-y-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-md",
        props.class
      )}
      {...omit(props, "class")}
    />
  )
}

const SelectItem = (props: ComponentProps<"div"> & { value: string; disabled?: boolean }) => {
  const select = useSelect()
  let el: HTMLDivElement | undefined
  onSettled(() => {
    if (el) select.setLabel(props.value, el.textContent?.trim() || props.value)
  })
  const choose = () => !props.disabled && select.pick(props.value)
  return (
    <div
      ref={el}
      role="option"
      tabindex={-1}
      data-select-item
      data-value={props.value}
      aria-selected={select.value() === props.value ? "true" : "false"}
      data-disabled={props.disabled ? "" : undefined}
      class={cn(
        "relative flex w-full cursor-default select-none items-center rounded-sm py-1.5 pl-8 pr-2 text-sm outline-none hover:bg-accent focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
        props.class
      )}
      onClick={choose}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); choose() } }}
      {...omit(props, "class", "value", "disabled", "children")}
    >
      <span class="absolute left-2 flex h-3.5 w-3.5 items-center justify-center">
        <Show when={select.value() === props.value}><Check class="h-4 w-4" /></Show>
      </span>
      <span>{props.children}</span>
    </div>
  )
}

const SelectGroup = (props: ComponentProps<"div">) => <div role="group" {...props} />

const SelectLabel = (props: ComponentProps<"div">) => (
  <div class={cn("py-1.5 pl-8 pr-2 text-sm font-semibold", props.class)} {...omit(props, "class")} />
)

const SelectSeparator = (props: ComponentProps<"div">) => (
  <div class={cn("-mx-1 my-1 h-px bg-muted", props.class)} {...omit(props, "class")} />
)


export {
  Select,
  SelectGroup,
  SelectValue,
  SelectTrigger,
  SelectContent,
  SelectLabel,
  SelectItem,
  SelectSeparator,
}
