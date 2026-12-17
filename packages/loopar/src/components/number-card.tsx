import { Show } from "solid-js";
import { cn } from "@cn/lib/utils";
import { Link } from "@link";
import Icon from "@icon";
import { useDeskElement, deskLink, formatNumber, filterField } from "@loopar/components/desk/use-desk-element";
import { entityPicker, entityFieldPicker } from "./base/entity-pickers.ts";

/** Desk page element: one figure (count / sum / avg…) of an entity. */
export default function NumberCard(props?) {
  const data = () => props.data || {};
  const el = useDeskElement(props.node);
  const result = () => el.data;

  const value = () => (el.designing ? "123" : el.loading ? "…" : result()?.issue ? "—" : formatNumber(result()?.value, data().format));
  const to = () => deskLink(data().url || data().entity, "list");

  const body = () => (
    <>
      <div class="flex items-start justify-between gap-2">
        <span class="text-sm font-medium text-muted-foreground">{data().label || data().entity || "Number"}</span>
        <Show when={data().icon}><Icon data={{ icon: data().icon }} class="h-5 w-5 text-muted-foreground" /></Show>
      </div>
      <div class="mt-2 text-3xl font-semibold tabular-nums" title={result()?.issue || undefined}>
        {data().prefix}{value()}{data().suffix}
      </div>
      <Show when={data().description}><div class="mt-1 text-xs text-muted-foreground">{data().description}</div></Show>
    </>
  );

  const className = () => cn("block w-full rounded-xl border bg-card p-4", to() && !el.designing && "text-foreground transition-colors hover:border-primary/50 hover:text-foreground", props.class);

  return (
    <Show when={!result()?.denied}>
      <Show when={!el.designing && to()} fallback={<div class={className()}>{body()}</div>}>
        <Link bare to={to()} class={className()}>{body()}</Link>
      </Show>
    </Show>
  );
}

NumberCard.dontHaveMetaElements = ["name", "text"];

NumberCard.metaFields = () => [
  {
    group: "content",
    elements: {
      entity: entityPicker({ label: "Entity" }),
      aggregate: { element: SELECT, data: { label: "Value", options: "count\nsum\navg\nmin\nmax" } },
      field: entityFieldPicker("entity", { label: "Field", description: "Numeric field for sum / avg / min / max." }, "all"),
      filter: filterField(),
      format: { element: SELECT, data: { label: "Format", options: "number\ncurrency" } },
      prefix: { element: INPUT, data: { label: "Prefix", placeholder: "L " } },
      suffix: { element: INPUT, data: { label: "Suffix" } },
      icon: { element: ICON_INPUT, data: { label: "Icon" } },
      description: { element: INPUT, data: { label: "Description" } },
      url: { element: INPUT, data: { label: "Link", description: "Empty = the entity's list." } },
    },
  },
];
