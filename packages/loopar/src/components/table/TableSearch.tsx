import { createEffect, createMemo, For, Show, untrack } from "solid-js";
import { Dynamic } from "@solidjs/web";
import loopar from "loopar";
import { isVirtualField } from "@global/formula";
import { MetaComponent } from "@meta-component";
import { FormWrapper } from "@form-provider";
import { useTable } from "./table-context";
import { useViewOptions } from "@loopar/document";
import { useWorkspace } from "@workspace/workspace-context";

/**
 * The list's search fields (the entity's `searchable` fields): typing
 * searches (debounced), choices search at once. The values travel in the URL.
 */
export function TableSearch(props: { onChange: (values: Record<string, any>) => void }) {
  const table = useTable();
  const options = useViewOptions();
  const workspace = useWorkspace();
  const formRef: { current: any } = { current: null };
  let debounceTimer: ReturnType<typeof setTimeout> | undefined;
  let lastSent: string | null = null;

  // Fields fixed by the view (e.g. the module on a module page): never shown nor sent.
  const searchFields = createMemo(() => {
    const hiddenFields = options.hiddenSearchFields || [];
    return table.baseColumns().filter((col) => fieldIsWritable(col) && !isVirtualField(col.data) &&
      // The same elements BaseDocument.buildCondition filters by.
      [INPUT, TEXTAREA, SELECT, CONNECTION, RADIO_GROUP, CHECKBOX, SWITCH].includes(col.element) &&
      loopar.utils.trueValue(col.data.searchable) &&
      !hiddenFields.includes(col.data.name)
    );
  });

  // Search values as they travel in the URL: strings, "1" for a checked box, empties dropped.
  const toUrlValues = (values: Record<string, any> = {}) => {
    const out: Record<string, any> = {};
    for (const col of untrack(searchFields)) {
      const name = col.data.name;
      const v = values[name];
      if (v === true || v === 1) out[name] = "1";
      else if (v != null && v !== false && v !== "" && v !== 0 && String(v).trim() !== "") out[name] = String(v);
    }
    return out;
  };

  const searchData = () => {
    const q = table.Document?.q;
    return q && typeof q == "object" ? q : {};
  };
  const incoming = () => JSON.stringify(toUrlValues(searchData()));

  const saveData = (delay: number) => {
    // A late change event can arrive after the form is gone (the view was switched).
    if (!formRef.current) return;
    const values = formRef.current.getValues();
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      // Every search field is sent (empty → removed from the URL).
      const urlValues = toUrlValues(values);
      const key = JSON.stringify(urlValues);
      // Some inputs report a change when they mount: nothing to search if the
      // form still says what the URL says.
      if (key === untrack(incoming)) return;
      lastSent = key;
      const all = Object.fromEntries(untrack(searchFields).map((c) => c.data.name).map((n) => [n, urlValues[n] ?? null]));
      props.onChange(all);
    }, delay);
  };

  // The URL changed from outside the form (back/forward, a shared link, the
  // command palette): show its filters. Our own echo is skipped so a response
  // never overwrites what the user kept typing meanwhile.
  createEffect(incoming, (key) => {
    const form = formRef.current;
    if (!form || key === lastSent) return;
    if (JSON.stringify(toUrlValues(form.getValues())) === key) return;

    const next: Record<string, any> = {};
    const data = untrack(searchData);
    for (const col of untrack(searchFields)) {
      const name = col.data.name;
      const v = data[name];
      next[name] = [CHECKBOX, SWITCH].includes(col.element) ? ([1, "1", true].includes(v) ? 1 : 0) : (v ?? "");
    }
    form.reset(next);
  });

  return (
    <Show when={workspace.award(table.Document?.Entity?.name, "search")}>
      <FormWrapper __DATA__={untrack(searchData)} formRef={formRef}>
        <div class="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 items-center">
          <For each={searchFields().filter((c) => c.data.name !== "selector_all" && fieldIsWritable(c))}>
            {(c) => {
              const data = {
                simpleInput: false,
                withoutLabel: true,
                ...c.data,
                required: 0,
                description: "",
                // A filter is always typed in, whatever the field's own policy
                // on the record (display_only, readonly, computed…).
                readonly: 0,
                write_policy: "editable",
                formula: undefined,
                virtual: undefined,
                name: c.data.name,
                label: c.data.label,
                size: "sm",
              };
              const instant = [SELECT, CONNECTION, RADIO_GROUP, SWITCH, CHECKBOX].includes(c.element);
              return (
                <MetaComponent
                  component={c.element}
                  render={(Component) => (
                    <Dynamic
                      component={Component}
                      data={data}
                      dontHaveLabel={true}
                      onChange={(e) => saveData(instant || e?.target?.value == "" ? 0 : 300)}
                    />
                  )}
                />
              );
            }}
          </For>
        </div>
      </FormWrapper>
    </Show>
  );
}
