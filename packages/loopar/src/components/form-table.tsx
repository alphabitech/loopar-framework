import { createEffect, createMemo, createSignal, For, onCleanup, Show, untrack, useContext } from "solid-js";
import type { JSX } from "@solidjs/web";
import loopar from "loopar";
import BaseInput, { useBaseInput } from "@base-input";
import { MetaComponent } from "@meta-component";
import { isEqual } from "es-toolkit/predicate";
import { cloneDeep } from "es-toolkit/object";

import { useRowFormulas } from "@@tools/use-formulas";
import { useFormContext, useFormValues, BaseFormContext } from "@form-context";
import { FormWrapper } from "@form-provider";
import type { LooparFormImperativeApi } from "@form-provider";
import { TableProvider } from "./table/TableContext";
import { useTable } from "./table/table-context";

import { PlusIcon, Trash2Icon, PencilIcon, ChevronLeftIcon, ChevronRightIcon } from "@@tools/icons";
import { Button } from "@cn/components/ui/button";
import { FormLabel } from "@cn/components/ui/form";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@cn/components/ui/dialog";
import MetaComponents from "@meta-component";
import { cn } from "@cn/lib/utils";
import BaseTable from "./table/BaseTable";
import { TableCell, TableRow } from "@cn/components/ui/table";
import { __ } from "@global/i18n";
import { entityPicker } from "./base/entity-pickers.ts";
import { useDocument } from "@loopar/document";

/** Form values seen from one row: its own cells, as a form of their own. */
function RowValues(props: { index: number; children?: JSX.Element }) {
  const ctx = useContext(BaseFormContext);
  const scoped = ctx && Object.create(ctx, {
    values: { get: () => ctx.values?.rows?.[props.index] || {} },
  });
  return <BaseFormContext value={scoped}>{props.children}</BaseFormContext>;
}

/**
 * A row of the grid: its index cell is the drag handle (native drag and
 * drop); dropping on another row moves it there.
 */
function SortableRow(props: { row: any; index: number; columns: any[] }) {
  const table = useTable();
  const [over, setOver] = createSignal(false, { ownedWrite: true });

  return (
    <TableRow
      class={cn("m-0 p-0", over() && "border-t-2 border-t-primary")}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("application/x-loopar-row")) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false);
        const from = Number(e.dataTransfer.getData("application/x-loopar-row"));
        if (Number.isNaN(from)) return;
        e.preventDefault();
        table.moveRow?.(from, props.index);
      }}
    >
      <For each={props.columns}>{(col) => {
        const cellProps: Record<string, any> = col.cellProps || {};
        return (
          <TableCell
            class={cn("min-w-40 px-1 py-0", cellProps.className || cellProps.class)}
            draggable={col.draggable ? "true" : undefined}
            onDragStart={col.draggable ? (e) => {
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("application/x-loopar-row", String(props.index));
            } : undefined}
          >
            {col.render ? col.render(props.row, props.index) : props.row[col.data.name]}
          </TableCell>
        );
      }}</For>
    </TableRow>
  );
}

/** One cell's input, bound to `rows.<index>.<field>` of the table's own form. */
function TableInput(props: { component: string; cellName: string; data: Record<string, any> }) {
  return (
    <MetaComponent
      component={props.component}
      render={(Comp) => (
        <Comp dontHaveLabel={true} simpleInput={true} data={props.data} name={props.cellName} />
      )}
    />
  );
}

const isTrue = (v?) => loopar.utils.trueValue(v);

const isEmptyValue = (v?) =>
  v === undefined || v === null || (Array.isArray(v) ? v.length === 0 : String(v).trim() === "");

/** Required writable fields of the child that the grid does not show: only the row form can fill them. */
function requiredOutsideGrid(structure?) {
  const out = [];
  const walk = (nodes = []) => nodes.forEach((el) => {
    if (isTrue(el.data?.hidden)) return;
    if (el.data?.name && fieldIsWritable(el) && isTrue(el.data.required) && !isTrue(el.data.in_list_view)) {
      out.push(el.data.name);
    }
    walk(el.elements);
  });
  walk(structure);
  return out;
}

/**
 * A new row holding every field of the child (its default, else empty). A
 * key missing from the form values makes react-hook-form fall back to the
 * defaultValues row at the same index — a row deleted before, which would
 * show up again in the new one.
 */
function blankRow(structure?) {
  const row: Record<string, any> = {};
  const walk = (nodes = []) => nodes.forEach((el) => {
    if (el.data?.name && fieldIsWritable(el)) {
      row[el.data.name] = el.element === FORM_TABLE ? [] : (el.data.default_value ?? "");
    }
    walk(el.elements);
  });
  walk(structure);
  return row;
}

/** Opens the row form; turns red while a required field outside the grid is empty. */
function EditRowButton(props: { index: number; required: string[]; onEdit: (index: number) => void }) {
  const form = useFormContext();
  const missing = () => {
    const row = form.values?.rows?.[props.index];
    return props.required.filter((name) => isEmptyValue(row?.[name]));
  };

  return (
    <Button
      type="button"
      variant={missing().length ? "outline" : "secondary"}
      class={cn(missing().length && "border-destructive text-destructive hover:text-destructive")}
      title={missing().length ? __("Missing: {0}", [missing().join(", ")]) : __("Edit row")}
      onClick={(e) => {
        e.preventDefault();
        props.onEdit(props.index);
      }}
    >
      <PencilIcon size={16} />
    </Button>
  );
}

/**
 * The child entity's full form for one row (also the fields the grid hides).
 * It edits the row live, like the grid: every change reaches the row at once
 * (only the fields that changed), so the document reacts as it does to the
 * grid — formulas, live pricing filling description, rate, tax… — and what
 * the document fills in the row comes back into this form field by field,
 * keeping what is being typed. Apply validates with the child's schema and
 * closes; Cancel (or closing) puts the row back as it was when opened.
 */
function RowEditDialog(props: {
  structure: any[];
  index: number;
  count: number;
  form: any;
  onApply: (index: number, values: Record<string, any>) => void;
  onNavigate: (index: number) => void;
  onClose: () => void;
  formulaScope: any;
}) {
  // Each row opened gets its own form: the snapshot (what Cancel restores)
  // and what this form last saw or wrote (tells its own echo from outside changes).
  return (
    <For each={[props.index]}>{(index) => {
      let api: LooparFormImperativeApi | null = null;
      const snapshot = cloneDeep(untrack(() => props.form.getValues(`rows.${index}`)) || {});
      let known: Record<string, any> = snapshot;

      // This form → the row.
      const writeThrough = (values?: Record<string, any>) => {
        if (!values) return;
        known = { ...known, ...cloneDeep(values) };
        props.onApply(index, values);
      };

      // The row → this form: only what changed outside since this form last saw it.
      createEffect(
        () => JSON.stringify(props.form.values?.rows?.[index] ?? null),
        () => {
          const inner = api?.form;
          const row = props.form.getValues(`rows.${index}`);
          if (!inner || !row) return;
          const current = inner.getValues();
          for (const [key, value] of Object.entries(row)) {
            if (key === "id" || isEqual(value, known?.[key]) || isEqual(value, current[key])) continue;
            inner.setValue(key, value, { shouldDirty: true });
          }
          known = { ...known, ...cloneDeep(row) };
        },
      );

      const validate = async () => {
        if (!api || !(await api.submit())) return false;   // errors are shown in the form
        // Raw values: the zod output drops keys outside the schema (nested tables, hidden fields).
        writeThrough(api.getValues());
        return true;
      };

      const apply = async () => { if (await validate()) props.onClose(); };
      const go = async (delta: number) => { if (await validate()) props.onNavigate(index + delta); };
      const cancel = () => { props.onApply(index, snapshot); props.onClose(); };

      return (
        <Dialog open onOpenChange={(open) => { if (!open) cancel(); }}>
          <DialogContent class="max-h-[90vh] max-w-4xl overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{__("Editing row #{0}", [index + 1])}</DialogTitle>
              <DialogDescription>{__("Changes apply to the row; save the document to store them.")}</DialogDescription>
            </DialogHeader>
            {/* Same formulas as the grid: references resolve through the parent entity and this table. */}
            <FormWrapper __DATA__={snapshot} STRUCTURE={props.structure} formRef={(a) => { api = a; }} formulaScope={props.formulaScope} onChange={writeThrough}>
              <div class="flex flex-col gap-2">
                <For each={props.structure.filter((el) => el.element && el.data && !isTrue(el.data.hidden))}>{(el) => (
                  <MetaComponents elements={[el]} />
                )}</For>
              </div>
            </FormWrapper>
            <DialogFooter class="flex-row items-center gap-2 sm:justify-between">
              <div class="flex gap-1">
                <Button type="button" variant="secondary" size="icon" disabled={index <= 0} title={__("Previous row")} onClick={() => go(-1)}>
                  <ChevronLeftIcon size={16} />
                </Button>
                <Button type="button" variant="secondary" size="icon" disabled={index >= props.count - 1} title={__("Next row")} onClick={() => go(1)}>
                  <ChevronRightIcon size={16} />
                </Button>
              </div>
              <div class="flex gap-2">
                <Button type="button" variant="secondary" onClick={cancel}>{__("Cancel")}</Button>
                <Button type="button" variant="primary" onClick={apply}>{__("Apply")}</Button>
              </div>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      );
    }}</For>
  );
}

type RowOps = {
  append: (row: Record<string, any>) => void;
  remove: (indexes: number | number[]) => void;
  move: (from: number, to: number) => void;
};

function FormTable(props: { ops: RowOps; form: any; structure: any[]; formulaScope: any }) {
  const table = useTable();
  const [editing, setEditing] = createSignal<number | null>(null, { ownedWrite: true });
  const required = createMemo(() => requiredOutsideGrid(props.structure));

  // Only the fields that differ: the row form writes through on every change.
  const applyRow = (index: number, values: Record<string, any>) => {
    const current: Record<string, any> = props.form.getValues(`rows.${index}`) || {};
    for (const [key, value] of Object.entries(values || {})) {
      if (key === "id" || isEqual(value, current[key])) continue;   // id: the row's identity in the grid
      props.form.setValue(`rows.${index}.${key}`, value, { shouldDirty: true });
    }
  };

  const append = () => {
    const id = Date.now();
    props.ops.append({ ...blankRow(props.structure), id, name: id });
  };

  // The rows live in the form: removing them from the table's own state alone
  // would bring them back with the next render of the form.
  const removeSelected = () => {
    const indexes = table.rows.reduce((acc, row, index) => (table.selectedRows.includes(row.name) ? [...acc, index] : acc), []);
    if (indexes.length) props.ops.remove(indexes);
    table.setSelectedRows([]);
  };

  const columns = createMemo(() => {
    const baseCols = table.baseColumns()
      .filter((col) => fieldIsWritable(col) && loopar.utils.trueValue(col.data.in_list_view))
      .map((col) => {
        const newCol = { ...col };
        if (newCol.data.name === "name") {
          // No title, but a header cell all the same: the columns stay aligned.
          newCol.data = { ...newCol.data, label: () => null };
          newCol.cellProps = { class: "min-w-40 p-2" };
        }
        newCol.render = (_row, index: number) => {
          const cellName = `rows.${index}.${newCol.data.name}`;
          const input = (
            <TableInput
              component={newCol.element}
              cellName={cellName}
              // No help text in the grid (it makes every row tall): the row form shows it.
              data={{ ...newCol.data, name: cellName, label: typeof newCol.data.label === "function" ? null : newCol.data.label, description: "" }}
            />
          );
          // A cascade (`parent`) reads the other cells of its own row.
          return newCol.data.parent ? <RowValues index={index}>{input}</RowValues> : input;
        };
        return newCol;
      });

    return [
      table.selectorCol({ header: "checkbox", deleteOnServer: false }),
      {
        data: { name: "index", label: "#" },
        headProps: { className: "min-w-15 max-w-15 p-2 text-center" },
        draggable: true,
        cellProps: { className: "min-w-15 max-w-15 p-2 text-center" },
        render: (_row, idx: number) => (
          <div class="flex cursor-move justify-center rounded-md border-2 p-2 drop-shadow-md" title={__("Drag to reorder")}>
            <span>{idx + 1}</span>
          </div>
        ),
      },
      ...baseCols,
      {
        data: { name: "actions", label: "..." },
        headProps: { className: "w-24 p-2 text-center" },
        cellProps: { className: "min-w-24 p-2 text-center" },
        render: (_row, index: number) => (
          <div class="flex justify-center gap-1">
            <EditRowButton index={index} required={required()} onEdit={setEditing} />
            <Button
              type="button"
              variant="destructive"
              title={__("Remove row")}
              onClick={(e) => {
                e.preventDefault();
                props.ops.remove(index);
              }}
            >
              <Trash2Icon size={16} />
            </Button>
          </div>
        ),
      },
    ];
  });

  return (
    <div class="feed py-2">
      <BaseTable
        viewType="List"
        hasPagination={false}
        hasHeaderOptions={true}
        columns={columns()}
        rowTemplate={SortableRow}
      />
      <div class="flex flex-row gap-2">
        <Show when={table.selectedRows.length > 0}>
          <Button type="button" variant="destructive" onClick={(e) => { e.preventDefault(); removeSelected(); }}>
            <Trash2Icon class="mr-1" size={16} />
            {__("Remove")}
          </Button>
        </Show>
        <Button type="button" variant="primary" onClick={append}>
          <PlusIcon class="mr-1" size={16} />
          {__("Add row")}
        </Button>
      </div>
      <Show when={editing() !== null && editing() < table.rows.length}>
        <RowEditDialog
          structure={props.structure}
          index={editing()}
          count={table.rows.length}
          form={props.form}
          onApply={applyRow}
          onNavigate={setEditing}
          onClose={() => setEditing(null)}
          formulaScope={props.formulaScope}
        />
      </Show>
    </div>
  );
}

/** The table's rows, read from its own form: one stable object per row id (the grid keeps its cells while rows move). */
function useRowHandles(form: any) {
  const handles = new Map<any, { id: any; name: any }>();
  return createMemo(() => {
    const rows = form.values?.rows || [];
    const seen = new Set();
    const list = rows.map((row) => {
      const id = row?.id;
      seen.add(id);
      let handle = handles.get(id);
      if (!handle) handles.set(id, (handle = { id, name: row?.name ?? id }));
      return handle;
    });
    for (const id of handles.keys()) if (!seen.has(id)) handles.delete(id);
    return list;
  });
}

function FormTableControl(props: { Document: any; docRef: any; table: string }) {
  const form = useFormContext();
  const rowStructure = createMemo(() => loopar.utils.JSONparse(props.Document?.Entity?.doc_structure, []));
  const rows = useRowHandles(form);

  const write = (next: any[]) => form.setValue("rows", next, { shouldDirty: true });
  const ops: RowOps = {
    append: (row) => write([...(form.getValues("rows") || []), row]),
    remove: (indexes) => {
      const drop = new Set(Array.isArray(indexes) ? indexes : [indexes]);
      write((form.getValues("rows") || []).filter((_, i) => !drop.has(i)));
    },
    move: (from, to) => {
      if (from === to) return;
      const next = [...(form.getValues("rows") || [])];
      const [row] = next.splice(from, 1);
      next.splice(to, 0, row);
      write(next);
    },
  };

  // References in the rows' formulas are resolved through the parent entity and this table.
  const parentEntity = () => props.docRef?.Document?.Entity?.name ?? null;
  useRowFormulas(form, rowStructure, () => form.values?.rows, "rows", { entity: parentEntity, table: () => props.table });
  const formulaScope = () => (parentEntity() && props.table ? { entity: parentEntity(), table: props.table } : null);

  return (
    <TableProvider initialDocument={props.Document} docRef={props.docRef} rows={rows()} moveRow={ops.move}>
      <FormTable ops={ops} form={form} structure={rowStructure()} formulaScope={formulaScope()} />
    </TableProvider>
  );
}

/** A row's identity across the parent and the inner form. */
const rowKey = (row?) => String(row?.name ?? row?.id ?? "");

/**
 * Holds the rows in a form of their own and hands them to the parent field
 * (debounced). Changes that come from outside (the document's live pricing
 * filling a description, a rate…) reach the inner form field by field, so
 * what the user is typing in other cells is kept. Only a change of the rows
 * themselves (other rows, the record reloaded, a draft restored) remounts
 * the inner form with the parent's rows.
 */
function FormTableMiddleware(props: { rows: () => any[]; onChange: (rows: any[]) => void; meta: any; docRef: any; table: string }) {
  const [version, setVersion] = createSignal(0, { ownedWrite: true });
  let inner: LooparFormImperativeApi | null = null;
  // The rows the parent holds (or is about to): a copy, compared by content.
  let sent = cloneDeep(untrack(props.rows));
  let pending: { timer: ReturnType<typeof setTimeout>; rows: any[] } | null = null;

  const cancelPending = () => {
    if (!pending) return;
    clearTimeout(pending.timer);
    pending = null;
  };

  const flush = () => {
    if (!pending) return;
    const next = pending.rows;
    cancelPending();
    props.onChange(next);
  };

  const saveData = (values?: Record<string, any>) => {
    const next = (values?.rows || []).filter((row) => row?.id);
    if (isEqual(next, sent)) {
      // Back to what the parent holds (an outside change applied here): an
      // older change still waiting would overwrite it.
      cancelPending();
      return;
    }
    sent = cloneDeep(next);
    if (pending) clearTimeout(pending.timer);
    pending = { rows: next, timer: setTimeout(flush, 300) };
  };

  // A change still in the debounce reaches the parent even if the table goes away.
  onCleanup(flush);

  createEffect(
    () => JSON.stringify(props.rows()),
    () => {
      const rows = untrack(props.rows);
      if (isEqual(rows, sent)) return;
      const before = sent || [];
      const form = inner?.form;
      const current = form?.getValues("rows") || [];
      const sameRows = !!form && rows.length === current.length
        && rows.every((row, i) => rowKey(row) === rowKey(current[i]));

      if (sameRows) {
        // Only what changed outside goes in: the cells being edited keep their value.
        rows.forEach((row, i) => {
          for (const [key, value] of Object.entries(row || {})) {
            if (key === "id" || isEqual(value, before[i]?.[key]) || isEqual(value, current[i]?.[key])) continue;
            form.setValue(`rows.${i}.${key}`, value, { shouldDirty: true });
          }
        });
        sent = cloneDeep(rows);
        return;
      }

      cancelPending();
      sent = cloneDeep(rows);
      setVersion((v) => v + 1);
    },
  );

  return (
    <For each={[version()]}>{() => (
      <FormWrapper __DATA__={{ rows: untrack(props.rows) }} onChange={saveData} formRef={(api) => { inner = api; }}>
        <FormTableControl Document={props.meta} docRef={props.docRef} table={props.table} />
      </FormWrapper>
    )}</For>
  );
}

export default function FormTableInput(props?) {
  const { renderInput, data } = useBaseInput(props);
  // The title only when it has text: an empty label would leave a blank line above the grid.
  const label = typeof data?.label === "string" ? data.label.trim() : "";
  const showLabel = !!label && untrack(() => props.dontHaveLabel !== true && props.withoutLabel !== true);
  // The document this table belongs to: MetaRender does not hand docRef to
  // components, and the rows resolve their formula references through it.
  const document = useDocument();
  // The parent form's live value: a cell set from outside (`lines.2.description`
  // filled by live pricing) must reach the table too.
  const parentValues = useFormValues();

  return renderInput((field) => {
    const rows = () => {
      const live = parentValues?.[props.data?.name];
      return (Array.isArray(live) ? cloneDeep(live) : field.value) || [];
    };

    return (
      <>
        <Show when={showLabel}><FormLabel>{label}</FormLabel></Show>
        <FormTableMiddleware
          rows={rows}
          onChange={(next) => field.onChange({ target: { value: next } })}
          meta={props.__META__}
          docRef={document?.docRef}
          table={props.data?.name}
        />
      </>
    );
  });
}

FormTableInput.metaFields = ()=>{
  return [
    ...BaseInput.metaFields(),
    [
      {
        group: "form",
        elements: {
          options: entityPicker({ label: "Child entity", description: "Child table whose rows this field holds." }, "child"),
        },
      }
    ],
  ];
}