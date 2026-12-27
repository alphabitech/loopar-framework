import { useCallback, useEffect, useState } from "react";
import loopar from "loopar";
import { cn } from "@cn/lib/utils";
import { Button } from "@cn/components/ui/button";
import { useDocument } from "@loopar/document";
import { useDesigner } from "@context/designer-context";
import { EntryModal } from "@loopar/entry-modal-host";
import { makeUrl } from "./link.tsx";
import { rootProps } from "./base/root-props.ts";
import { entityPicker } from "./base/entity-pickers.ts";
import { filterField } from "@loopar/components/desk/use-desk-element";
import { __ } from "@global/i18n";
import { Loader2, PlusIcon } from "lucide-react";

const humanize = (name?) => loopar.utils.Capitalize(String(name || "").replaceAll("_", " "));

/**
 * related_list — in a record's form, the records of another entity that
 * point at it (a client's sites, a site's stations). They are added and
 * edited in a modal without leaving the record, and stay records of their own.
 * Rows come from `{Entity}/related` (core/document/related-list.ts), read
 * from the stored structure and the user's list grant on the related entity.
 */
export default function RelatedList(props?) {
  const data: Record<string, any> = props.data || {};
  const { designing, designerMode } = useDesigner();
  const inDesigner = !!(designing || designerMode);
  const { Document }: Record<string, any> = useDocument() || {};
  const parent = Document?.Entity?.name;
  const name = Document?.isNew ? null : (Document?.name || Document?.data?.name);

  const [state, setState] = useState({ loading: !inDesigner && !!name, result: null });
  const [modal, setModal] = useState(null); // path opened in the modal

  const load = useCallback(() => {
    if (inDesigner || !parent || !name || !props.node) return;
    setState((s) => ({ ...s, loading: true }));
    loopar.call(parent, "related", { query: { name, element: props.node }, freeze: false })
      .then((result) => setState({ loading: false, result: result || {} }))
      .catch((e) => setState({ loading: false, result: { issue: e?.message || __("Could not load") } }));
  }, [inDesigner, parent, name, props.node]);

  useEffect(load, [load]);

  const result: Record<string, any> = state.result || {};
  if (result.denied) return null;

  const entity = result.entity || data.entity;
  const title = data.label || (entity ? humanize(entity) : __("Related records"));
  const fields = inDesigner
    ? String(data.fields || "").split(",").map((f) => f.trim()).filter(Boolean)
    : result.fields || [];
  const rows = inDesigner ? [1, 2].map((i) => ({ name: `${data.entity || __("Record")} ${i}` })) : result.rows || [];
  const titleOf = (row?) => result.titles?.[row.name] ?? row.name;
  const display = (row?, f?) => String(result.labels?.[f]?.[row[f]] ?? row[f] ?? "");
  const canCreate = !inDesigner && !!name && result.can_create && !loopar.utils.trueValue(data.hide_create);
  const create = () => setModal(makeUrl(`/desk/${entity}/create?${encodeURIComponent(result.link_field)}=${encodeURIComponent(name)}`));
  const open = (row?) => setModal(makeUrl(`/desk/${entity}/update?name=${encodeURIComponent(row.name)}`));

  return (
    <div {...rootProps(props)} className={cn("w-full rounded-xl border bg-card", props.className)}>
      <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
        <span className="font-semibold">
          {title}
          {result.total > rows.length && <span className="ml-2 text-sm font-normal text-muted-foreground">{rows.length} / {result.total}</span>}
        </span>
        <div className="flex items-center gap-1">
          {canCreate && (
            <Button type="button" variant="secondary" size="sm" onClick={create}>
              <PlusIcon className="size-4" /> {__("Add")}
            </Button>
          )}
        </div>
      </div>

      {!inDesigner && !name ? (
        <div className="px-4 py-5 text-sm text-muted-foreground">{__("Save to add {0}.", [title.toLowerCase()])}</div>
      ) : state.loading && !rows.length ? (
        <div className="flex justify-center px-4 py-5"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>
      ) : result.issue ? (
        <div className="px-4 py-5 text-sm text-muted-foreground">{result.issue}</div>
      ) : rows.length === 0 ? (
        <div className="px-4 py-5 text-sm text-muted-foreground">{data.empty_message || __("Nothing here yet.")}</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            {fields.length > 0 && (
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="px-4 py-2 font-medium">{__("Name")}</th>
                  {fields.map((f) => <th key={f} className="px-4 py-2 font-medium">{result.headers?.[f] || humanize(f)}</th>)}
                </tr>
              </thead>
            )}
            <tbody className="divide-y">
              {rows.map((row) => (
                <tr
                  key={row.name}
                  className={cn(!inDesigner && "cursor-pointer hover:bg-secondary/40")}
                  onClick={inDesigner ? undefined : () => open(row)}
                >
                  <td className="px-4 py-2.5 font-medium">{titleOf(row)}</td>
                  {fields.map((f) => (
                    <td key={f} className="px-4 py-2.5 text-muted-foreground">{inDesigner ? `{${f}}` : display(row, f)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {modal && (
        <EntryModal
          initialPath={modal}
          onClose={() => { setModal(null); load(); }}
          onSaved={() => {
            // Created: it is in the list. An open one stays, to go on with it.
            if (/\/create(\?|$)/.test(modal)) setModal(null);
            load();
          }}
        />
      )}
    </div>
  );
}

RelatedList.dontHaveMetaElements = ["name", "text"];

RelatedList.metaFields = () => [
  {
    group: "content",
    elements: {
      entity: entityPicker({ label: "Entity", description: "The records shown: those of this entity that point at the record." }),
      link_field: { element: INPUT, data: { label: "Link field", placeholder: "client", description: "Its connection to this record. Empty: the first one to this entity." } },
      fields: { element: INPUT, data: { label: "Columns", placeholder: "status, city", description: "Comma separated, shown next to the title." } },
      limit: { element: INPUT, data: { label: "Rows", format: "int", default_value: 20 } },
      filter: filterField(),
      hide_create: { element: SWITCH, data: { label: "Hide Add", description: "Records are only listed here, not added." } },
      empty_message: { element: INPUT, data: { label: "Empty message" } },
    },
  },
];
