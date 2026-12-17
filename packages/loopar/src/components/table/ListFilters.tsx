import { createEffect, createMemo, createSignal, For, Show, untrack } from "solid-js";
import { Popover, PopoverTrigger, PopoverContent } from "@cn/components/ui/popover";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@cn/components/ui/select";
import { Input } from "@cn/components/ui/input";
import { Button } from "@cn/components/ui/button";
import { Checkbox } from "@cn/components/ui/checkbox";
import { ListFilterIcon, PlusIcon, XIcon } from "@@tools/icons";
import { useWorkspace } from "@workspace/workspace-context";
import { parseFilterKey, filterKey, OPS_BY_KIND, RANGE_SEPARATOR } from "@global/list-filters";
import { parseOptionLines } from "@global/select-options";
import { __ } from "@global/i18n";
import { useTable } from "./table-context";
import { listFields, storedFields, isDateKind } from "./list-fields";
import { queryOf, urlWith, sameUrl } from "./list-url";

// Labels are functions: translated on render, in the page's language.
const OP_LABEL = {
  eq: () => __("is"),
  ne: () => __("is not"),
  gt: () => __("greater than"),
  gte: () => __("at least"),
  lt: () => __("less than"),
  lte: () => __("at most"),
  between: () => __("between"),
  in: () => __("is any of"),
  nin: () => __("is none of"),
  like: () => __("contains"),
  nlike: () => __("does not contain"),
  empty: () => __("is empty"),
  filled: () => __("is not empty"),
};
const DATE_OP_LABEL = {
  gt: () => __("after"),
  gte: () => __("on or after"),
  lt: () => __("before"),
  lte: () => __("on or before"),
};
const opLabel = (op?, kind?) => ((isDateKind(kind) && DATE_OP_LABEL[op]) || OP_LABEL[op])();

const inputType = (kind?) => (isDateKind(kind) ? "date" : kind === "number" ? "number" : "text");

/** Options of a field with inline choices (select / radio), or null. */
function optionsOf(field?) {
  if (!field || !["select", "radio_group"].includes(field.element) || typeof field.data?.options !== "string") return null;
  const options = parseOptionLines(field.data.options).filter((o) => o.value !== "" && o.value != null);
  return options.length ? options : null;
}

let nextId = 0;
const newRow = (field?) => ({ id: ++nextId, field: field.name, op: OPS_BY_KIND[field.kind][0], value: "", to: "" });

/** The URL's filters with an operator, as editable rows. */
function rowsFromUrl(url?, byName?) {
  const rows = [];
  for (const [key, raw] of queryOf(url)) {
    const { field, op } = parseFilterKey(key);
    const meta = op && byName[field];
    if (!meta || !OPS_BY_KIND[meta.kind].includes(op)) continue;
    const row = { id: ++nextId, field, op, value: raw, to: "" };
    if (op === "between") {
      const at = raw.indexOf(RANGE_SEPARATOR);
      row.value = at < 0 ? raw : raw.slice(0, at);
      row.to = at < 0 ? "" : raw.slice(at + RANGE_SEPARATOR.length);
    }
    rows.push(row);
  }
  return rows;
}

/** A row as it travels in the URL (`[key, value]`), or null while it is incomplete. */
function rowToParam(row?) {
  const key = filterKey(row.field, row.op);
  if (row.op === "empty" || row.op === "filled") return [key, "1"];
  if (row.op === "between") {
    const from = String(row.value ?? "").trim(), to = String(row.to ?? "").trim();
    return from || to ? [key, `${from}${RANGE_SEPARATOR}${to}`] : null;
  }
  const value = String(row.value ?? "").trim();
  return value ? [key, value] : null;
}

const selectClass = "h-9";

function ValueEditor(props: { row: any; field: any; onChange: (row: any) => void }) {
  const options = () => optionsOf(props.field);
  const set = (patch?) => props.onChange({ ...props.row, ...patch });
  const row = () => props.row;
  const kind = () => props.field.kind;

  return (
    <Show when={row().op !== "empty" && row().op !== "filled"}>
      {(() => {
        if (kind() === "bool") {
          return (
            <Select value={["1", "true"].includes(String(row().value)) ? "1" : "0"} onValueChange={(value) => set({ value })}>
              <SelectTrigger class={selectClass}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="1">{__("Yes")}</SelectItem>
                <SelectItem value="0">{__("No")}</SelectItem>
              </SelectContent>
            </Select>
          );
        }

        if (row().op === "between") {
          return (
            <div class="flex items-center gap-1">
              <Input class="h-9" type={inputType(kind())} value={row().value} onInput={(e) => set({ value: e.currentTarget.value })} aria-label={__("From")} />
              <span class="text-xs text-muted-foreground">–</span>
              <Input class="h-9" type={inputType(kind())} value={row().to} onInput={(e) => set({ to: e.currentTarget.value })} aria-label={__("To")} />
            </div>
          );
        }

        if (row().op === "in" || row().op === "nin") {
          if (!options()) {
            return <Input class="h-9" value={row().value} placeholder={__("Values separated by commas")} onInput={(e) => set({ value: e.currentTarget.value })} />;
          }
          const picked = () => String(row().value || "").split(",").map((v) => v.trim()).filter(Boolean);
          const toggle = (value?, checked?) => set({ value: (checked ? [...picked(), value] : picked().filter((v) => v !== value)).join(",") });
          return (
            <div class="flex max-h-32 flex-col gap-1.5 overflow-y-auto rounded-md border p-2">
              <For each={options()}>
                {(o) => (
                  <label class="flex items-center gap-2 text-sm">
                    <Checkbox checked={picked().includes(String(o.value))} onCheckedChange={(checked) => toggle(String(o.value), !!checked)} />
                    <span class="truncate">{__(o.label ?? o.value)}</span>
                  </label>
                )}
              </For>
            </div>
          );
        }

        if (options() && (row().op === "eq" || row().op === "ne")) {
          return (
            <Select value={row().value || undefined} onValueChange={(value) => set({ value })}>
              <SelectTrigger class={selectClass}><SelectValue placeholder={__("Select…")} /></SelectTrigger>
              <SelectContent>
                <For each={options()}>{(o) => <SelectItem value={String(o.value)}>{__(o.label ?? o.value)}</SelectItem>}</For>
              </SelectContent>
            </Select>
          );
        }

        return <Input class="h-9" type={inputType(kind())} value={row().value} onInput={(e) => set({ value: e.currentTarget.value })} />;
      })()}
    </Show>
  );
}

/**
 * Filters with an operator (global/list-filters.ts) of the list: a funnel
 * button with the number of active ones and a panel to edit them — field,
 * operator, value. They live in the URL next to the search form's filters
 * (`?total.gte=1000&due_date.between=2026-11-01..2026-11-30`), so every view
 * of the list applies them.
 */
export function ListFilters() {
  const table = useTable();
  const workspace = useWorkspace();
  const currentUrl = () => workspace.pathname;
  const [open, setOpen] = createSignal(false);

  const fields = createMemo(() => storedFields(listFields(table.baseColumns(), { recordDates: !!table.Document?.record_dates })));
  const byName = createMemo(() => Object.fromEntries(fields().map((f) => [f.name, f])));

  const active = createMemo(() => rowsFromUrl(currentUrl(), byName()));
  const [rows, setRows] = createSignal<any[]>([]);

  // Opening the panel (or the URL changing under it) shows what is applied.
  createEffect(
    () => JSON.stringify(active().map(rowToParam)) + "|" + open(),
    () => { setRows(untrack(() => (active().length ? active() : []))); },
  );

  const update = (next?) => setRows((list) => list.map((r) => (r.id === next.id ? next : r)));

  const changeField = (row?, name?) => {
    const field = byName()[name];
    update({ ...row, field: name, op: OPS_BY_KIND[field.kind].includes(row.op) ? row.op : OPS_BY_KIND[field.kind][0], value: "", to: "" });
  };

  const apply = (list?) => {
    const map = byName();
    const next = urlWith(currentUrl(), (params) => {
      // Operator filters are replaced as a whole; the search form's bare ones stay.
      for (const key of [...params.keys()]) {
        const { field, op } = parseFilterKey(key);
        if (op && map[field]) params.delete(key);
      }
      for (const row of list) {
        const param = rowToParam(row);
        if (param) params.set(param[0], param[1]);
      }
      params.delete("page");
    });
    if (!sameUrl(next, currentUrl())) workspace.navigate(next);
    setOpen(false);
  };

  return (
    <Show when={fields().length && workspace.award(table.Document?.Entity?.name, "search")}>
      <Popover open={open()} onOpenChange={setOpen} placement="bottom-end">
        <PopoverTrigger
          as="button"
          type="button"
          title={__("Filters")}
          aria-label={__("Filters")}
          class="relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-input bg-background text-muted-foreground hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ListFilterIcon class="h-4 w-4" />
          <Show when={active().length > 0}>
            <span class="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-medium leading-none text-primary-foreground">
              {active().length}
            </span>
          </Show>
        </PopoverTrigger>
        <PopoverContent class="w-[min(34rem,calc(100vw-2rem))] p-3">
          <div class="mb-2 text-sm font-medium">{__("Filters")}</div>

          <Show when={rows().length === 0}>
            <p class="mb-3 text-sm text-muted-foreground">{__("No filters. Add one to narrow the list.")}</p>
          </Show>

          <div class="flex flex-col gap-2">
            <For each={rows()}>
              {(row) => (
                <Show when={byName()[row.field]}>
                  {(field) => (
                    <div class="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-start gap-2 sm:grid-cols-[minmax(0,10rem)_minmax(0,9rem)_minmax(0,1fr)_auto]">
                      <Select value={row.field} onValueChange={(name) => changeField(row, name)}>
                        <SelectTrigger class={selectClass}><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <For each={fields()}>{(f) => <SelectItem value={f.name}>{__(f.label)}</SelectItem>}</For>
                        </SelectContent>
                      </Select>
                      <Select value={row.op} onValueChange={(op) => update({ ...row, op })}>
                        <SelectTrigger class={selectClass}><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <For each={OPS_BY_KIND[field().kind]}>{(op) => <SelectItem value={op}>{opLabel(op, field().kind)}</SelectItem>}</For>
                        </SelectContent>
                      </Select>
                      <div class="min-w-0 max-sm:order-last max-sm:col-span-3">
                        <ValueEditor row={row} field={field()} onChange={update} />
                      </div>
                      <Button
                        type="button" variant="ghost" class="h-9 w-9 p-0 text-muted-foreground"
                        title={__("Remove filter")} aria-label={__("Remove filter")}
                        onClick={() => setRows((list) => list.filter((r) => r.id !== row.id))}
                      >
                        <XIcon class="h-4 w-4" />
                      </Button>
                    </div>
                  )}
                </Show>
              )}
            </For>
          </div>

          <div class="mt-3 flex items-center gap-2">
            <Button type="button" variant="outline" class="h-9" onClick={() => setRows((list) => [...list, newRow(fields()[0])])}>
              <PlusIcon class="mr-1 h-4 w-4" />
              {__("Add filter")}
            </Button>
            <div class="flex-1" />
            <Show when={active().length > 0}>
              <Button type="button" variant="ghost" class="h-9" onClick={() => apply([])}>{__("Clear")}</Button>
            </Show>
            <Button type="button" class="h-9" onClick={() => apply(rows())}>{__("Apply")}</Button>
          </div>
        </PopoverContent>
      </Popover>
    </Show>
  );
}
