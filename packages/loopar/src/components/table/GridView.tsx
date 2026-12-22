import { useWorkspace } from "@workspace/workspace-context";
import { Fragment, useMemo } from "react";
import { Pagination } from "@pagination";
import loopar from "loopar";
import { Link } from "@link";
import { Checkbox } from "@cn/components/ui/checkbox";
import { Card } from "@cn/components/ui/card";
import { cn } from "@cn/lib/utils";
import { DynamicIcon } from "@icon-input";
import { CheckIcon, ChevronDownIcon } from "lucide-react";

import { useTable } from "./table-context";
import { recordLink } from "./record-link.ts";
import { titleFieldsOf } from "./list-columns.ts";
import { resolveListColumns } from "@global/list-settings";
import { useViewOptions } from "@loopar/document";
import { TableSearch } from "./TableSearch";
import { ListFilters } from "./ListFilters.tsx";
import { EmptyTable } from "./EmptyTable";
import { SectionCards } from "./SectionCards.tsx";
import { DropdownListGridActions } from "./DropdownListGridActions";
import { RowMenu } from "./RowMenu.tsx";
import { __ } from "@global/i18n";

const MAX_DETAILS = 4;

const isEmpty = (v?) => v === null || v === undefined || v === "";

/** Compact, type-aware rendering of a list column value inside a card. */
function DetailValue({ col, value }: Record<string, any>) {
  if ([SWITCH, CHECKBOX].includes(col.element)) {
    return loopar.utils.trueValue(value)
      ? <CheckIcon className="h-3.5 w-3.5 text-emerald-500" aria-label={__("Yes")} />
      : <span className="text-muted-foreground" aria-label={__("No")}>—</span>;
  }
  if (col.element === ICON_INPUT) {
    return isEmpty(value) ? <span className="text-muted-foreground">—</span> : <DynamicIcon className="h-4 w-4" icon={{ value }} />;
  }
  if (isEmpty(value)) return <span className="text-muted-foreground">—</span>;
  return <span className="truncate" title={String(value)}>{String(value)}</span>;
}

/** Default card used when the view doesn't provide its own `gridTemplate`. */
function GridCard({ row, titleFields, nameVisible, detailCols, iconCol, selected, onSelect, Entity, onDelete, portal = false }: Record<string, any>) {
  // openRecords:false: the card doesn't open the record (no link, no row menu).
  const opens = useViewOptions().openRecords !== false;
  const title = titleFields.map((f) => row.__titles__?.[f] ?? row[f]).filter((v) => !isEmpty(v)).join(" ") || row.name;
  const showName = nameVisible && String(title).toLowerCase() !== String(row.name).toLowerCase();
  const icon = iconCol ? row[iconCol.data.name] : null;
  const tag = row.type || row.module;

  return (
    <Card
      className={cn(
        "group relative flex h-full min-w-0 flex-col p-4 transition-colors hover:border-foreground/20",
        selected && "border-primary/60 ring-1 ring-primary/40"
      )}
    >
      <div className="flex items-start gap-3">
        <div
          className="relative flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg text-white ring-1 ring-inset ring-white/10"
          style={{ backgroundColor: loopar.bgColor(row.name) }}
        >
          {icon
            ? <DynamicIcon className="h-5 w-5" icon={{ value: icon }} />
            : <span className="text-base font-semibold">{loopar.utils.avatar(String(title))}</span>}
          {/* Selection checkbox sits on the avatar: visible on hover, when selected, or on touch devices. */}
          {onSelect && <span
            className={cn(
              "absolute -left-1.5 -top-1.5 rounded bg-card transition-opacity",
              selected ? "opacity-100" : "[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 focus-within:opacity-100"
            )}
          >
            <Checkbox className="h-4 w-4" checked={selected} onCheckedChange={onSelect} aria-label={`Select ${row.name}`} />
          </span>}
        </div>

        <div className="min-w-0 flex-1">
          {opens ? (
            <Link
              to={recordLink(Entity, row.name, row, { portal })}
              renderOnRestrict={true}
              bare
              className="block truncate font-medium leading-tight text-foreground hover:underline"
            >
              {title}
            </Link>
          ) : (
            <span className="block truncate font-medium leading-tight text-foreground">{title}</span>
          )}
          <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
            {showName && <span className="truncate font-mono">{row.name}</span>}
            {showName && tag && <span className="text-border">•</span>}
            {tag && <span className="truncate">{tag}</span>}
          </div>
        </div>

        {opens && (
          <div className="-mr-2 -mt-1 flex-shrink-0">
            <RowMenu row={row} Entity={Entity} onDelete={onDelete} />
          </div>
        )}
      </div>

      {detailCols.length > 0 && (
        <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 border-t border-border/60 pt-3 text-xs">
          {detailCols.map((col) => (
            <Fragment key={col.data.name}>
              <dt className="truncate text-muted-foreground">{col.data.label || col.data.name}</dt>
              <dd className="flex min-w-0 items-center text-foreground/90">
                <DetailValue col={col} value={row.__titles__?.[col.data.name] ?? row[col.data.name]} />
              </dd>
            </Fragment>
          ))}
        </dl>
      )}
    </Card>
  );
}

export function GridView(props?) {
  const {
    selectedRows,
    selectRow,
    search,
    deleteRow,
    baseColumns,
    Document,
    listSettings,
  } = useTable();

  const { hasSearchForm, hasSelectAll, hasListFilters, gridTemplate, gridMinWidth = "22rem", sectionCards } = useViewOptions();
  const portal = useWorkspace().workspace === "portal";

  const rows = props.rows || useTable().rows || [];
  const Entity: Record<string, any> = Document?.Entity || {};

  // Same columns, in the same order, as the list view (in_list_view + list_order).
  // The title is the entity's title_fields or, without them, the first column;
  // the name shows under it only while `name` is a list column. Icon fields feed the avatar.
  const { titleFields, nameVisible, detailCols, iconCol } = useMemo(() => {
    const declared = titleFieldsOf(Entity);
    if (gridTemplate) return { titleFields: declared, nameVisible: true, detailCols: [], iconCol: null };
    const visible = resolveListColumns(baseColumns(), listSettings);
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
  }, [baseColumns, Entity.title_fields, gridTemplate, listSettings]);

  const defaultAction = (row?) => {
    if (["Entity", "Builder", "Contact Form Builder"].includes(row.type || "")) {
      return row.is_single ? "update" : "list";
    }
    if (["Page Builder", "View Builder", "Dashboard Builder"].includes(row.type)) return "view";
    return "";
  };

  const showToolbar = hasSelectAll !== false || hasSearchForm !== false;

  // `Document.__GROUPS__ = { field, groups: [{ value, title, icon, collapsed }] }`
  // splits the cards into titled sections (rows of an unknown group go last);
  // a `collapsed` one starts folded. With the `sectionCards` option each section
  // is one card (SectionCards) and `gridTemplate` draws its rows.
  const grouping = Document?.__GROUPS__;
  const sections = useMemo(() => {
    if (!rows.length) return [];
    if (!grouping?.field || !grouping.groups?.length) return [{ key: "all", title: "", rows }];

    const known = new Set(grouping.groups.map((g) => String(g.value)));
    const list = grouping.groups.map((g) => ({
      key: String(g.value),
      title: g.title,
      icon: g.icon,
      aside: !!g.aside,
      collapsed: !!g.collapsed && !!g.title,
      rows: rows.filter((row) => String(row[grouping.field]) === String(g.value)),
    }));
    const rest = rows.filter((row) => !known.has(String(row[grouping.field])));
    if (rest.length) list.push({ key: "__rest__", title: "Other", rows: rest });
    return list.filter((s) => s.rows.length);
  }, [rows, grouping]);

  const gridStyle = { gridTemplateColumns: `repeat(auto-fill, minmax(min(100%, ${gridMinWidth}), 1fr))` };

  const renderCard = (row?) => (
    gridTemplate ? (
      <Fragment key={`${row.type || ""}:${row.name}`}>{gridTemplate(row, defaultAction(row))}</Fragment>
    ) : (
      <GridCard
        key={row.name}
        row={row}
        Entity={Entity}
        titleFields={titleFields}
        nameVisible={nameVisible}
        detailCols={detailCols}
        iconCol={iconCol}
        selected={selectedRows.includes(row.name)}
        onSelect={hasSelectAll !== false ? (checked) => selectRow(row, checked) : null}
        portal={portal}
        onDelete={(r) => deleteRow(r, true)}
      />
    )
  );

  return (
    <>
      {showToolbar && (
        <div className="mb-4 flex items-start gap-2">
          {hasSelectAll !== false && <DropdownListGridActions deleteOnServer={true}/>}
          {hasSearchForm !== false && (
            <div className="min-w-0 flex-1">
              <TableSearch onChange={search} />
            </div>
          )}
          {hasSearchForm !== false && hasListFilters !== false && <ListFilters />}
        </div>
      )}
      {sections.length && sectionCards ? (
        <SectionCards sections={sections} renderRow={renderCard} />
      ) : sections.length ? sections.map((section) => {
        const heading = section.title && (
          <>
            {section.icon && <DynamicIcon className="h-4 w-4 text-muted-foreground" icon={{ value: section.icon }} />}
            {__(section.title)}
            <span className="rounded-full bg-muted px-1.5 text-xs font-normal tabular-nums text-muted-foreground">{section.rows.length}</span>
          </>
        );
        const headingClass = "flex items-center gap-2 border-b border-border/60 pb-2 text-sm font-semibold text-foreground";
        const cards = (
          <div className="grid gap-4" style={gridStyle}>
            {section.rows.map(renderCard)}
          </div>
        );

        return section.collapsed ? (
          <details key={section.key} className="group/section mb-6 last:mb-0 [&_summary::-webkit-details-marker]:hidden">
            <summary className={cn(headingClass, "cursor-pointer list-none")}>
              {heading}
              <ChevronDownIcon className="ml-auto h-4 w-4 text-muted-foreground transition-transform group-open/section:rotate-180" />
            </summary>
            <div className="pt-3">{cards}</div>
          </details>
        ) : (
          <section key={section.key} className="mb-6 last:mb-0">
            {heading && <h3 className={cn("mb-3", headingClass)}>{heading}</h3>}
            {cards}
          </section>
        );
      }) : (
        <div className="flex w-full items-center justify-center p-4">
          <EmptyTable />
        </div>
      )}
      <div className="mt-3">
        {/* Sections show everything at once: there are no pages to move through. */}
        {!grouping && <Pagination/>}
        {props.footer}
      </div>
    </>
  );
}
