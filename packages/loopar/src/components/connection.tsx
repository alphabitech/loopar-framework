import BaseInput, { useBaseInput } from "@base-input";
import { FormLabel } from "./input/index.ts";
import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import loopar from "loopar";
import { Select } from "./select/base-select.tsx";
import { FormDescription } from "@cn/components/ui/form";
import { PlusIcon, ListIcon } from "lucide-react";
import { __ } from "@global/i18n";
import { useWorkspace } from "@workspace/workspace-context";
import { EntryModal } from "@loopar/entry-modal-host";
import { makeUrl } from "./link.tsx";
import { useDocument } from "@loopar/document";
import { useFormValuesOf } from "@form-context";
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
  const { award } = useWorkspace();
  const { Document: ownerDocument } = useDocument();
  const sourceEntity = ownerDocument?.Entity?.name;
  const linkTitles = ownerDocument?.linkTitles;

  const entity = String(data.options || "").split(/\r?\n/)[0].trim();
  const multiple = loopar.utils.trueValue(data.multiple);
  const checkboxes = multiple && data.display === "checkboxes";
  const max = parseInt(data.max_items, 10) || 0;
  // Only the parent field: the connection renders when it changes, not with
  // every keystroke of the form.
  const parentFields = useMemo(() => (data.parent ? [data.parent] : []), [data.parent]);
  const parentValues = useFormValuesOf(parentFields);
  const parentValue = data.parent ? parentValues?.[data.parent] : undefined;
  const waitingParent = !!data.parent && (parentValue === undefined || parentValue === null || parentValue === "");

  const [rows, setRows] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const [createOpen, setCreateOpen] = useState(null); // null | { prefill }
  const [opened, setOpened] = useState(null); // record shown in the modal
  const [known, setKnown] = useState<Record<string, any>>({}); // value → label of records seen
  // Directories (virtual entities) have no records to create.
  const [creatable, setCreatable] = useState(entity !== "Entity Directory"); // false: a directory (no records to create)

  const abortRef = useRef(null);
  const paginationRef = useRef({ page: 1, limit: PAGE_LIMIT, pages: 1 });
  const queryRef = useRef("");
  const fieldRef = useRef(null);
  const titleFieldRef = useRef(null); // first title field: "View all" searches by it

  const labelOf = useCallback(
    (value?) => known[value] ?? linkTitles?.[entity]?.[value] ?? (!multiple && value === fieldRef.current?.value ? data.value_descriptive : null) ?? value,
    [known, linkTitles, entity, multiple, data.value_descriptive]
  );

  const getServerData = useCallback((q = "", page = 1, append = false, limit = PAGE_LIMIT) => {
    if (!entity || data.disabled) return Promise.resolve([]);
    if (waitingParent) {
      setRows([]);
      return Promise.resolve([]);
    }
    abortRef.current?.abort();
    abortRef.current = new AbortController();
    setIsLoading(true);
    setError(null);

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
            filter_value: parentValue,
            ...(data.parent_filter ? { filter_field: data.parent_filter } : {}),
            ...(sourceEntity ? { source_entity: sourceEntity } : {}),
          } : {}),
          ...(data.group_by ? { group_by: data.group_by } : {}),
          ...(data.filters ? { filters: data.filters } : {}),
        },
        signal: abortRef.current.signal,
        freeze: false,
        success: (r?) => {
          const prepared = (r.rows || []).map((row) => ({
            value: row.name,
            label: titleOf(row, r.title_fields),
            formattedValue: row.formattedValue,
            group: data.group_by ? (row[data.group_by] ?? "—") : null,
          }));
          if (r.creatable === false) setCreatable(false);
          if (r.title_fields?.length) titleFieldRef.current = r.title_fields[0];
          if (r.pagination) paginationRef.current = { ...paginationRef.current, ...r.pagination, page };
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
  }, [entity, data.disabled, data.group_by, data.parent, data.parent_filter, data.filters, sourceEntity, parentValue, waitingParent]);

  const timeoutRef = useRef(null);
  const search = useCallback((target?, delay = true) => {
    const q = target?.target?.value || "";
    queryRef.current = q;
    clearTimeout(timeoutRef.current);
    if (!delay) return getServerData(q, 1, false);
    return new Promise((resolve) => {
      timeoutRef.current = setTimeout(() => getServerData(q, 1, false).then(resolve), 200);
    });
  }, [getServerData]);

  const loadMore = useCallback(() => {
    const { page, pages } = paginationRef.current;
    if (isLoading || page >= pages) return Promise.resolve();
    return getServerData(queryRef.current, page + 1, true);
  }, [isLoading, getServerData]);

  // Checkboxes show the records up front (and again when the parent changes).
  useEffect(() => {
    if (checkboxes) getServerData("", 1, false, CHECKBOX_LIMIT);
  }, [checkboxes, getServerData]);

  // A parent change clears the values chosen for the previous parent.
  const prevParent = useRef(parentValue);
  useEffect(() => {
    if (!data.parent || prevParent.current === parentValue) return;
    prevParent.current = parentValue;
    const field = fieldRef.current;
    if (!field) return;
    if (multiple) {
      if (multipleValues(field.value).length) field.onChange(JSON.stringify([]));
    } else if (field.value) {
      field.onChange(null);
    }
  }, [parentValue, data.parent, multiple]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const pagination = useMemo(() => ({
    ...paginationRef.current,
    hasMore: paginationRef.current.page < paginationRef.current.pages,
  }), [rows]);

  const entityKey = entity.toLowerCase().replaceAll(" ", "");
  const canCreate = useMemo(() => {
    if (!entity || data.disabled || !creatable) return false;
    return !!award?.(entityKey, "create", false);
  }, [entity, entityKey, data.disabled, creatable, award]);

  // The record opens in its edit form when allowed, else read-only.
  const openAction = useMemo(() => {
    if (!entity || !creatable) return null;
    if (award?.(entityKey, "update", false)) return "update";
    if (award?.(entityKey, "view", false)) return "view";
    return null;
  }, [entity, entityKey, creatable, award]);
  const recordPath = useCallback(
    (name?) => makeUrl(`/desk/${entity}/${openAction}?name=${encodeURIComponent(name)}`),
    [entity, openAction]
  );

  const actions = useCallback((q?) => {
    const typed = String(q || "").trim();
    const out = [];
    if (canCreate) {
      out.push({
        key: "create",
        icon: <PlusIcon className="h-4 w-4" />,
        label: typed ? __("Create {0} «{1}»", [__(entity), typed]) : __("Create {0}", [__(entity)]),
        onSelect: () => setCreateOpen({ prefill: typed }),
      });
    }
    if (creatable && award?.(entityKey, "list", false)) {
      out.push({
        key: "list",
        icon: <ListIcon className="h-4 w-4" />,
        label: __("View all {0}", [__(entity)]),
        onSelect: () => {
          const field = titleFieldRef.current;
          const query = typed && field ? `?${new URLSearchParams({ [field]: typed })}` : "";
          loopar.navigate(`/desk/${entity}/list${query}`);
        },
      });
    }
    return out;
  }, [canCreate, creatable, award, entityKey, entity]);
  const handleCreated = useCallback((name?) => {
    setCreateOpen(null);
    if (!name) return;
    setKnown((prev) => ({ ...prev, [name]: prev[name] ?? name }));
    const field = fieldRef.current;
    if (multiple) field?.onChange(JSON.stringify([...new Set([...multipleValues(field?.value), name])]));
    else field?.onChange(name);
    getServerData("", 1, false).catch(() => {});
  }, [multiple, getServerData]);

  return renderInput((field) => {
    fieldRef.current = field;
    const values = multiple ? multipleValues(field.value) : [];
    const setValues = (next?) => field.onChange(JSON.stringify(next));
    const locked = data.disabled || (multiple && max > 0 && values.length >= max);

    return (
      <>
        <FormLabel {...props} field={field} />
        {checkboxes ? (
          <ChoiceList
            name={field.name}
            options={rows}
            values={values}
            onChange={setValues}
            disabled={loopar.utils.trueValue(data.disabled) || waitingParent}
            max={max}
          />
        ) : (
          <div className="flex w-full items-start gap-1">
            <div className="min-w-0 flex-1">
              {multiple && (
                <SelectedChips
                  values={values}
                  labelOf={labelOf}
                  disabled={data.disabled}
                  onRemove={(v) => setValues(values.filter((x) => x !== v))}
                  hrefOf={openAction ? recordPath : null}
                  onOpen={setOpened}
                />
              )}
              <Select
                field={field}
                options={multiple ? rows.filter((r) => !values.includes(String(r.value))) : rows}
                search={search}
                loadMore={loadMore}
                pagination={pagination}
                data={locked || waitingParent ? { ...data, disabled: 1 } : data}
                onSelect={multiple
                  ? (v) => { if (v !== undefined && v !== null && v !== "") setValues([...new Set([...values, String(v)])]); }
                  : field.onChange}
                selected={multiple || !field.value ? null : { value: field.value, label: labelOf(field.value), formattedValue: props.formattedValue }}
                isLoading={isLoading}
                error={error}
                isLocal={false}
                renderOption={props.renderOption}
                model={entity}
                actions={actions}
                openLink={!multiple && openAction && field.value ? {
                  href: recordPath(field.value),
                  label: __("Open {0}", [labelOf(field.value)]),
                  onOpen: () => setOpened(field.value),
                } : null}
              />
            </div>
          </div>
        )}
        {createOpen && (
          <EntryModal
            initialPath={makeUrl(`${entity}/create${createOpen.prefill ? `?prefill=${encodeURIComponent(createOpen.prefill)}` : ""}`)}
            onClose={() => setCreateOpen(null)}
            onSaved={handleCreated}
          />
        )}
        {opened && (
          <EntryModal
            initialPath={recordPath(opened)}
            onClose={() => setOpened(null)}
            onSaved={() => {
              // A renamed title shows at once: forget the cached label.
              setKnown((prev) => { const next = { ...prev }; delete next[opened]; return next; });
              getServerData(queryRef.current, 1, false).catch(() => {});
            }}
          />
        )}
        {(data.description && props.simpleInput !== true) && (
          <FormDescription>{data.description}</FormDescription>
        )}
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
