import BaseInput, { useBaseInput } from "@base-input";
import { FormLabel } from "./input/index.ts";
import { createEffect, createMemo, createSignal, onCleanup, Show, untrack } from "solid-js";
import loopar from "loopar";
import { Select } from "./select/base-select.tsx";
import { FormDescription } from "@cn/components/ui/form";
import { PlusIcon, ListIcon } from "@@tools/icons";
import { __ } from "@global/i18n";
import { useWorkspace } from "@workspace/workspace-context";
import { EntryModal } from "@loopar/entry-modal-host";
import { makeUrl } from "./link.tsx";
import { useDocument } from "@loopar/document";
import { useFormValues } from "@form-context";
import { multipleValues } from "@global/element-definition";
import { ChoiceList } from "./select/choice-list.tsx";
import { SelectedChips, multipleMetaFields } from "./select/selected-chips.tsx";
import { entityPicker, entityFieldPicker, formFieldPicker } from "./base/entity-pickers.ts";

const PAGE_LIMIT = 20;
const CHECKBOX_LIMIT = 100;

/** "Title - Subtitle" from a record and the entity's title fields. */
const titleOf = (row?, titleFields?) => {
  const parts = (titleFields || []).map((f) => row?.[f]).filter((v) => v !== null && v !== undefined && v !== "");
  return parts.length ? parts.join(" - ") : row?.name;
};

/**
 * A connection to records of another entity (`options` = entity name):
 * searched on the server as you type, with a + button to create one.
 *  - group_by: a field of that entity; records are shown under its values.
 *  - parent / parent_filter: cascade — only records whose `parent_filter`
 *    field equals the value of the form's `parent` field.
 *  - multiple: several records (JSON list), as chips or checkboxes.
 */
export default function MetaConnection(props?) {
  const { renderInput, data } = useBaseInput(props);
  const workspace = useWorkspace();
  const document = useDocument();
  const ownerDocument = () => document?.Document;
  const sourceEntity = () => ownerDocument()?.Entity?.name;
  const formValues = useFormValues();
  const award = (...args) => workspace?.award?.(...args);

  const entity = String(data.options || "").split(/\r?\n/)[0].trim();
  const multiple = loopar.utils.trueValue(data.multiple);
  const checkboxes = multiple && data.display === "checkboxes";
  const max = parseInt(data.max_items, 10) || 0;
  const parentValue = () => (data.parent ? formValues?.[data.parent] : undefined);
  const waitingParent = () => !!data.parent && (parentValue() === undefined || parentValue() === null || parentValue() === "");

  const [rows, setRows] = createSignal<any[]>([]);
  const [isLoading, setIsLoading] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const [createOpen, setCreateOpen] = createSignal<{ prefill: string } | null>(null);
  const [opened, setOpened] = createSignal<string | null>(null); // record shown in the modal
  const [known, setKnown] = createSignal<Record<string, any>>({}); // value → label of records seen
  // Directories (virtual entities) have no records to create.
  const [creatable, setCreatable] = createSignal(entity !== "Entity Directory");
  const [pagination, setPagination] = createSignal({ page: 1, limit: PAGE_LIMIT, pages: 1 });

  let abort: AbortController | null = null;
  let query = "";
  let bound: { value: any; onChange: (v: any) => void } | null = null;
  let titleField: string | null = null; // first title field: "View all" searches by it

  const labelOf = (value?) =>
    known()[value] ?? ownerDocument()?.linkTitles?.[entity]?.[value] ?? (!multiple && value === bound?.value ? data.value_descriptive : null) ?? value;

  const getServerData = (q = "", page = 1, append = false, limit = PAGE_LIMIT) => {
    if (!entity || data.disabled) return Promise.resolve([]);
    if (untrack(waitingParent)) {
      setRows([]);
      return Promise.resolve([]);
    }
    abort?.abort();
    abort = new AbortController();
    setIsLoading(true);
    setError(null);
    const parent = untrack(parentValue);
    const source = untrack(sourceEntity);

    return new Promise((resolve) => {
      loopar.call(entity, "search", {
        query: {
          q,
          page,
          limit,
          // The server compares `parent_filter` (or the field it infers from
          // how the parent connects to this entity) with the parent value.
          ...(data.parent ? {
            parent_field: data.parent,
            filter_value: parent,
            ...(data.parent_filter ? { filter_field: data.parent_filter } : {}),
            ...(source ? { source_entity: source } : {}),
          } : {}),
          ...(data.group_by ? { group_by: data.group_by } : {}),
          ...(data.filters ? { filters: data.filters } : {}),
        },
        signal: abort.signal,
        freeze: false,
        success: (r?) => {
          const prepared = (r.rows || []).map((row) => ({
            value: row.name,
            label: titleOf(row, r.title_fields),
            formattedValue: row.formattedValue,
            group: data.group_by ? (row[data.group_by] ?? "—") : null,
          }));
          if (r.creatable === false) setCreatable(false);
          if (r.title_fields?.length) titleField = r.title_fields[0];
          if (r.pagination) setPagination((p) => ({ ...p, ...r.pagination, page }));
          setKnown((prev) => ({ ...prev, ...Object.fromEntries(prepared.map((o) => [o.value, o.label])) }));
          setRows((prev) => append && page > 1
            ? [...new Map([...prev, ...prepared].map((o) => [o.value, o])).values()]
            : prepared);
          setIsLoading(false);
          resolve(prepared);
        },
        error: (err?) => {
          if (err?.name !== "AbortError") {
            setError(err?.message || "Error loading data");
            setIsLoading(false);
          }
          resolve([]);
        },
      });
    });
  };

  let timer: ReturnType<typeof setTimeout> | undefined;
  const search = (target?, delay = true) => {
    const q = target?.target?.value || "";
    query = q;
    clearTimeout(timer);
    if (!delay) return getServerData(q, 1, false);
    return new Promise((resolve) => {
      timer = setTimeout(() => getServerData(q, 1, false).then(resolve), 200);
    });
  };

  const loadMore = () => {
    const { page, pages } = pagination();
    if (isLoading() || page >= pages) return Promise.resolve();
    return getServerData(query, page + 1, true);
  };

  // Checkboxes show the records up front (and again when the parent changes).
  createEffect(parentValue, () => {
    if (checkboxes) getServerData("", 1, false, CHECKBOX_LIMIT);
  });

  // A parent change clears the values chosen for the previous parent.
  let prevParent = untrack(parentValue);
  createEffect(parentValue, (parent) => {
    if (!data.parent || prevParent === parent) return;
    prevParent = parent;
    if (!bound) return;
    if (multiple) {
      if (multipleValues(bound.value).length) bound.onChange(JSON.stringify([]));
    } else if (bound.value) {
      bound.onChange(null);
    }
  });

  onCleanup(() => { abort?.abort(); clearTimeout(timer); });

  const pager = () => ({ ...pagination(), hasMore: pagination().page < pagination().pages });

  const entityKey = entity.toLowerCase().replaceAll(" ", "");
  const canCreate = createMemo(() => {
    if (!entity || data.disabled || !creatable()) return false;
    return !!award(entityKey, "create", false);
  });

  // The record opens in its edit form when allowed, else read-only.
  const openAction = createMemo(() => {
    if (!entity || !creatable()) return null;
    if (award(entityKey, "update", false)) return "update";
    if (award(entityKey, "view", false)) return "view";
    return null;
  });
  const recordPath = (name?) => makeUrl(`/desk/${entity}/${openAction()}?name=${encodeURIComponent(name)}`);

  const actions = (q?) => {
    const typed = String(q || "").trim();
    const out = [];
    if (canCreate()) {
      out.push({
        key: "create",
        icon: <PlusIcon class="h-4 w-4" />,
        label: typed ? __("Create {0} «{1}»", [__(entity), typed]) : __("Create {0}", [__(entity)]),
        onSelect: () => setCreateOpen({ prefill: typed }),
      });
    }
    if (creatable() && award(entityKey, "list", false)) {
      out.push({
        key: "list",
        icon: <ListIcon class="h-4 w-4" />,
        label: __("View all {0}", [__(entity)]),
        onSelect: () => {
          const search = typed && titleField ? `?${new URLSearchParams({ [titleField]: typed })}` : "";
          loopar.navigate(`/desk/${entity}/list${search}`);
        },
      });
    }
    return out;
  };

  const handleCreated = (name?) => {
    setCreateOpen(null);
    if (!name) return;
    setKnown((prev) => ({ ...prev, [name]: prev[name] ?? name }));
    if (multiple) bound?.onChange(JSON.stringify([...new Set([...multipleValues(bound?.value), name])]));
    else bound?.onChange(name);
    getServerData("", 1, false).catch(() => {});
  };

  return renderInput((field) => {
    bound = field;
    const values = () => (multiple ? multipleValues(field.value) : []);
    const setValues = (next?) => field.onChange(JSON.stringify(next));
    const locked = () => data.disabled || (multiple && max > 0 && values().length >= max);

    return (
      <>
        <FormLabel {...props} field={field} />
        <Show
          when={!checkboxes}
          fallback={
            <ChoiceList
              name={field.name}
              options={rows()}
              values={values()}
              onChange={setValues}
              disabled={loopar.utils.trueValue(data.disabled) || waitingParent()}
              max={max}
            />
          }
        >
          <div class="flex w-full items-start gap-1">
            <div class="min-w-0 flex-1">
              <Show when={multiple}>
                <SelectedChips
                  values={values()}
                  labelOf={labelOf}
                  disabled={data.disabled}
                  onRemove={(v) => setValues(values().filter((x) => x !== v))}
                  hrefOf={openAction() ? recordPath : null}
                  onOpen={setOpened}
                />
              </Show>
              <Select
                field={field}
                options={multiple ? rows().filter((r) => !values().includes(String(r.value))) : rows()}
                search={search}
                loadMore={loadMore}
                pagination={pager()}
                data={locked() || waitingParent() ? { ...data, disabled: 1 } : data}
                onSelect={multiple
                  ? (v) => { if (v !== undefined && v !== null && v !== "") setValues([...new Set([...values(), String(v)])]); }
                  : field.onChange}
                selected={multiple || !field.value ? null : { value: field.value, label: labelOf(field.value), formattedValue: props.formattedValue }}
                isLoading={isLoading()}
                error={error()}
                isLocal={false}
                renderOption={props.renderOption}
                model={entity}
                actions={actions}
                openLink={!multiple && openAction() && field.value ? {
                  href: recordPath(field.value),
                  label: __("Open {0}", [labelOf(field.value)]),
                  onOpen: () => setOpened(field.value),
                } : null}
              />
            </div>
          </div>
        </Show>
        <Show when={createOpen()}>
          {(open) => (
            <EntryModal
              initialPath={makeUrl(`${entity}/create${open().prefill ? `?prefill=${encodeURIComponent(open().prefill)}` : ""}`)}
              onClose={() => setCreateOpen(null)}
              onSaved={handleCreated}
            />
          )}
        </Show>
        <Show when={opened()}>
          {(name) => (
            <EntryModal
              initialPath={recordPath(name())}
              onClose={() => setOpened(null)}
              onSaved={() => {
                // A renamed title shows at once: forget the cached label.
                setKnown((prev) => { const next = { ...prev }; delete next[name()]; return next; });
                getServerData(query, 1, false).catch(() => {});
              }}
            />
          )}
        </Show>
        <Show when={data.description && props.simpleInput !== true}>
          <FormDescription>{data.description}</FormDescription>
        </Show>
      </>
    );
  });
}

MetaConnection.metaFields = () => [
  ...BaseInput.metaFields(),
  [
    {
      group: "form",
      elements: {
        options: entityPicker({ label: "Entity", description: "Entity whose records are offered." }),
        group_by: entityFieldPicker("options", { label: "Group by", description: "Field of that entity; records show under its values (e.g. city)." }, "scalar"),
        parent: formFieldPicker({ label: "Parent field", description: "Field of this form the choices depend on (e.g. state)." }),
        parent_filter: entityFieldPicker("options", {
          label: "Filter field",
          description: "Field of the connected entity compared with the parent value. Empty: the field that connects to the parent's entity (or one named like the parent).",
        }, "scalar"),
        filters: {
          element: TEXTAREA,
          data: { label: "Filters", description: "Only records matching every line: field = value (e.g. status = Active)." },
        },
        ...multipleMetaFields(),
      },
    },
  ],
];
