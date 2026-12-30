import BaseInput, { useBaseInput } from "@base-input";
import {FormLabel, invalidClass} from "./input/index.ts";
import { Input as FormInput } from "@cn/components/ui/input";
import { cn } from "@cn/lib/utils";
import loopar from "loopar";
import {inputType, COLUMN_FORMATS} from '@global/element-definition'
import {
  FormControl,
  FormDescription
} from "@cn/components/ui/form";

// Formats that have their own element in the palette.
const DEDICATED_FORMATS = new Set(["date", "datetime", "time", "boolean", "password", "blob", "increments"]);

/** Custom attributes that belong on the <input> itself (autocomplete, inputmode…). */
const INPUT_ATTRIBUTES = new Set(["autocomplete", "inputmode", "enterkeyhint", "spellcheck"]);
const inputAttributes = (props?) => Object.fromEntries(
  Object.entries(props).filter(([key, value]) => typeof value === "string" && (INPUT_ATTRIBUTES.has(key) || key.startsWith("data-") || key.startsWith("aria-")))
);

export default function Input(props?) {
  const { renderInput, data } = useBaseInput(props);
  const type = props.type || inputType[(data?.format || "data").toLowerCase()] || "text";
  const _type = type == "number" ? {
    type: type,
    min: typeof data.min != "undefined" ? data.min : -Infinity,
    max: typeof data.max != "undefined" ? data.max : Infinity,
  } : { type };
  const parsedData = JSON.parse(JSON.stringify(data));

  const attributtes = ["readonly", "hidden", "disabled"];
  const _props = Object.entries(parsedData).reduce<Record<string, any>>((acc, [key, value]) => {
    if (attributtes.includes(key)) {
      // React spells the DOM attribute `readOnly`; the metadata key is `readonly`.
      loopar.utils.trueValue(value) && loopar.utils.binaryValue(value) && (acc[key === "readonly" ? "readOnly" : key] = true);
    }

    return acc;
  }, {});

  delete _props.key;

  return renderInput((field) => {
    // isInvalid is UI state for styling, not a DOM attribute.
    const { isInvalid, ...inputProps } = field;

    return (
      <>
        <FormLabel {...props} field={field} />
        <div className="relative w-full">
          <FormControl>
            <FormInput
              {...inputAttributes(props)}
              {..._props}
              {...(data.max_length ? { maxLength: parseInt(data.max_length, 10) || undefined } : {})}
              placeholder={data.placeholder || data.label}
              {...inputProps}
              {..._type}
              className={cn(isInvalid ? invalidClass.border : "", props.endAdornment && "pr-10")}
            />
          </FormControl>
          {props.endAdornment}
        </div>
        {(data.description) && <FormDescription>
          {data.description}
        </FormDescription>}
      </>
    )
  });
}
Input.metaFields = () => {
  return [
    ...BaseInput.metaFields(),
    [
      {
        group: "form",
        elements: {
          format: {
            element: SELECT,
            data: {
              // Types with a dedicated element (date, switch, password…) are not offered here.
              options: Object.entries(COLUMN_FORMATS).filter(([value]) => !DEDICATED_FORMATS.has(value)).map(([value, def]) => ({
                value,
                label: value.charAt(0).toUpperCase() + value.slice(1),
                description: def.description,
              })),
              selected: "data",
            },
          },
          min: {
            element: "input",
            data: {format: "int"}
          },
          max: {
            element: "input",
            data: {format: "int"}
          },
          min_length: { element: INPUT, data: { label: "Min length", format: "int" } },
          max_length: { element: INPUT, data: { label: "Max length", format: "int" } },
          pattern: {
            element: INPUT,
            data: {
              label: "Pattern",
              description: "Regular expression the whole value must match, e.g. [A-Z]{3}-\\d{4}.",
            },
          },
          pattern_message: { element: INPUT, data: { label: "Pattern message", description: "Error shown when the pattern does not match." } },
          not_validate_type: { element: SWITCH },
          virtual: {
            element: SWITCH,
            data: {
              label: "Virtual",
              description: "Never stored: computed every time the record is read, from the formula (own fields only) or by the model (static get<Field>(rows) in its class). Shown read-only; cannot be filtered or sorted.",
            },
          },
          formula: {
            element: TEXTAREA,
            data: {
              description: "Computed field (read-only), recalculated as you type and on save. E.g. abs(qty) * unit_cost · round(subtotal * 0.15, 2) · if(type = 'Return', -qty, qty) · sum(lines.total) / count(lines) for a child table · customer.email (a field of the record a connection points to).",
            },
          },
          no_rollup: {
            element: SWITCH,
            data: {
              label: "No roll-up in tree",
              description: "The value already includes the records below it (the model totals it): the Tree view shows it as it is instead of adding up the branch.",
            },
          },
          fetch_if_empty: {
            element: SWITCH,
            data: {
              label: "Fetch if empty",
              description: "The formula only fills the field while it is empty: the field stays editable and keeps what the user writes. Not for virtual fields.",
            },
          },
        }
      }
    ]
  ]
}