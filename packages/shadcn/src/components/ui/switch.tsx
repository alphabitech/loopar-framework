import { omit } from "solid-js";
import type { ComponentProps } from "@solidjs/web";
import * as SwitchPrimitive from "@kobalte/core/switch"
import { cn } from "@cn/lib/utils"

type SwitchProps = Omit<ComponentProps<typeof SwitchPrimitive.Root>, "onChange"> & {
  class?: string
  /** Called with the new checked state. */
  onCheckedChange?: (checked: boolean) => void
}

const Switch = (props: SwitchProps) => (
  <SwitchPrimitive.Root
    class={cn("inline-flex items-center", props.class)}
    onChange={(checked) => props.onCheckedChange?.(checked)}
    {...omit(props, "class", "onCheckedChange")}
  >
    <SwitchPrimitive.Input class="peer" />
    <SwitchPrimitive.Control class="inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent bg-input transition-colors peer-focus-visible:outline-none peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50 data-[checked]:bg-primary">
      <SwitchPrimitive.Thumb class="pointer-events-none block h-5 w-5 rounded-full bg-background shadow-lg ring-0 transition-transform translate-x-0 data-[checked]:translate-x-5" />
    </SwitchPrimitive.Control>
  </SwitchPrimitive.Root>
)

export { Switch }
