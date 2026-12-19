import { useMemo, useRef, useState } from "react";
import { useTable } from "./table-context";

import {
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
  TableFooter,
} from "@cn/components/ui/table";
import { DragGroup, useDraggable, useSortableList } from "@@tools/dnd/drag";

import { EmptyTable } from "./EmptyTable";
import { __ } from "@global/i18n";
import { cn } from "@cn/lib/utils";
import { ArrowDownIcon, ArrowUpIcon, ChevronsUpDownIcon } from "lucide-react";
import { formatNumber, formatCurrency } from "@global/format";

const MIN_COLUMN_WIDTH = 60;

// A column with a width keeps it: longer content is cut, not wrapped.
const widthStyle = (width?) => (width ? { width, minWidth: width, maxWidth: width } : undefined);

/**
 * Header label. Sortable columns (server lists) toggle the list order: each
 * click cycles the column (ascending → descending → off) within the current
 * sort, shift+click sorts by it alone. With several criteria each shows its
 * position.
 */
function HeadLabel({ col, sort, toggleSort }: Record<string, any>) {
  const { data } = col;
  const label = typeof data.label === "function" ? data.label() : (data.label || "");
  const field = col.sortField || data.name;
  if (!col.sortable || !toggleSort) return label;

  const index = sort.findIndex((s) => s.field === field);
  const active = index >= 0;
  const SortIcon = !active ? ChevronsUpDownIcon : sort[index].dir === "desc" ? ArrowDownIcon : ArrowUpIcon;

  return (
    <button
      type="button"
      onClick={(e) => toggleSort(field, e.shiftKey)}
      title={__("Click to add to the sort, again to reverse or remove it. Shift+click to sort by this column only.")}
      className={cn("group/sort inline-flex max-w-full items-center gap-1 hover:text-foreground", active && "text-foreground")}
    >
      <span className="truncate">{label}</span>
      <SortIcon className={cn("h-3.5 w-3.5 shrink-0", !active && "opacity-0 group-hover/sort:opacity-60")} />
      {active && sort.length > 1 && <span className="text-xs tabular-nums leading-none">{index + 1}</span>}
    </button>
  );
}

/** Right edge of a header cell: drag to resize the column, double click to go back to its natural width. */
function ResizeHandle({ columnKey, onLive, onResize }: Record<string, any>) {
  const drag = useRef(null);

  const widthAt = (e?) => Math.max(MIN_COLUMN_WIDTH, Math.round(drag.current.width + e.clientX - drag.current.x));

  return (
    <span
      role="separator"
      aria-orientation="vertical"
      className="absolute right-0 top-0 z-10 h-full w-1.5 cursor-col-resize touch-none select-none hover:bg-primary/50 active:bg-primary"
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={() => onResize(columnKey, null)}
      onPointerDown={(e) => {
        // Not a column drag (reorder) nor a sort click.
        e.preventDefault();
        e.stopPropagation();
        drag.current = { x: e.clientX, width: e.currentTarget.parentElement.getBoundingClientRect().width, moved: false };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!drag.current) return;
        drag.current.moved = true;
        onLive({ key: columnKey, width: widthAt(e) });
      }}
      onPointerUp={(e) => {
        if (!drag.current) return;
        const { moved } = drag.current;
        const width = widthAt(e);
        drag.current = null;
        onLive(null);
        if (moved) onResize(columnKey, width);
      }}
    />
  );
}

const COLUMNS_LIST = "columns";

/** The header row, where columns are dragged sideways to reorder them. */
function SortableHeadRow(props: Record<string, any>) {
  const list = useSortableList(COLUMNS_LIST, { axis: "x" });
  return <TableRow ref={list.ref} {...props} />;
}

/** Header cell that can be dragged sideways to reorder its column (a short move still clicks: sort). */
function SortableHeadCell({ id, className, style, ...props }: Record<string, any>) {
  const { ref, handleProps } = useDraggable(id, { list: COLUMNS_LIST });

  return (
    <TableCell
      ref={ref}
      {...props}
      onPointerDown={handleProps.onPointerDown}
      className={className}
      style={{ ...style, touchAction: "manipulation" }}
    />
  );
}

/**
 * Columns: `{ data: { name, label }, render, headProps, cellProps }` plus, for
 * server lists, `sortable` (`sortField`), `width` (px, stored under `widthKey`
 * or the name), `resizable` and `reorderable`. `onResize(key, width | null)`
 * and `onReorder(fromName, toName)` enable resizing and drag-reordering.
 * `totals` (`{ field: sum }`, server lists) adds a row with the sum of those
 * columns over every record the list's filters match, not just this page.
 */
export function SimpleTable(props?) {
  const {baseColumns, tableId, sort, toggleSort} = useTable();
  const rows = props.rows || useTable().rows || [];
  const { onResize, onReorder } = props;

  const mappedColumns = useMemo(() => {
    return props.columns || baseColumns;
  }, [baseColumns, props.columns]);

  const availableColumns = useMemo(() => {
    return mappedColumns
  }, [mappedColumns]);

  // Width of the column being resized, while the pointer is down.
  const [liveWidth, setLiveWidth] = useState(null);
  const keyOf = (col?) => col.widthKey || col.data?.name;
  const widthOf = (col?) => (liveWidth && liveWidth.key === keyOf(col) ? liveWidth.width : col.width);

  const reorderable = onReorder ? availableColumns.filter((c) => c.reorderable && c.data?.label).map((c) => c.data.name) : [];

  const renderRows = () =>
    rows.map((row, index) => {
      if(props.rowTemplate){
        const RowTemplate = props.rowTemplate
        return (
          <RowTemplate
            key={`${tableId}-${row.name}-${index}`}
            row={row}
            index={index}
            columns={availableColumns}
          />
        )
      } 
      return (
        <TableRow key={`${tableId}-${row.name}-${index}`} className="group p-0 m-0 hover:bg-muted/40">
          {
            availableColumns.map((col) => {
              const cellProps: Record<string, any> = col.cellProps || {};
              const { data } = col;
              const width = widthOf(col);

              return (
                <TableCell
                  key={`${data.name}_${index}`}
                  {...cellProps}
                  className={cn("align-middle", cellProps.className, width && "truncate")}
                  style={width ? { ...cellProps.style, ...widthStyle(width) } : cellProps.style}
                >
                  {col.render ? col.render(row, index) : (row.__titles__?.[data.name] ?? row[data.name])}
                </TableCell>
              );
            })
          }
        </TableRow>
      )
    });
  
  const rowsCount = rows.length;

  // Totals row: a cell per body column; "Total" sits in the first one with text.
  const totals = props.totals && rowsCount > 0 && availableColumns.some((c) => props.totals[c.data?.name] != null) ? props.totals : null;
  const totalLabelAt = totals ? availableColumns.findIndex((c) => !["selector", "actions"].includes(c.data?.name) && totals[c.data?.name] == null) : -1;
  const totalText = (col?) => {
    const value = totals[col.data?.name];
    if (value === null || value === undefined) return null;
    return col.data?.format === "currency" ? formatCurrency(value) : formatNumber(value);
  };

  const HeadRow = onReorder ? SortableHeadRow : TableRow;

  const table = (
    <Table 
      aria-label={__("sticky table")} 
      className="w-full overflow-hidden"
    >
      <TableHeader className="bg-muted/40">
        <HeadRow className="[&>td]:h-10 [&>td]:py-2 [&>td]:text-sm [&>td]:font-medium [&>td]:text-muted-foreground">
          {availableColumns.filter(c => c.data?.label).map((c) => {
            const { data, headProps = {} } = c;
            const sortField = c.sortField || data.name;
            const sorted = c.sortable && toggleSort ? sort.find((s) => s.field === sortField) : null;
            const width = widthOf(c);
            const canResize = !!(c.resizable && onResize);
            const canReorder = reorderable.includes(data.name);
            const Cell = canReorder ? SortableHeadCell : TableCell;

            return (
              <Cell
                key={data.name}
                {...(canReorder ? { id: data.name } : {})}
                aria-sort={sorted ? (sorted.dir === "desc" ? "descending" : "ascending") : undefined}
                {...headProps}
                className={cn(headProps.className, canResize && "relative", canReorder && "cursor-grab active:cursor-grabbing", width && "truncate")}
                style={width ? { ...headProps.style, ...widthStyle(width) } : headProps.style}
              >
                <HeadLabel col={c} sort={sort || []} toggleSort={toggleSort} />
                {canResize && <ResizeHandle columnKey={keyOf(c)} onLive={setLiveWidth} onResize={onResize} />}
              </Cell>
            );
          })}
        </HeadRow>
      </TableHeader>
      <TableBody>
        {rowsCount === 0 ? (
          <TableRow>
            <TableCell colSpan={availableColumns.length + 2}>
              <EmptyTable/>
            </TableCell>
          </TableRow>
        ) : (
          renderRows()
        )}
      </TableBody>
      <TableFooter>
        {totals && (
          <TableRow title={__("Sum of every record these filters match")}>
            {availableColumns.map((col, index) => (
              <TableCell key={col.data?.name || index} className="py-2 align-middle font-semibold tabular-nums">
                {index === totalLabelAt ? __("Total") : totalText(col)}
              </TableCell>
            ))}
          </TableRow>
        )}
        <TableRow>
          {props.footer}
        </TableRow>
      </TableFooter>
    </Table>
  );

  if (!onReorder) return table;

  return (
    <DragGroup
      onDrop={({ active, list }) => {
        // `list.index` is the column's new place: the column now there moves aside.
        const to = list ? reorderable[list.index] : null;
        if (to && to !== active.id) onReorder(active.id, to);
      }}
    >
      {table}
    </DragGroup>
  );
}
