import { omit, Show } from "solid-js";
import type { ComponentProps, JSX, ValidComponent } from "@solidjs/web";
import { Dynamic } from "@solidjs/web"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@cn/lib/utils"

const buttonVariants = cva(
  "inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/90",
        destructive:
          "bg-destructive text-destructive-foreground hover:bg-destructive/90",
        outline:
          "border border-foreground/45 bg-background hover:bg-accent hover:text-accent-foreground",
        // Form-field triggers (select, date, time…): look like an <Input>,
        // not like an action button.
        field:
          "border border-input bg-background font-normal hover:bg-accent/40",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-secondary/80",
        ghost: "hover:bg-accent hover:text-accent-foreground",
        link: "text-primary underline-offset-4 hover:underline",
        primary: "bg-primary text-primary-foreground hover:bg-primary/80",
        primeblue: "bg-primeblue text-primeblue-foreground hover:bg-primeblue/80",
        success: "bg-success text-success-foreground hover:bg-success/80",
        warning: "bg-warning text-warning-foreground hover:bg-warning/80",
        danger: "bg-danger text-danger-foreground hover:bg-danger/80",
        info: "bg-info text-info-foreground hover:bg-info/80",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-9 rounded-md px-3",
        lg: "h-11 rounded-md px-8",
        icon: "h-10 w-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

export type ButtonProps = ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    /** Render as another tag or component (`as="a"`, `as={Link}`), keeping the button's look. */
    as?: ValidComponent
    children?: JSX.Element
  }

const Button = (props: ButtonProps) => {
  const rest = omit(props, "class", "variant", "size", "as")
  const className = () => cn(buttonVariants({ variant: props.variant, size: props.size, className: props.class }))
  return (
    <Show when={props.as} fallback={<button class={className()} {...rest} />}>
      <Dynamic component={props.as} class={className()} {...rest} />
    </Show>
  )
}

export { Button, buttonVariants }
