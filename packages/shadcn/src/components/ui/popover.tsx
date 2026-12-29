"use client"

import * as React from "react"
import * as PopoverPrimitive from "@radix-ui/react-popover"
import { useDismissableLayerSurface } from "@radix-ui/react-dismissable-layer"
import { cn } from "@cn/lib/utils"

const Popover = PopoverPrimitive.Root
const PopoverTrigger = PopoverPrimitive.Trigger

/**
 * Any press outside an open popover closes it. Radix waits for the click and
 * keeps the popover open when that click's propagation is stopped (a select's
 * trigger, a table row…), so several stayed open at once. A press on a
 * "dismissable surface" always closes, so each open popover registers one that
 * covers the whole page. It is an object of its own, not `document.body`:
 * Radix keeps them in a Set, and two popovers sharing one element would lose
 * it when the first of them closes.
 */
const DismissOnAnyPress = () => {
  const setSurface = useDismissableLayerSurface() as (surface: Pick<Node, "contains">) => void
  React.useEffect(() => {
    setSurface({ contains: () => true })
  }, [setSurface])
  return null
}

const PopoverContent = ({ className, align = "center", sideOffset = 4, children, ...props }: React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Content>) => (
  <PopoverPrimitive.Portal>
    <PopoverPrimitive.Content
      align={align}
      sideOffset={sideOffset}
      className={cn(
        "z-50 w-72 rounded-md border bg-popover p-4 text-popover-foreground shadow-md outline-none data-[state=open]:animate-in data-[state=closed]:pointer-events-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2",
        className
      )}
      {...props}
    >
      <DismissOnAnyPress />
      {children}
    </PopoverPrimitive.Content>
  </PopoverPrimitive.Portal>
)
PopoverContent.displayName = PopoverPrimitive.Content.displayName

export { Popover, PopoverTrigger, PopoverContent }
