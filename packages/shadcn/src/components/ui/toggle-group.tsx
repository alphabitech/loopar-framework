import { createContext, omit, useContext } from "solid-js";
import type { ComponentProps, JSX } from "@solidjs/web";
import * as ToggleGroupPrimitive from "@kobalte/core/toggle-group"
import type { VariantProps } from "class-variance-authority"
import { cn } from "@cn/lib/utils"
import { toggleVariants } from "@cn/components/ui/toggle"

const ToggleGroupContext = createContext<VariantProps<typeof toggleVariants>>({
  size: "default",
  variant: "default",
})

type ToggleGroupProps = Omit<ComponentProps<typeof ToggleGroupPrimitive.Root>, "onChange"> &
  VariantProps<typeof toggleVariants> & {
    class?: string
    children?: JSX.Element
    /** Called with the selected value (an array when `multiple`). */
    onValueChange?: (value: any) => void
  }

const ToggleGroup = (props: ToggleGroupProps) => (
  <ToggleGroupPrimitive.Root
    class={cn("flex items-center justify-center gap-1", props.class)}
    onChange={(value) => props.onValueChange?.(value)}
    {...omit(props, "class", "variant", "size", "children", "onValueChange")}
  >
    <ToggleGroupContext value={{ get variant() { return props.variant }, get size() { return props.size } }}>
      {props.children}
    </ToggleGroupContext>
  </ToggleGroupPrimitive.Root>
)

const ToggleGroupItem = (props: ComponentProps<typeof ToggleGroupPrimitive.Item> & VariantProps<typeof toggleVariants> & { class?: string }) => {
  const context = useContext(ToggleGroupContext)
  return (
    <ToggleGroupPrimitive.Item
      class={cn(
        toggleVariants({ variant: context.variant || props.variant, size: context.size || props.size }),
        props.class
      )}
      {...omit(props, "class", "variant", "size")}
    />
  )
}

export { ToggleGroup, ToggleGroupItem }
