import { omit } from "solid-js";
import type { ComponentProps } from "@solidjs/web";
import * as CheckboxPrimitive from "@kobalte/core/checkbox"
import { Check } from "@@tools/icons"
import { cn } from "@cn/lib/utils"

type CheckboxProps = Omit<ComponentProps<typeof CheckboxPrimitive.Root>, "onChange"> & {
  class?: string
  /** Called with the new checked state. */
  onCheckedChange?: (checked: boolean) => void
}

const Checkbox = (props: CheckboxProps) => (
  <CheckboxPrimitive.Root
    class={cn("flex items-center", props.class)}
    onChange={(checked) => props.onCheckedChange?.(checked)}
    {...omit(props, "class", "onCheckedChange")}
  >
    <CheckboxPrimitive.Input class="peer" />
    <CheckboxPrimitive.Control class="peer h-4 w-4 shrink-0 rounded-sm border border-primary ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50 data-[checked]:bg-primary data-[checked]:text-primary-foreground">
      <CheckboxPrimitive.Indicator class="flex items-center justify-center text-current">
        <Check class="h-4 w-4" />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Control>
  </CheckboxPrimitive.Root>
)

export { Checkbox }
