import { useWorkspace } from "@workspace/workspace-context";
import { parseOptionLines } from "@global/select-options";
import { multipleValues } from "@global/element-definition";
import { isVirtualField } from "@global/formula";
import loopar from "loopar";
import {Link} from "@link";
import { useTable } from "./table-context"
import { recordLink } from "./record-link.ts"
import { titleFieldsOf } from "./list-columns.ts"
import { resolveListColumns, TITLE_COLUMN } from "@global/list-settings";
import { ListColumnsMenu } from "./ListColumnsMenu.tsx";
import { ListFilters } from "./ListFilters.tsx";
import { useViewOptions } from "@loopar/document";
import BaseTable from "./BaseTable.tsx"
import { createMemo, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import {DynamicIcon} from "@icon-input";

import { CheckIcon } from "@@tools/icons";
import { TableSearch } from "./TableSearch";
import { RowMenu } from "./RowMenu.tsx";
import { cn } from "@cn/lib/utils";
import { DropdownListGridActions } from "./DropdownListGridActions";
import { __ } from "@global/i18n";
import { formatDate, formatDateTime, formatCurrency } from "@global/format";

/** The record's link, or the same content as plain text when rows don't open records. */
const RecordLink = (props: { opens: boolean; to: string; class?: string; children?: JSX.Element }) => (
  <Show when={props.opens} fallback={<span class={cn(props.class, "cursor-default hover:no-underline")}>{props.children}</span>}>
    <Link to={props.to} renderOnRestrict={true} class={props.class}>{props.children}</Link>
  </Show>
);

export function ListGrid(props?) {
  const options = useViewOptions();
  // openRecords:false: rows show, but don't open the record (no link, no row menu).
  const opens = () => options.openRecords !== false;
  // The select-all menu sits in the toolbar, next to the search (as in the grid view).
  const inToolbar = () => options.hasSelectAll !== false;
  const table = useTable();
  const workspace = useWorkspace();
  const portal = () => workspace.workspace === "portal";

  const customMappedColumns = createMemo(() => {
    const { baseColumns, Document, selectorCol, deleteRow, listSettings } = table;
    const columns = options.columns;
    const Entity = Document.Entity;
    const titleFields = titleFieldsOf(Entity);
    // The user's columns: order, hidden and extra ones (global/list-settings.ts).
    const visible = resolveListColumns(baseColumns(), listSettings);
    const widths: Record<string, any> = listSettings?.widths || {};
    const nameVisible = visible.some((col) => col.data.name === "name");

    // Type-aware rendering; stored columns sort (virtual ones have no column).
    const decorate = (source?) => {
      const name = source.data.name;
      const col = { ...source, sortable: !isVirtualField(source.data), resizable: true, reorderable: true, width: widths[name] };

      if ([SWITCH, CHECKBOX].includes(col.element)) {
        col.headProps = { class: "text-center" };
        col.render = (row) => (
          <div class="flex justify-center">
            <Show when={loopar.utils.trueValue(row[name])} fallback={<span class="text-muted-foreground" aria-label={__("No")}>—</span>}>
              <CheckIcon class="h-4 w-4 text-green-500" aria-label={__("Yes")} />
            </Show>
          </div>
        );
      }

      // Dates, money and choices in the user's regional format / language.
      if (col.element === "date") col.render ??= (row) => formatDate(row[name], "short");
      if (col.element === "date_time") col.render ??= (row) => formatDateTime(row[name], "short");
      if (col.element === "currency" || col.data.format === "currency") col.render ??= (row) => formatCurrency(row[name], row.currency || null);
      if (["select", "radio_group"].includes(col.element) && typeof col.data.options === "string") {
        const labels = Object.fromEntries(parseOptionLines(col.data.options).map((o) => [o.value, o.label]));
        const multiple = [1, "1", true, "true"].includes(col.data.multiple);
        col.render ??= (row) => multiple
          ? multipleValues(row[name]).map((v) => __(labels[v] ?? v)).join(", ")
          : __(labels[row[name]] ?? row[name]);
      }

      return col;
    };

    if (columns) {
      // View-defined columns: the view lays them out (and links its own rows).
      const customCols = columns(visible.filter((col) => col.data.name !== "name").map(decorate));
      return [
        ...(inToolbar() ? [selectorCol({deleteOnServer: true, header: false})] : []),
        ...customCols
      ];
    }

    const withCellProps = (col?) => {
      if (col.element === ICON_INPUT) {
        return { ...col, render: (row?) => <DynamicIcon class="w-7 h-7" icon={{ value: row[col.data.name] }} /> };
      }
      return col.cellProps ? col : { ...col, cellProps: { class: "align-middle py-2" } };
    };

    const linkClass = "flex min-w-0 flex-col items-start justify-center gap-0 p-0 leading-tight hover:underline";
    let primary, rest;

    if (titleFields.length) {
      // Title column: the record's title (title_fields), with its name below
      // while `name` is a list column. Sorts by the first title field.
      const firstTitle = baseColumns().find((col) => col.data?.name === titleFields[0]);
      rest = visible.filter((col) => col.data.name !== "name" && !titleFields.includes(col.data.name)).map(decorate);
      primary = {
        data: { name: "__title__", label: firstTitle?.data?.label || "Name" },
        sortable: true,
        sortField: titleFields[0],
        // Always first: it can be resized, not moved.
        resizable: true,
        widthKey: TITLE_COLUMN,
        width: widths[TITLE_COLUMN],
        cellProps: { class: "py-2" },
        render: (row?) => {
          // `__titles__`: titles of linked records, sent by the list (BaseDocument.getList).
          const title = titleFields.map((field) => row.__titles__?.[field] ?? row[field]).filter(Boolean).join(" ") || row.name;
          const showName = nameVisible && String(title).toLowerCase() !== String(row.name).toLowerCase();

          return (
            <RecordLink opens={opens()} to={recordLink(Entity, row.name, row, { portal: portal() })} class={linkClass}>
              <span class="truncate font-medium text-foreground">{title}</span>
              <Show when={showName}><span class="truncate text-xs text-muted-foreground">{row.name}</span></Show>
            </RecordLink>
          );
        }
      };
    } else {
      // No title: the first list column opens the record. `name` is a column
      // like any other (shown only while it is in the list view).
      const cols = visible.length ? visible.map(decorate) : [{ data: { name: "name", label: "Name" }, sortable: true, resizable: true, width: widths.name }];
      const first = cols[0];
      rest = cols.slice(1);
      primary = {
        ...first,
        cellProps: { class: "py-2" },
        render: (row?) => {
          const content = first.render ? first.render(row) : (row.__titles__?.[first.data.name] ?? row[first.data.name]);
          const empty = content === null || content === undefined || content === "";

          return (
            <RecordLink opens={opens()} to={recordLink(Entity, row.name, row, { portal: portal() })} class={linkClass}>
              <span class="truncate font-medium text-foreground">{empty ? row.name : content}</span>
            </RecordLink>
          );
        }
      };
    }

    return [
      // No selection without the select-all menu (its bulk actions): e.g. the portal.
      ...(inToolbar() ? [selectorCol({deleteOnServer: true, colSpan: 1, header: false})] : []),
      primary,
      ...rest.map(withCellProps),
      ...(!opens() ? [] : [{
        data: {
          name: "actions",
          label: () => <span class="sr-only">{__("Actions")}</span>,
        },
        headProps: { class: "w-14 p-2" },
        cellProps: { class: "w-14 py-1 pr-2 text-right align-middle" },
        render: (row?) => <RowMenu row={row} Entity={Entity} onDelete={(r) => deleteRow(r, true)} />,
      }]),
    ];
  });

  // Runtime column changes, saved per user. Views with their own `columns` lay them out themselves.
  const customizable = () => !options.columns && !!table.saveListSettings && options.hasListSettings !== false;

  const resizeColumn = (key?, width?) => {
    const widths = { ...table.listSettings.widths };
    width ? (widths[key] = width) : delete widths[key];
    table.saveListSettings({ widths });
  };

  const reorderColumn = (from?, to?) => {
    const order = resolveListColumns(table.baseColumns(), table.listSettings).map((col) => col.data.name);
    const fromIndex = order.indexOf(from), toIndex = order.indexOf(to);
    if (fromIndex < 0 || toIndex < 0) return;
    order.splice(toIndex, 0, order.splice(fromIndex, 1)[0]);
    table.saveListSettings({ order });
  };

  return (
    <>
      <div class="flex items-start gap-2">
        <Show when={inToolbar()}><DropdownListGridActions deleteOnServer={true} /></Show>
        <div class="min-w-0 flex-1">
          <TableSearch onChange={table.search} />
        </div>
        <ListFilters />
        <Show when={customizable()}><ListColumnsMenu /></Show>
      </div>
      <BaseTable
        {...props}
        totals={table.Document.totals}
        hasPagination={props.hasPagination !== false}
        columns={customMappedColumns()}
        onResize={customizable() ? resizeColumn : undefined}
        onReorder={customizable() ? reorderColumn : undefined}
      />
    </>
  );
}