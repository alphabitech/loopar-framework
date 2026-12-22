'use strict';

import { useDocument } from "@loopar/document";
import { useWorkspace } from "@workspace/workspace-context";
import { ListLayout } from "@loopar/list";
import { Link } from "@link";
import { BrushIcon, DatabaseIcon, FileTextIcon, LayoutDashboardIcon, PlusIcon } from "lucide-react";
import { formatNumber } from "@global/format";
import { documentLinks, IconLink } from "../../entity/client/entity-list";
import loopar, { __ } from "loopar";

/** The page searches by name, over the documents of every type. */
const HIDDEN_SEARCH_FIELDS = ["module", "is_single", "is_static", "is_child"];

// The rows are documents of several types: there is nothing to do with them in bulk.
export const config = { onlyGrid: true, sectionCards: true, hasSearchForm: true, hasSelectAll: false, hasListFilters: false, hiddenSearchFields: HIDDEN_SEARCH_FIELDS };

/** What can be added to a module: a dashboard of this site, or a document of the app, by the builder that makes it. */
const NEW_DOCUMENTS = [
  { document: "Entity", label: () => __("New Entity"), icon: DatabaseIcon },
  { document: "Dashboard", label: () => __("New Dashboard"), icon: LayoutDashboardIcon },
  { document: "Dashboard Builder", label: () => __("New App Dashboard"), icon: LayoutDashboardIcon },
  { document: "Page Builder", label: () => __("New Page"), icon: FileTextIcon },
];

/** A document in its section's card: its icon, its name and how many records it has. */
function DocumentRow({ row }: Record<string, any>) {
  const { open, create, definition, definitionTitle, Icon } = documentLinks(row, row.type);
  const records = row.__records__;

  return (
    <div className="group relative flex min-w-0 items-center gap-2.5 rounded-md px-2 py-1.5 transition-colors hover:bg-secondary/60">
      <span
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-white ring-1 ring-inset ring-white/10"
        style={{ backgroundColor: loopar.bgColor(row.name) }}
      >
        <Icon className="h-4 w-4" />
      </span>
      {/* The whole row is the link (::after covers it); the other actions sit above it. */}
      <Link
        to={open}
        bare
        title={row.description || row.name}
        className="min-w-0 flex-1 truncate text-sm text-foreground after:absolute after:inset-0 after:rounded-[inherit] after:content-['']"
      >
        {row.name}
      </Link>
      {records != null && (
        <span className="shrink-0 text-xs tabular-nums text-muted-foreground [@media(hover:hover)]:group-hover:hidden" title={__("Records")}>
          {formatNumber(records)}
        </span>
      )}
      <span className="relative z-10 flex shrink-0 items-center [@media(hover:hover)]:absolute [@media(hover:hover)]:right-1 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:static [@media(hover:hover)]:group-hover:opacity-100 focus-within:!static focus-within:!opacity-100">
        {create && <IconLink to={create} title={`${__("New")} ${row.name}`} className="h-7 w-7"><PlusIcon /></IconLink>}
        <IconLink to={definition} title={definitionTitle} className="h-7 w-7"><BrushIcon /></IconLink>
      </span>
    </div>
  );
}

const documentRow = (row?) => <DocumentRow row={row} />;

export default function ModuleView() {
  const { Document } = useDocument();
  const { award } = useWorkspace();

  // The module of the page (`/desk/<Module>`) goes along, so the new document starts in it.
  const moduleName = Document?.__MODULE__?.name;
  const moduleQuery = moduleName ? `?module=${encodeURIComponent(moduleName)}` : "";

  // Under the production lock nobody creates documents of the app: the dashboard is what's left.
  const available = NEW_DOCUMENTS.filter(({ document }) => award(document, "create"));
  const actions = Object.fromEntries(available.map(({ document, label, icon }, i) => [
    document,
    { label: label(), icon, primary: i === 0, pin: document === "Dashboard", group: i > 0 ? "new" : undefined, to: `/desk/${document}/create${moduleQuery}` },
  ]));

  return <ListLayout actions={actions} gridTemplate={documentRow} />;
}
