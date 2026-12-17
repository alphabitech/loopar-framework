import { For, Show } from "solid-js";
import loopar from "loopar";
import { cn } from "@cn/lib/utils";
import { Link } from "@link";
import { useDeskElement, filterField } from "@loopar/components/desk/use-desk-element";
import { entityPicker } from "./base/entity-pickers.ts";

const humanize = (name?) => loopar.utils.Capitalize(String(name || "").replaceAll("_", " "));

/** Desk page element: the latest records of an entity. */
export default function QuickList(props?) {
  const data = () => props.data || {};
  const el = useDeskElement(props.node);
  const result = () => el.data;

  const entity = () => result()?.entity || data().entity;
  const fields = () => (el.designing
    ? String(data().fields || "").split(",").map((f) => f.trim()).filter(Boolean)
    : result()?.fields || []);
  const rows = () => (el.designing
    ? [1, 2, 3].map((i) => ({ name: `${data().entity || "Record"} ${i}` }))
    : result()?.rows || []);
  // Titles from the server: the row's own and those of its link fields.
  const title = (row?) => result()?.titles?.[row.name] ?? row.name;
  const display = (row?, f?) => String(result()?.labels?.[f]?.[row[f]] ?? row[f] ?? "");
  const cls = "flex items-center justify-between gap-3 px-4 py-2.5";

  return (
    <Show when={!result()?.denied}>
      <div class={cn("w-full rounded-xl border bg-card", props.class)}>
        <div class="flex items-center justify-between gap-2 border-b px-4 py-3">
          <span class="font-semibold">{data().label || entity() || "Quick list"}</span>
          <Show when={entity() && !el.designing}>
            <Link bare to={`/desk/${entity()}/list`} class="text-sm text-primary hover:underline">
              {data().view_all_label || "View all"}
            </Link>
          </Show>
        </div>
        <Show
          when={!(el.loading && !el.designing)}
          fallback={<div class="px-4 py-6 text-sm text-muted-foreground">…</div>}
        >
          <Show
            when={rows().length > 0}
            fallback={<div class="px-4 py-6 text-sm text-muted-foreground">{result()?.issue || data().empty_message || "Nothing here yet."}</div>}
          >
            <ul class="divide-y">
              <For each={rows()}>
                {(row) => {
                  const content = () => (
                    <>
                      <span class="truncate font-medium" title={row.name}>{title(row)}</span>
                      <For each={fields().filter((f) => f !== "name")}>
                        {(f) => (
                          <span class="truncate text-sm text-muted-foreground" title={humanize(f)}>
                            {el.designing ? `{${f}}` : display(row, f)}
                          </span>
                        )}
                      </For>
                    </>
                  );
                  return (
                    <li>
                      <Show when={!el.designing} fallback={<div class={cls}>{content()}</div>}>
                        <Link bare to={`/desk/${entity()}/update?name=${encodeURIComponent(row.name)}`} class={cn(cls, "text-foreground hover:bg-secondary/40 hover:text-foreground")}>{content()}</Link>
                      </Show>
                    </li>
                  );
                }}
              </For>
            </ul>
          </Show>
        </Show>
      </div>
    </Show>
  );
}

QuickList.dontHaveMetaElements = ["name", "text"];

QuickList.metaFields = () => [
  {
    group: "content",
    elements: {
      entity: entityPicker({ label: "Entity" }),
      fields: { element: INPUT, data: { label: "Fields", placeholder: "member, check_in_time", description: "Comma separated, shown next to the name." } },
      limit: { element: INPUT, data: { label: "Rows", format: "int", default_value: 5 } },
      filter: filterField(),
      view_all_label: { element: INPUT, data: { label: "View all label" } },
      empty_message: { element: INPUT, data: { label: "Empty message" } },
    },
  },
];
