import { createSignal, untrack, useContext } from "solid-js";
import type { JSX } from "@solidjs/web";
import { useDesigner } from "@context/designer-context";
import { BaseFormContext } from "@form-context";
import { eventValue } from "@@tools/form/create-form";
import { FormField as BaseFormField, type FieldRenderApi, type FieldRenderState } from "@cn/components/ui/form";

type Props = {
  name: string;
  /** Not bound to a form: the field keeps its own value (seeded with `value`). */
  dontHaveForm?: boolean;
  value?: any;
  onChange?: (event: any) => void;
  render: (api: { field: FieldRenderApi; fieldState?: FieldRenderState }) => JSX.Element;
};

/**
 * A field of the enclosing form — or, in the designer, outside any form or
 * with `dontHaveForm`, a field that keeps its own value.
 */
export const FormField = (props: Props) => {
  const designer = useDesigner();
  const form = useContext(BaseFormContext);

  // Where the value lives is settled once per mount (designer, form or none).
  if (untrack(() => designer?.designerMode || props.dontHaveForm) || !form) {
    const [value, setValue] = createSignal<any>(untrack(() => props.value ?? ""));
    const field: FieldRenderApi = {
      get name() { return props.name; },
      get value() { return value(); },
      onChange: (event) => {
        setValue(() => eventValue(event));
        props.onChange?.(event);
      },
      onBlur: () => {},
    };
    return <>{props.render({ field })}</>;
  }

  return <BaseFormField name={props.name} control={form} render={props.render} />;
};
