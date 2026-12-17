import { children as resolveChildren, createContext, createEffect, createUniqueId, omit, Show, useContext } from "solid-js"
import type { JSX, ComponentProps } from "@solidjs/web"
import { cn } from "@cn/lib/utils"
import { Label } from "@cn/components/ui/label"
// @ts-ignore — shared JS module (core/global/i18n.ts)
import { __ } from "@global/i18n"
import { eventValue, type FieldError, type LooparForm } from "@@tools/form/create-form"

/** String children render in the page language; anything else as is. */
const t = (children: unknown) => (typeof children === "string" ? __(children) : children) as JSX.Element

/** The form engine the fields below bind to (FormProvider sets it). */
const FormEngineContext = createContext<LooparForm | null>(null)

/** Gives the fields below a form engine. */
const Form = (props: { form: LooparForm; children?: JSX.Element }) => (
  <FormEngineContext value={props.form}>{props.children}</FormEngineContext>
)

const useFormEngine = () => useContext(FormEngineContext)

type FormFieldContextValue = { name: string; form: LooparForm | null }
const FormFieldContext = createContext<FormFieldContextValue | null>(null)

/** What a field's render gets: its value (live: a getter) and its handlers. */
export type FieldRenderApi = {
  readonly name: string
  readonly value: any
  onChange: (event: any) => void
  onBlur: () => void
}

export type FieldRenderState = {
  readonly error?: FieldError
  readonly invalid: boolean
  readonly isDirty: boolean
}

export type FormFieldProps = {
  name: string
  /** The form engine (default: the one of the enclosing <Form>). */
  control?: LooparForm
  render: (api: { field: FieldRenderApi; fieldState: FieldRenderState }) => JSX.Element
}

/** Binds a field of the form to what `render` draws. `render` runs once: read `field.value` where it is used. */
const FormField = (props: FormFieldProps) => {
  const engine = useFormEngine()
  const form = () => props.control ?? engine
  const field: FieldRenderApi = {
    get name() { return props.name },
    get value() { return form()?.watch(props.name)() },
    onChange: (event) => form()?.setValue(props.name, eventValue(event), { shouldDirty: true }),
    onBlur: () => {},
  }
  const fieldState: FieldRenderState = {
    get error() { return form()?.errors[props.name] },
    get invalid() { return !!form()?.errors[props.name] },
    get isDirty() { return !!form()?.getFieldState(props.name).isDirty },
  }
  return (
    <FormFieldContext value={{ get name() { return props.name }, get form() { return form() } }}>
      {props.render({ field, fieldState })}
    </FormFieldContext>
  )
}

type FormItemContextValue = {
  id: string
  /** Shows the required mark on the item's label. */
  readonly required?: boolean
}

const FormItemContext = createContext<FormItemContextValue | null>(null)

/** Ids and the error of the field around the caller (getters: live). */
const useFormField = () => {
  const fieldContext = useContext(FormFieldContext)
  const itemContext = useContext(FormItemContext)
  const id = itemContext?.id ?? ""
  return {
    id,
    get name() { return fieldContext?.name },
    formItemId: `${id}-form-item`,
    formDescriptionId: `${id}-form-item-description`,
    formMessageId: `${id}-form-item-message`,
    get error(): FieldError | undefined {
      const name = fieldContext?.name
      return name ? fieldContext?.form?.errors[name] : undefined
    },
  }
}

const FormItem = (props: ComponentProps<"div"> & { required?: boolean }) => {
  const id = createUniqueId()
  return (
    <FormItemContext value={{ id, get required() { return props.required } }}>
      <div class={cn("space-y-2", props.class)} {...omit(props, "class", "required")} />
    </FormItemContext>
  )
}

/**
 * Optional adornment rendered at the end of a field's label row, by field
 * name (e.g. a "translate" button on translatable fields). Provided by the
 * app around a form; null by default.
 */
type FormLabelAddon = (name: string) => JSX.Element
const FormLabelAddonContext = createContext<FormLabelAddon | null>(null)

const FormLabel = (props: ComponentProps<"label">) => {
  const field = useFormField()
  const item = useContext(FormItemContext)
  const addonFor = useContext(FormLabelAddonContext)
  const addon = () => (field.name && addonFor ? addonFor(field.name) : null)

  const label = () => (
    <Label class={cn(field.error && "text-destructive", props.class)} for={field.formItemId} {...omit(props, "class", "children")}>
      {t(props.children)}
      <Show when={item?.required}>
        <span class="text-destructive" aria-hidden="true"> *</span>
      </Show>
    </Label>
  )

  return (
    <Show when={addon()} fallback={label()}>
      <div class="flex items-center justify-between gap-2">
        {label()}
        {addon()}
      </div>
    </Show>
  )
}

/** Puts the field's id and aria attributes on its only child element. */
const FormControl = (props: { children?: JSX.Element }) => {
  const field = useFormField()
  const resolved = resolveChildren(() => props.children)
  createEffect(
    () => ({ el: (typeof Element === "undefined" ? undefined : resolved.toArray().find((n) => n instanceof Element)) as Element | undefined, error: !!field.error }),
    ({ el, error }) => {
      if (!el) return
      if (!el.id) el.id = field.formItemId
      el.setAttribute("aria-describedby", error ? `${field.formDescriptionId} ${field.formMessageId}` : field.formDescriptionId)
      el.setAttribute("aria-invalid", String(error))
    },
  )
  return <>{resolved()}</>
}

const FormDescription = (props: ComponentProps<"p">) => {
  const field = useFormField()
  return (
    <p id={field.formDescriptionId} class={cn("text-sm text-muted-foreground", props.class)} {...omit(props, "class", "children")}>
      {t(props.children)}
    </p>
  )
}

const FormMessage = (props: ComponentProps<"p">) => {
  const field = useFormField()
  const body = () => t(field.error ? String(field.error?.message ?? "") : props.children)
  return (
    <Show when={body()}>
      <p id={field.formMessageId} class={cn("text-sm font-medium text-destructive", props.class)} {...omit(props, "class", "children")}>
        {body()}
      </p>
    </Show>
  )
}

export {
  useFormField,
  useFormEngine,
  FormLabelAddonContext,
  Form,
  FormItem,
  FormLabel,
  FormControl,
  FormDescription,
  FormMessage,
  FormField,
}
