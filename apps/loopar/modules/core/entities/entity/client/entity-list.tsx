import { ListLayout } from '@loopar/list';
import { useViewOptions } from "@loopar/document";
import loopar from "loopar";
import { Card } from '@cn/components/ui/card';
import { Link } from "@link";
import { useTable } from "@@table/table-context";
import { Checkbox } from "@cn/components/ui/checkbox";
import { cn } from "@cn/lib/utils";
import {
  BoxIcon,
  BlocksIcon,
  BrushIcon,
  CodeIcon,
  DatabaseIcon,
  FileTextIcon,
  LayoutDashboardIcon,
  MailIcon,
  PlusIcon,
  PrinterIcon,
  SlidersHorizontalIcon,
  TextCursorInputIcon,
} from 'lucide-react';
import { __ } from "loopar";

/** Avatar icon per document type (what the card opens). */
const TYPE_ICONS = {
  "Entity": DatabaseIcon,
  "Builder": BlocksIcon,
  "Page Builder": FileTextIcon,
  "View Builder": LayoutDashboardIcon,
  "Form Builder": TextCursorInputIcon,
  "Controller Builder": CodeIcon,
  "Print Format Builder": PrinterIcon,
  "Contact Form Builder": MailIcon,
  "Dashboard Builder": LayoutDashboardIcon,
  "Dashboard": LayoutDashboardIcon,
};

/** Types whose records live in their own table (list / create make sense). */
const DATA_TYPES = ["Entity", "Builder", "Contact Form Builder"];

const isTrue = (v?) => v === 1 || v === true || v === "1";

/** Where a document opens: its records (list, or the single form) or the rendered page. */
function destinationOf(row?, type?) {
  if (row.name === "File Manager") return "list";
  if (["Page Builder", "View Builder", "Dashboard Builder"].includes(type)) return "view";
  if (DATA_TYPES.includes(type) || row.build) return isTrue(row.is_single) ? "update" : "list";
  return "";
}

/** The links of a document and its icon, whatever builder made it. */
export function documentLinks(row, type) {
  // Child entities are edited only inside their parent's form, and storage ones nowhere: they open their definition.
  const isChild = isTrue(row.is_child) || isTrue(row.is_storage);
  const isSingle = isTrue(row.is_single);
  // A dashboard created in this site: a record, not a document of the app.
  const isRecord = type === "Dashboard";
  const action = isChild ? "" : destinationOf(row, type);

  const name = encodeURIComponent(row.name);
  const definition = `/desk/${type}/update?name=${name}`;
  const canCreate = !isRecord && !isChild && !isSingle && (DATA_TYPES.includes(type) || !!row.build);

  return {
    open: isRecord ? `/desk/${type}/view?name=${name}`
      : !action ? definition
      : action === "view" ? `/desk/${row.name}/view?name=${name}`
      : `/desk/${row.name}/${action}`,
    create: canCreate ? `/desk/${row.name}/create` : null,
    definition,
    definitionTitle: isRecord ? __("Edit") : __("Edit definition"),
    Icon: (type === "Entity" && isSingle) ? SlidersHorizontalIcon : (TYPE_ICONS[type] || BoxIcon),
  };
}

const Chip = ({ children, className = "" }: Record<string, any>) => (
  <span className={cn("inline-flex items-center rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground", className)}>
    {children}
  </span>
);

export const IconLink = ({ to, title, children, className = "" }: Record<string, any>) => (
  <Link
    to={to}
    variant="ghost"
    title={title}
    aria-label={title}
    className={cn("h-8 w-8 justify-center p-0 text-muted-foreground hover:text-foreground [&>svg]:h-4 [&>svg]:w-4", className)}
  >
    {children}
  </Link>
);

function CardTemplate({ row }: Record<string, any>) {
  const { selectRow, selectedRows, Document } = useTable();
  const { hasSelectAll } = useViewOptions();
  // Entity/Builder lists are their own type.
  const type = row.type || Document?.Entity?.name || "Entity";
  const { open, create, definition, definitionTitle, Icon } = documentLinks(row, type);
  const selected = selectedRows.includes(row.name);
  const subtitle = row.module || null;

  const chips = [
    isTrue(row.is_single) && type === "Entity" && "Single",
    isTrue(row.is_child) && "Child",
    isTrue(row.is_storage) && "Storage",
    isTrue(row.is_static) && "Static",
    isTrue(row.is_virtual) && "Virtual",
  ].filter(Boolean);

  return (
    <Card
      className={cn(
        "group relative flex h-full min-w-0 flex-col p-4 transition-colors hover:border-foreground/25 hover:bg-accent/30",
        selected && "border-primary/60 ring-1 ring-primary/40"
      )}
    >
      <div className="flex items-start gap-3">
        <div
          className="relative flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg text-white ring-1 ring-inset ring-white/10"
          style={{ backgroundColor: loopar.bgColor(row.name) }}
        >
          <Icon className="h-5 w-5" />
          {/* Above the card's stretched link so selecting doesn't navigate. */}
          {hasSelectAll !== false && <span
            className={cn(
              "absolute -left-1.5 -top-1.5 z-10 rounded bg-card transition-opacity",
              selected ? "opacity-100" : "[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 focus-within:opacity-100"
            )}
          >
            <Checkbox className="h-4 w-4" checked={selected} onCheckedChange={(checked) => selectRow(row, checked)} aria-label={`Select ${row.name}`} />
          </span>}
        </div>

        <div className="min-w-0 flex-1">
          {/* The whole card is the link (::after covers it); secondary actions sit above it. */}
          <Link
            to={open}
            bare
            className="block truncate font-medium leading-tight text-foreground after:absolute after:inset-0 after:rounded-[inherit] after:content-['']"
          >
            {row.name}
          </Link>
          {subtitle && <p className="mt-0.5 truncate text-xs text-muted-foreground">{subtitle}</p>}
        </div>

        <div className="relative z-10 -mr-2 -mt-1 flex flex-shrink-0 items-center [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 focus-within:opacity-100">
          {create && <IconLink to={create} title={`New ${row.name}`}><PlusIcon /></IconLink>}
          <IconLink to={definition} title={definitionTitle}><BrushIcon /></IconLink>
        </div>
      </div>

      {chips.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {chips.map((c) => <Chip key={c}>{c}</Chip>)}
        </div>
      )}
    </Card>
  );
}

export const gridTemplate = (row?) => <CardTemplate row={row} />;

/** Entity-like lists (Entity, Builder): compact launcher cards. */
export default function EntityList(opts?) {
  return <ListLayout gridTemplate={gridTemplate} gridMinWidth="17rem" {...opts} />;
}
