import { omit } from "solid-js";
import type { ComponentProps } from "@solidjs/web";
import * as TabsPrimitive from "@kobalte/core/tabs"
import { cn } from "@cn/lib/utils"

/** Tabs on Kobalte: `value` / `onChange(value)` on the root. */
const Tabs = TabsPrimitive.Root

const TabsList = (props: ComponentProps<typeof TabsPrimitive.List> & { class?: string }) => (
  <TabsPrimitive.List
    class={cn("inline-flex items-center justify-center rounded-md bg-muted text-muted-foreground", props.class)}
    {...omit(props, "class")}
  />
)

const TabsTrigger = (props: ComponentProps<typeof TabsPrimitive.Trigger> & { class?: string }) => (
  <TabsPrimitive.Trigger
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
    {...omit(props, "class")}
  />
)

const TabsContent = (props: ComponentProps<typeof TabsPrimitive.Content> & { class?: string }) => (
  <TabsPrimitive.Content
    class={cn("mt-2 ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2", props.class)}
    {...omit(props, "class")}
  />
)

export { Tabs, TabsList, TabsTrigger, TabsContent }
