import { createEffect, createSignal, For, Match, Show, Switch } from "solid-js";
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
import { Loader2, PlusIcon } from "@@tools/icons";

const humanize = (name?) => loopar.utils.Capitalize(String(name || "").replaceAll("_", " "));

/**
 * related_list — in a record's form, the records of another entity that
 * point at it (a client's sites, a site's stations). They are added and
 * edited in a modal without leaving the record, and stay records of their own.
 * Rows come from `{Entity}/related` (core/document/related-list.ts), read
 * from the stored structure and the user's list grant on the related entity.
 */
export default function RelatedList(props?) {
  const designer = useDesigner();
  const document = useDocument();
  const data = (): Record<string, any> => props.data || {};
  const inDesigner = () => !!(designer.designing || designer.designerMode);
  const Document = (): Record<string, any> => document?.Document || {};
  const parent = () => Document().Entity?.name;
  const name = () => (Document().isNew ? null : (Document().name || Document().data?.name));

  const [state, setState] = createSignal<{ loading: boolean; result: any }>({ loading: !inDesigner() && !!name(), result: null }, { ownedWrite: true });
  const [modal, setModal] = createSignal<string | null>(null, { ownedWrite: true }); // path opened in the modal

  const load = () => {
    if (inDesigner() || !parent() || !name() || !props.node) return;
    setState((s) => ({ ...s, loading: true }));
    loopar.call(parent(), "related", { query: { name: name(), element: props.node }, freeze: false })
      .then((result) => setState({ loading: false, result: result || {} }))
      .catch((e) => setState({ loading: false, result: { issue: e?.message || __("Could not load") } }));
  };

  createEffect(() => [inDesigner(), parent(), name(), props.node], () => { load(); });

  const result = (): Record<string, any> => state().result || {};
  const entity = () => result().entity || data().entity;
  const title = () => data().label || (entity() ? humanize(entity()) : __("Related records"));
  const fields = (): string[] => (inDesigner()
    ? String(data().fields || "").split(",").map((f) => f.trim()).filter(Boolean)
    : result().fields || []);
  const rows = (): Record<string, any>[] => (inDesigner() ? [1, 2].map((i) => ({ name: `${data().entity || __("Record")} ${i}` })) : result().rows || []);
  const titleOf = (row) => result().titles?.[row.name] ?? row.name;
  const display = (row, f) => String(result().labels?.[f]?.[row[f]] ?? row[f] ?? "");
  const canCreate = () => !inDesigner() && !!name() && result().can_create && !loopar.utils.trueValue(data().hide_create);
  const create = () => setModal(makeUrl(`/desk/${entity()}/create?${encodeURIComponent(result().link_field)}=${encodeURIComponent(name())}`));
  const open = (row) => setModal(makeUrl(`/desk/${entity()}/update?name=${encodeURIComponent(row.name)}`));
  const message = (text: any) => <div class="px-4 py-5 text-sm text-muted-foreground">{text}</div>;

  return (
    <Show when={!result().denied}>
      <div {...rootProps(props)} class={cn("w-full rounded-xl border bg-card", props.class)}>
        <div class="flex items-center justify-between gap-2 border-b px-4 py-3">
          <span class="font-semibold">
            {title()}
            <Show when={result().total > rows().length}>
              <span class="ml-2 text-sm font-normal text-muted-foreground">{rows().length} / {result().total}</span>
            </Show>
          </span>
          <div class="flex items-center gap-1">
            <Show when={canCreate()}>
              <Button type="button" variant="secondary" size="sm" onClick={create}>
                <PlusIcon class="size-4" /> {__("Add")}
              </Button>
            </Show>
          </div>
        </div>

        <Switch>
          <Match when={!inDesigner() && !name()}>{message(__("Save to add {0}.", [title().toLowerCase()]))}</Match>
          <Match when={state().loading && !rows().length}>
            <div class="flex justify-center px-4 py-5"><Loader2 class="size-5 animate-spin text-muted-foreground" /></div>
          </Match>
          <Match when={result().issue}>{message(result().issue)}</Match>
          <Match when={rows().length === 0}>{message(data().empty_message || __("Nothing here yet."))}</Match>
          <Match when={true}>
            <div class="overflow-x-auto">
              <table class="w-full text-sm">
                <Show when={fields().length > 0}>
                  <thead>
                    <tr class="text-left text-xs text-muted-foreground">
                      <th class="px-4 py-2 font-medium">{__("Name")}</th>
                      <For each={fields()}>{(f) => <th class="px-4 py-2 font-medium">{humanize(f)}</th>}</For>
                    </tr>
                  </thead>
                </Show>
                <tbody class="divide-y">
                  <For each={rows()}>{(row) => (
                    <tr class={cn(!inDesigner() && "cursor-pointer hover:bg-secondary/40")} onClick={() => !inDesigner() && open(row)}>
                      <td class="px-4 py-2.5 font-medium">{titleOf(row)}</td>
                      <For each={fields()}>{(f) => (
                        <td class="px-4 py-2.5 text-muted-foreground">{inDesigner() ? `{${f}}` : display(row, f)}</td>
                      )}</For>
                    </tr>
                  )}</For>
                </tbody>
              </table>
            </div>
          </Match>
        </Switch>

        <Show when={modal()}>
          <EntryModal initialPath={modal()} onClose={() => { setModal(null); load(); }} onSaved={() => load()} />
        </Show>
      </div>
    </Show>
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
