import { omit } from "solid-js";
import type { ComponentProps, JSX } from "@solidjs/web";
import * as RadioGroupPrimitive from "@kobalte/core/radio-group"
import { Circle } from "@@tools/icons"
import { cn } from "@cn/lib/utils"

type RadioGroupProps = Omit<ComponentProps<typeof RadioGroupPrimitive.Root>, "onChange"> & {
  class?: string
  /** Called with the selected value. */
  onValueChange?: (value: string) => void
}

const RadioGroup = (props: RadioGroupProps) => (
  <RadioGroupPrimitive.Root
    class={cn("grid gap-2", props.class)}
    onChange={(value) => props.onValueChange?.(value)}
    {...omit(props, "class", "onValueChange")}
  />
)

const RadioGroupItem = (props: ComponentProps<typeof RadioGroupPrimitive.Item> & { class?: string; id?: string; children?: JSX.Element }) => (
  <RadioGroupPrimitive.Item class="flex items-center gap-2" {...omit(props, "class", "children")}>
    <RadioGroupPrimitive.ItemInput class="peer" />
    <RadioGroupPrimitive.ItemControl
      class={cn(
        "aspect-square h-4 w-4 rounded-full border border-primary text-primary ring-offset-background peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50",
        props.class
      )}
    >
      <RadioGroupPrimitive.ItemIndicator class="flex h-full items-center justify-center">
        <Circle class="h-2.5 w-2.5 fill-current text-current" />
      </RadioGroupPrimitive.ItemIndicator>
    </RadioGroupPrimitive.ItemControl>
    {props.children}
  </RadioGroupPrimitive.Item>
)

export { RadioGroup, RadioGroupItem }
