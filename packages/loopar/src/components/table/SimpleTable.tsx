import { createSignal, For, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { Dynamic } from "@solidjs/web";
import { useTable } from "./table-context";
import { Table, TableBody, TableCell, TableHeader, TableRow, TableFooter } from "@cn/components/ui/table";
import { EmptyTable } from "./EmptyTable";
import { __ } from "@global/i18n";
import { cn } from "@cn/lib/utils";
import { ArrowDownIcon, ArrowUpIcon, ChevronsUpDownIcon } from "@@tools/icons";
import { formatNumber, formatCurrency } from "@global/format";

const MIN_COLUMN_WIDTH = 60;

// A column with a width keeps it: longer content is cut, not wrapped.
const widthStyle = (width?) => (width ? { width: `${width}px`, "min-width": `${width}px`, "max-width": `${width}px` } : undefined);

/** A cell's style object, whatever case its keys come in (`minWidth` or `min-width`). */
const cssOf = (style?: Record<string, any>) => {
  if (!style) return undefined;
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(style)) {
    out[key.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)] = typeof value === "number" ? `${value}px` : String(value);
  }
  return out;
};

const cellPropsOf = (props?: Record<string, any>) => {
  const { className, class: cls, style, ...rest } = props || {};
  return { rest, cls: cls ?? className, style: cssOf(style) };
};

/**
 * Header label. Sortable columns (server lists) toggle the list order: each
 * click cycles the column (ascending → descending → off) within the current
 * sort, shift+click sorts by it alone. With several criteria each shows its
 * position.
 */
function HeadLabel(props: { col: any; sort: any[]; toggleSort?: (field: string, only: boolean) => void }) {
  const label = () => {
    const data = props.col.data;
    return typeof data.label === "function" ? data.label() : (data.label || "");
  };
  const field = () => props.col.sortField || props.col.data.name;
  const index = () => props.sort.findIndex((s) => s.field === field());
  const active = () => index() >= 0;
  const SortIcon = () => (!active() ? ChevronsUpDownIcon : props.sort[index()].dir === "desc" ? ArrowDownIcon : ArrowUpIcon);

  return (
    <Show when={props.col.sortable && props.toggleSort} fallback={label()}>
      <button
        type="button"
        onClick={(e) => props.toggleSort(field(), e.shiftKey)}
        title={__("Click to add to the sort, again to reverse or remove it. Shift+click to sort by this column only.")}
        class={cn("group/sort inline-flex max-w-full items-center gap-1 hover:text-foreground", active() && "text-foreground")}
      >
        <span class="truncate">{label()}</span>
        <Dynamic component={SortIcon()} class={cn("h-3.5 w-3.5 shrink-0", !active() && "opacity-0 group-hover/sort:opacity-60")} />
        <Show when={active() && props.sort.length > 1}><span class="text-xs tabular-nums leading-none">{index() + 1}</span></Show>
      </button>
    </Show>
  );
}

/** Right edge of a header cell: drag to resize the column, double click to go back to its natural width. */
function ResizeHandle(props: { columnKey: string; onLive: (live: any) => void; onResize: (key: string, width: number | null) => void }) {
  let drag: { x: number; width: number; moved: boolean } | null = null;
  const widthAt = (e?) => Math.max(MIN_COLUMN_WIDTH, Math.round(drag.width + e.clientX - drag.x));

  return (
    <span
      role="separator"
      aria-orientation="vertical"
      class="absolute right-0 top-0 z-10 h-full w-1.5 cursor-col-resize touch-none select-none hover:bg-primary/50 active:bg-primary"
      draggable="false"
      onClick={(e) => e.stopPropagation()}
      onDblClick={() => props.onResize(props.columnKey, null)}
      onPointerDown={(e) => {
        // Not a column drag (reorder) nor a sort click.
        e.preventDefault();
        e.stopPropagation();
        drag = { x: e.clientX, width: e.currentTarget.parentElement.getBoundingClientRect().width, moved: false };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!drag) return;
        drag.moved = true;
        props.onLive({ key: props.columnKey, width: widthAt(e) });
      }}
      onPointerUp={(e) => {
        if (!drag) return;
        const { moved } = drag;
        const width = widthAt(e);
        drag = null;
        props.onLive(null);
        if (moved) props.onResize(props.columnKey, width);
      }}
    />
  );
}

/**
 * Columns: `{ data: { name, label }, render, headProps, cellProps }` plus, for
 * server lists, `sortable` (`sortField`), `width` (px, stored under `widthKey`
 * or the name), `resizable` and `reorderable`. `onResize(key, width | null)`
 * and `onReorder(fromName, toName)` enable resizing and drag-reordering (the
 * header cells drag sideways). `totals` (`{ field: sum }`, server lists) adds
 * a row with the sum of those columns over every record the list's filters
 * match, not just this page.
 */
export function SimpleTable(props?) {
  const table = useTable();
  const rows = () => props.rows || table?.rows || [];
  const columns = () => props.columns || table?.baseColumns?.() || [];

  // Width of the column being resized, while the pointer is down.
  const [liveWidth, setLiveWidth] = createSignal<{ key: string; width: number } | null>(null);
  const keyOf = (col?) => col.widthKey || col.data?.name;
  const widthOf = (col?) => (liveWidth() && liveWidth().key === keyOf(col) ? liveWidth().width : col.width);

  const reorderable = () => (props.onReorder ? columns().filter((c) => c.reorderable && c.data?.label).map((c) => c.data.name) : []);
  // The header being dragged (reorder) and the one under it.
  const [dragging, setDragging] = createSignal<string | null>(null);
  const [over, setOver] = createSignal<string | null>(null);

  // Totals row: a cell per body column; "Total" sits in the first one with text.
  const totals = () => (props.totals && rows().length > 0 && columns().some((c) => props.totals[c.data?.name] != null) ? props.totals : null);
  const totalLabelAt = () => (totals() ? columns().findIndex((c) => !["selector", "actions"].includes(c.data?.name) && totals()[c.data?.name] == null) : -1);
  const totalText = (col?) => {
    const value = totals()[col.data?.name];
    if (value === null || value === undefined) return null;
    return col.data?.format === "currency" ? formatCurrency(value) : formatNumber(value);
  };

  return (
    <Table aria-label={__("sticky table")} class="w-full overflow-hidden">
      <TableHeader class="bg-muted/40">
        <TableRow class="[&>td]:h-10 [&>td]:py-2 [&>td]:text-sm [&>td]:font-medium [&>td]:text-muted-foreground">
          <For each={columns().filter((c) => c.data?.label)}>
            {(c) => {
              const { rest, cls, style } = cellPropsOf(c.headProps);
              const sorted = () => (c.sortable && table?.toggleSort ? (table.sort || []).find((s) => s.field === (c.sortField || c.data.name)) : null);
              const width = () => widthOf(c);
              const canResize = () => !!(c.resizable && props.onResize);
              const canReorder = () => reorderable().includes(c.data.name);

              return (
                <TableCell
                  {...rest}
                  aria-sort={sorted() ? (sorted().dir === "desc" ? "descending" : "ascending") : undefined}
                  draggable={canReorder() ? "true" : undefined}
                  onDragStart={(e) => {
                    if (!canReorder()) return;
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", c.data.name);
                    setDragging(c.data.name);
                  }}
                  onDragOver={(e) => {
                    if (!dragging() || !canReorder()) return;
                    e.preventDefault();
                    setOver(c.data.name);
                  }}
                  onDragLeave={() => over() === c.data.name && setOver(null)}
                  onDrop={(e) => {
                    if (!dragging() || !canReorder()) return;
                    e.preventDefault();
                    const from = dragging();
                    setDragging(null);
                    setOver(null);
                    if (from !== c.data.name) props.onReorder(from, c.data.name);
                  }}
                  onDragEnd={() => { setDragging(null); setOver(null); }}
                  class={cn(
                    cls,
                    canResize() && "relative",
                    canReorder() && "cursor-grab active:cursor-grabbing",
                    dragging() === c.data.name && "opacity-60",
                    over() === c.data.name && dragging() !== c.data.name && "bg-muted",
                    width() && "truncate",
                  )}
                  style={width() ? { ...style, ...widthStyle(width()) } : style}
                >
                  <HeadLabel col={c} sort={table?.sort || []} toggleSort={table?.toggleSort} />
                  <Show when={canResize()}>
                    <ResizeHandle columnKey={keyOf(c)} onLive={setLiveWidth} onResize={props.onResize} />
                  </Show>
                </TableCell>
              );
            }}
          </For>
        </TableRow>
      </TableHeader>
      <TableBody>
        <Show
          when={rows().length > 0}
          fallback={
            <TableRow>
              <TableCell colspan={columns().length + 2}><EmptyTable /></TableCell>
            </TableRow>
          }
        >
          <For each={rows()}>
            {(row, index) => (
              <Show
                when={!props.rowTemplate}
                fallback={<Dynamic component={props.rowTemplate} row={row} index={index()} columns={columns()} />}
              >
                <TableRow class="group p-0 m-0 hover:bg-muted/40">
                  <For each={columns()}>
                    {(col) => {
                      const { rest, cls, style } = cellPropsOf(col.cellProps);
                      const width = () => widthOf(col);
                      return (
                        <TableCell
                          {...rest}
                          class={cn("align-middle", cls, width() && "truncate")}
                          style={width() ? { ...style, ...widthStyle(width()) } : style}
                        >
                          {col.render ? col.render(row, index()) : (row.__titles__?.[col.data.name] ?? row[col.data.name])}
                        </TableCell>
                      );
                    }}
                  </For>
                </TableRow>
              </Show>
            )}
          </For>
        </Show>
      </TableBody>
      <TableFooter>
        <Show when={totals()}>
          <TableRow title={__("Sum of every record these filters match")}>
            <For each={columns()}>
              {(col, index) => (
                <TableCell class="py-2 align-middle font-semibold tabular-nums">
                  {index() === totalLabelAt() ? __("Total") : totalText(col)}
                </TableCell>
              )}
            </For>
          </TableRow>
        </Show>
        <TableRow>{props.footer as JSX.Element}</TableRow>
      </TableFooter>
    </Table>
  );
}
