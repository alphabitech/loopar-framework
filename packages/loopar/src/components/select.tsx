import BaseInput, { useBaseInput } from "@base-input";
import { FormLabel } from "./input/index.ts";
import { createEffect, createMemo, createSignal, Show, untrack, type Accessor } from "solid-js";
import loopar from "loopar";
import { Select } from "./select/base-select.tsx";
import { FormDescription } from "@cn/components/ui/form";
import { useFormValues } from "@form-context";
import { useDocument } from "@loopar/document";
import { multipleValues } from "@global/element-definition";
import { parseStaticOptions, optionsForParent } from "./select/options.ts";
import { ChoiceList } from "./select/choice-list.tsx";
import { SelectedChips, multipleMetaFields } from "./select/selected-chips.tsx";
import { formFieldPicker } from "./base/entity-pickers.ts";

/**
 * Choice from a fixed list (`options`: value / value:Label per line, `# Group`
 * headings). Records of another entity are a `connection`.
 * With `parent`, only the group whose value matches the parent field shows.
 *
 * Options from a record: with `options_from` (a connection field of this
 * form), the choices are the values of `options_column` in the rows of the
 * child table `options_table` of the record chosen there — a station's stage
 * among the stages of its process. They follow that field; the values are
 * read on the server (`{Entity}/fieldOptions`, core/document/field-options.ts).
 */
/**
 * Options of a select whose choices come from the record chosen in another
 * field: `[{ value, label }]` (with `.parent`, the value they belong to).
 */
function useRecordOptions(enabled: boolean, field: string, parentValue: Accessor<any>) {
  const document = useDocument();
  const entity = () => document?.Document?.Entity?.name;
  const [options, setOptions] = createSignal<any[] & { parent?: any }>(Object.assign([], { parent: undefined }));
  createEffect(
    () => ({ parent: parentValue(), entity: entity() }),
    ({ parent, entity }) => {
      if (!enabled) return;
      if (!parent || !entity) {
        setOptions(Object.assign([], { parent }));
        return;
      }
      let live = true;
      loopar.call(entity, "fieldOptions", { query: { field, value: parent }, freeze: false })
        .then((r) => { if (live) setOptions(Object.assign([...(r?.options || [])], { parent })); })
        .catch(() => { if (live) setOptions(Object.assign([], { parent })); });
      return () => { live = false; };
    },
  );
  return options;
}

export default function MetaSelect(props?) {
  const { renderInput, data } = useBaseInput(props);
  const formValues = useFormValues();
  const multiple = loopar.utils.trueValue(data.multiple);
  const max = parseInt(data.max_items, 10) || 0;
  const fromRecord = !!data.options_from;
  const parentField = fromRecord ? data.options_from : data.parent;
  const parentValue = () => (parentField ? formValues?.[parentField] : undefined);
  const recordOptions = useRecordOptions(fromRecord, data.name, parentValue);

  const allOptions = createMemo(() => (fromRecord ? recordOptions() : parseStaticOptions(data.options)));
  const options = createMemo(() => (fromRecord ? allOptions() : optionsForParent(allOptions(), parentValue(), !!data.parent)));

  const [query, setQuery] = createSignal("");
  const rows = createMemo(() => {
    const q = query().toLowerCase();
    return q ? options().filter((o) => `${o.value} ${o.label}`.toLowerCase().includes(q)) : options();
  });
  const search = (target?) => {
    setQuery(String(target?.target?.value || ""));
    return Promise.resolve();
  };

  const labelOf = (value?) => allOptions().find((o) => String(o.value) === String(value))?.label ?? value;

  // A parent change leaves out values that don't belong to its group (once
  // the options of the new record are in, when they come from one).
  let bound: { value: any; onChange: (v: any) => void } | null = null;
  let prevParent = untrackValue(parentValue);
  createEffect(
    () => ({ parent: parentValue(), options: options(), loadedFor: recordOptions().parent }),
    ({ parent, options, loadedFor }) => {
      if (!parentField || prevParent === parent) return;
      if (fromRecord && loadedFor !== parent) return;
      prevParent = parent;
      if (!bound) return;
      const allowed = new Set(options.map((o) => String(o.value)));
      if (multiple) {
        const values = multipleValues(bound.value);
        const kept = values.filter((v) => allowed.has(v));
        if (kept.length !== values.length) bound.onChange(JSON.stringify(kept));
      } else if (bound.value && !allowed.has(String(bound.value))) {
        bound.onChange(null);
      }
    },
  );

  return renderInput((field) => {
    bound = field;
    const values = () => (multiple ? multipleValues(field.value) : []);
    const setValues = (next?) => field.onChange(JSON.stringify(next));

    return (
      <>
        <FormLabel {...props} field={field} />
        <Show
          when={!(multiple && data.display === "checkboxes")}
          fallback={
            <ChoiceList
              name={field.name}
              options={options()}
              values={values()}
              onChange={setValues}
              disabled={loopar.utils.trueValue(data.disabled)}
              max={max}
            />
          }
        >
          <div class="min-w-0">
            <Show when={multiple}>
              <SelectedChips
                values={values()}
                labelOf={labelOf}
                disabled={data.disabled}
                onRemove={(v) => setValues(values().filter((x) => x !== v))}
              />
            </Show>
            <Select
              field={field}
              options={multiple ? rows().filter((r) => !values().includes(String(r.value))) : rows()}
              search={search}
              data={multiple && max > 0 && values().length >= max ? { ...data, disabled: 1 } : data}
              onSelect={multiple
                ? (v) => { if (v !== undefined && v !== null && v !== "") setValues([...new Set([...values(), String(v)])]); }
                : field.onChange}
              selected={multiple || !field.value ? null : { value: field.value, label: labelOf(field.value) }}
              isLocal={true}
              renderOption={props.renderOption}
            />
          </div>
        </Show>
        <Show when={data.description && props.simpleInput !== true}>
          <FormDescription>{data.description}</FormDescription>
        </Show>
      </>
    );
  });
}

const untrackValue = <T,>(read: Accessor<T>): T => untrack(read);

MetaSelect.metaFields = () => [
  ...BaseInput.metaFields(),
  [
    {
      group: "form",
      elements: {
        options: {
          element: TEXTAREA,
          data: {
            description: "One option per line: value or value:Label. Lines starting with # open a group: # Label or # value:Label.",
          },
        },
        parent: {
          ...formFieldPicker(),
          data: {
            label: "Parent field",
            description: "Name of another field of the form. Only the group whose value matches it is offered (e.g. # HN:Honduras → its cities when the parent is HN).",
          },
        },
        options_from: {
          ...formFieldPicker(),
          data: {
            label: "Options from",
            description: "A connection field of this form: the choices come from the record chosen there (instead of the list above).",
          },
        },
        options_table: {
          element: INPUT,
          data: { label: "Its table", placeholder: "stages", description: "Child table of that record whose rows are the choices." },
        },
        options_column: {
          element: INPUT,
          data: { label: "Column", placeholder: "stage", description: "Column of those rows: each value is a choice." },
        },
        ...multipleMetaFields(),
      },
    },
  ],
];
