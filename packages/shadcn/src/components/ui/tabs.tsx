import { createContext, createSignal, createUniqueId, omit, Show, useContext } from "solid-js";
import type { JSX } from "@solidjs/web";
import { cn } from "@cn/lib/utils"

/**
 * Tabs (WAI-ARIA tabs pattern): `value` / `defaultValue` / `onChange(value)`
 * on the root, arrows / Home / End move between tabs, the selected tab's
 * content is the only one mounted.
 *
 * Own implementation instead of Kobalte's: Kobalte registers trigger and
 * content ids through effects, which made every tab render twice per change.
 * Here the ids are derived from the value, so a change renders once.
 */
type Orientation = "horizontal" | "vertical";

type TabsState = {
  value: () => string | undefined;
  select: (value: string) => void;
  orientation: () => Orientation;
  id: (part: "trigger" | "content", value: string) => string;
};

const TabsContext = createContext<TabsState>();

const useTabs = () => {
  const ctx = useContext(TabsContext);
  if (!ctx) throw new Error("Tabs parts must be used inside <Tabs>");
  return ctx;
};

type DivProps = JSX.HTMLAttributes<HTMLDivElement> & { class?: string };

type TabsProps = Omit<DivProps, "onChange"> & {
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  orientation?: Orientation;
};

const Tabs = (props: TabsProps) => {
  const baseId = createUniqueId();
  // Follows `value` when controlled; holds the selection when not.
  const [value, setValue] = createSignal<string | undefined>(() => props.value ?? props.defaultValue);
  const orientation = () => props.orientation ?? "horizontal";

  const state: TabsState = {
    value,
    select: (next) => {
      if (next === value()) return;
      setValue(next);
      props.onChange?.(next);
    },
    orientation,
    id: (part, v) => `tabs-${baseId}-${part}-${String(v).replace(/[^\w-]/g, "_")}`,
  };

  return (
    <TabsContext value={state}>
      <div
        data-orientation={orientation()}
        {...omit(props, "value", "defaultValue", "onChange", "orientation")}
      />
    </TabsContext>
  );
};

const NEXT: Record<Orientation, string> = { horizontal: "ArrowRight", vertical: "ArrowDown" };
const PREV: Record<Orientation, string> = { horizontal: "ArrowLeft", vertical: "ArrowUp" };

const TabsList = (props: DivProps) => {
  const tabs = useTabs();

  const onKeyDown = (e: KeyboardEvent) => {
    const list = e.currentTarget as HTMLElement;
    const all = Array.from(list.querySelectorAll<HTMLElement>('[role="tab"]:not([data-disabled])'))
      .filter((t) => t.closest('[role="tablist"]') === list);
    const at = all.indexOf(document.activeElement as HTMLElement);
    if (at < 0 || !all.length) return;

    let to = -1;
    if (e.key === NEXT[tabs.orientation()]) to = (at + 1) % all.length;
    else if (e.key === PREV[tabs.orientation()]) to = (at - 1 + all.length) % all.length;
    else if (e.key === "Home") to = 0;
    else if (e.key === "End") to = all.length - 1;
    if (to < 0) return;

    e.preventDefault();
    all[to].focus();
    const key = all[to].dataset.key;
    if (key != null) tabs.select(key);
  };

  return (
    <div
      role="tablist"
      aria-orientation={tabs.orientation()}
      data-orientation={tabs.orientation()}
      class={cn("inline-flex items-center justify-center rounded-md bg-muted text-muted-foreground", props.class)}
      onKeyDown={(e) => {
        onKeyDown(e);
        if (typeof props.onKeyDown === "function") (props.onKeyDown as any)(e);
      }}
      {...omit(props, "class", "onKeyDown")}
    />
  );
};

type TriggerProps = JSX.ButtonHTMLAttributes<HTMLButtonElement> & { value: string; class?: string };

const TabsTrigger = (props: TriggerProps) => {
  const tabs = useTabs();
  const selected = () => tabs.value() === props.value;

  return (
    <button
      type="button"
      role="tab"
      id={tabs.id("trigger", props.value)}
      aria-controls={tabs.id("content", props.value)}
      aria-selected={selected() ? "true" : "false"}
      tabindex={selected() ? 0 : -1}
      data-key={props.value}
      data-orientation={tabs.orientation()}
      data-selected={selected() ? "" : undefined}
      data-disabled={props.disabled ? "" : undefined}
      class={cn(
        "inline-flex items-center justify-center whitespace-nowrap px-4  min-h-[44px]",
        "ring-offset-background transition-all",
        // Inset ring: the tab list scrolls horizontally (overflow hidden), which
        // clipped an outer ring into an odd open-top frame around the focused tab.
        "rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
        "data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
        "data-[selected]:border-b-2 data-[selected]:border-b-primary data-[selected]:text-primary data-[selected]:shadow-sm",
        props.class
      )}
      onClick={(e) => {
        if (typeof props.onClick === "function") (props.onClick as any)(e);
        if (!e.defaultPrevented && !props.disabled) tabs.select(props.value);
      }}
      {...omit(props, "value", "class", "onClick", "type")}
    />
  );
};

type ContentProps = DivProps & { value: string };

const TabsContent = (props: ContentProps) => {
  const tabs = useTabs();
  return (
    <Show when={tabs.value() === props.value}>
      <div
        role="tabpanel"
        id={tabs.id("content", props.value)}
        aria-labelledby={tabs.id("trigger", props.value)}
        tabindex={0}
        data-orientation={tabs.orientation()}
        data-selected=""
        class={cn("mt-2 ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2", props.class)}
        {...omit(props, "value", "class")}
      />
    </Show>
  );
};

export { Tabs, TabsList, TabsTrigger, TabsContent }
