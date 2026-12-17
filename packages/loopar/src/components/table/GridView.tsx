import { useWorkspace } from "@workspace/workspace-context";
import { createMemo, For, Show } from "solid-js";
import { Pagination } from "@pagination";
import loopar from "loopar";
import { Link } from "@link";
import { Checkbox } from "@cn/components/ui/checkbox";
import { Card } from "@cn/components/ui/card";
import { cn } from "@cn/lib/utils";
import { DynamicIcon } from "@icon-input";
import { CheckIcon } from "@@tools/icons";

import { useTable } from "./table-context";
import { recordLink } from "./record-link.ts";
import { titleFieldsOf } from "./list-columns.ts";
import { resolveListColumns } from "@global/list-settings";
import { useViewOptions } from "@loopar/document";
import { TableSearch } from "./TableSearch";
import { ListFilters } from "./ListFilters.tsx";
import { EmptyTable } from "./EmptyTable";
import { DropdownListGridActions } from "./DropdownListGridActions";
import { RowMenu } from "./RowMenu.tsx";
import { __ } from "@global/i18n";

const MAX_DETAILS = 4;

const isEmpty = (v?) => v === null || v === undefined || v === "";

/** Compact, type-aware rendering of a list column value inside a card. */
function DetailValue(props: { col: any; value: any }) {
  return (
    <>{(() => {
      if ([SWITCH, CHECKBOX].includes(props.col.element)) {
        return loopar.utils.trueValue(props.value)
          ? <CheckIcon class="h-3.5 w-3.5 text-emerald-500" aria-label={__("Yes")} />
          : <span class="text-muted-foreground" aria-label={__("No")}>—</span>;
      }
      if (props.col.element === ICON_INPUT) {
        return isEmpty(props.value) ? <span class="text-muted-foreground">—</span> : <DynamicIcon class="h-4 w-4" icon={{ value: props.value }} />;
      }
      if (isEmpty(props.value)) return <span class="text-muted-foreground">—</span>;
      return <span class="truncate" title={String(props.value)}>{String(props.value)}</span>;
    })()}</>
  );
}

/** Default card used when the view doesn't provide its own `gridTemplate`. */
function GridCard(props: Record<string, any>) {
  // openRecords:false: the card doesn't open the record (no link, no row menu).
  const options = useViewOptions();
  const opens = () => options.openRecords !== false;
  const row = props.row;
  const title = () => props.titleFields.map((f) => row.__titles__?.[f] ?? row[f]).filter((v) => !isEmpty(v)).join(" ") || row.name;
  const showName = () => props.nameVisible && String(title()).toLowerCase() !== String(row.name).toLowerCase();
  const icon = () => (props.iconCol ? row[props.iconCol.data.name] : null);
  const tag = row.type || row.module;

  return (
    <Card
      class={cn(
        "group relative flex h-full min-w-0 flex-col p-4 transition-colors hover:border-foreground/20",
        props.selected && "border-primary/60 ring-1 ring-primary/40"
      )}
    >
      <div class="flex items-start gap-3">
        <div
          class="relative flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg text-white ring-1 ring-inset ring-white/10"
          style={{ "background-color": loopar.bgColor(row.name) }}
        >
          <Show when={icon()} fallback={<span class="text-base font-semibold">{loopar.utils.avatar(String(title()))}</span>}>
            <DynamicIcon class="h-5 w-5" icon={{ value: icon() }} />
          </Show>
          {/* Selection checkbox sits on the avatar: visible on hover, when selected, or on touch devices. */}
          <Show when={props.onSelect}>
            <span
              class={cn(
                "absolute -left-1.5 -top-1.5 rounded bg-card transition-opacity",
                props.selected ? "opacity-100" : "[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 focus-within:opacity-100"
              )}
            >
              <Checkbox class="h-4 w-4" checked={props.selected} onCheckedChange={props.onSelect} aria-label={`Select ${row.name}`} />
            </span>
          </Show>
        </div>

        <div class="min-w-0 flex-1">
          <Show when={opens()} fallback={<span class="block truncate font-medium leading-tight text-foreground">{title()}</span>}>
            <Link
              to={recordLink(props.Entity, row.name, row, { portal: props.portal })}
              renderOnRestrict={true}
              bare
              class="block truncate font-medium leading-tight text-foreground hover:underline"
            >
              {title()}
            </Link>
          </Show>
          <div class="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
            <Show when={showName()}><span class="truncate font-mono">{row.name}</span></Show>
            <Show when={showName() && tag}><span class="text-border">•</span></Show>
            <Show when={tag}><span class="truncate">{tag}</span></Show>
          </div>
        </div>

        <Show when={opens()}>
          <div class="-mr-2 -mt-1 flex-shrink-0">
            <RowMenu row={row} Entity={props.Entity} onDelete={props.onDelete} />
          </div>
        </Show>
      </div>

      <Show when={props.detailCols.length > 0}>
        <dl class="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 border-t border-border/60 pt-3 text-xs">
          <For each={props.detailCols}>
            {(col) => (
              <>
                <dt class="truncate text-muted-foreground">{col.data.label || col.data.name}</dt>
                <dd class="flex min-w-0 items-center text-foreground/90">
                  <DetailValue col={col} value={row.__titles__?.[col.data.name] ?? row[col.data.name]} />
                </dd>
              </>
            )}
          </For>
        </dl>
      </Show>
    </Card>
  );
}

export function GridView(props?) {
  const table = useTable();
  const options = useViewOptions();
  const workspace = useWorkspace();
  const portal = () => workspace.workspace === "portal";

  const rows = () => props.rows || table.rows || [];
  const Entity = () => table.Document?.Entity || {};
  const gridMinWidth = () => options.gridMinWidth || "22rem";

  // Same columns, in the same order, as the list view (in_list_view + list_order).
  // The title is the entity's title_fields or, without them, the first column;
  // the name shows under it only while `name` is a list column. Icon fields feed the avatar.
  const layout = createMemo(() => {
    const declared = titleFieldsOf(Entity());
    if (options.gridTemplate) return { titleFields: declared, nameVisible: true, detailCols: [], iconCol: null };
    const visible = resolveListColumns(table.baseColumns(), table.listSettings);
    const cols = visible.filter((col) => col.data.name !== "name");
    const iconCol = cols.find((col) => col.element === ICON_INPUT) || null;
    const first = visible.find((col) => col !== iconCol && ![SWITCH, CHECKBOX].includes(col.element));
    const titleFields = declared.length ? declared : (first ? [first.data.name] : []);
    return {
      titleFields,
      nameVisible: visible.some((col) => col.data.name === "name"),
      iconCol,
      detailCols: cols.filter((col) => col !== iconCol && !titleFields.includes(col.data.name)).slice(0, MAX_DETAILS),
    };
  });

  const defaultAction = (row?) => {
    if (["Entity", "Builder", "Contact Form Builder"].includes(row.type || "")) return row.is_single ? "update" : "list";
    if (["Page Builder", "View Builder", "Desk Page Builder"].includes(row.type)) return "view";
    return "";
  };

  const showToolbar = () => options.hasSelectAll !== false || options.hasSearchForm !== false;

  // `Document.__GROUPS__ = { field, groups: [{ value, title, icon }] }` splits
  // the cards into titled sections (rows of an unknown group go last).
  const sections = createMemo(() => {
    const list = rows();
    const grouping = table.Document?.__GROUPS__;
    if (!list.length) return [];
    if (!grouping?.field || !grouping.groups?.length) return [{ key: "all", title: "", rows: list }];

    const known = new Set(grouping.groups.map((g) => String(g.value)));
    const out = grouping.groups.map((g) => ({
      key: String(g.value),
      title: g.title,
      icon: g.icon,
      rows: list.filter((row) => String(row[grouping.field]) === String(g.value)),
    }));
    const rest = list.filter((row) => !known.has(String(row[grouping.field])));
    if (rest.length) out.push({ key: "__rest__", title: "Other", rows: rest });
    return out.filter((s) => s.rows.length);
  });

  const gridStyle = () => ({ "grid-template-columns": `repeat(auto-fill, minmax(min(100%, ${gridMinWidth()}), 1fr))` });

  const renderCard = (row?) => (
    <Show
      when={!options.gridTemplate}
      fallback={<>{options.gridTemplate?.(row, defaultAction(row))}</>}
    >
      <GridCard
        row={row}
        Entity={Entity()}
        titleFields={layout().titleFields}
        nameVisible={layout().nameVisible}
        detailCols={layout().detailCols}
        iconCol={layout().iconCol}
        selected={table.selectedRows.includes(row.name)}
        onSelect={options.hasSelectAll !== false ? (checked) => table.selectRow(row, checked) : null}
        portal={portal()}
        onDelete={(r) => table.deleteRow(r, true)}
      />
    </Show>
  );

  return (
    <>
      <Show when={showToolbar()}>
        <div class="mb-4 flex items-start gap-2">
          <Show when={options.hasSelectAll !== false}><DropdownListGridActions deleteOnServer={true} /></Show>
          <Show when={options.hasSearchForm !== false}>
            <div class="min-w-0 flex-1">
              <TableSearch onChange={table.search} />
            </div>
            <ListFilters />
          </Show>
        </div>
      </Show>
      <Show
        when={sections().length}
        fallback={<div class="flex w-full items-center justify-center p-4"><EmptyTable /></div>}
      >
        <For each={sections()}>
          {(section) => (
            <section class="mb-6 last:mb-0">
              <Show when={section.title}>
                <h3 class="mb-3 flex items-center gap-2 border-b border-border/60 pb-2 text-sm font-semibold text-foreground">
                  <Show when={section.icon}><DynamicIcon class="h-4 w-4 text-muted-foreground" icon={section.icon} /></Show>
                  {__(section.title)}
                  <span class="rounded-full bg-muted px-1.5 text-xs font-normal tabular-nums text-muted-foreground">{section.rows.length}</span>
                </h3>
              </Show>
              <div class="grid gap-4" style={gridStyle()}>
                <For each={section.rows}>{(row) => renderCard(row)}</For>
              </div>
            </section>
          )}
        </For>
      </Show>
      <div class="mt-3">
        <Pagination />
        {props.footer}
      </div>
    </>
  );
}
