import { Show } from "solid-js";
import loopar from "loopar";
import { cn } from "@cn/lib/utils";
import { Link } from "@link";
import Icon from "@icon";
import { SquareArrowOutUpRightIcon } from "@@tools/icons";
import { useDeskElement, deskLink, formatNumber, filterField } from "@loopar/components/desk/use-desk-element";
import { entityPicker } from "./base/entity-pickers.ts";

/**
 * Desk page element: a big link to an entity, page or URL, with an optional
 * live counter. Built on Link, so it disappears for users without permission
 * on the target.
 */
export default function Shortcut(props?) {
  const data = () => props.data || {};
  const showCount = () => loopar.utils.trueValue(data().show_count);
  const el = useDeskElement(props.node, loopar.utils.trueValue(props.data?.show_count));
  const to = () => deskLink(data().url || data().target, data().action);
  const featured = () => loopar.utils.trueValue(data().featured);

  const body = () => (
    <>
      <span class={cn(
        "flex shrink-0 items-center justify-center rounded-lg",
        featured() ? "h-12 w-12 bg-primary-foreground/15" : "h-10 w-10 bg-primary/10 text-primary"
      )}>
        <Show when={data().icon} fallback={<SquareArrowOutUpRightIcon class="h-5 w-5" />}>
          <Icon data={{ icon: data().icon }} class={featured() ? "h-6 w-6" : "h-5 w-5"} />
        </Show>
      </span>
      <span class="min-w-0 flex-1">
        <span class={cn("block truncate font-semibold", featured() && "text-lg")}>{data().label || data().target || "Shortcut"}</span>
        <Show when={data().description}>
          <span class={cn("block truncate text-sm", featured() ? "opacity-80" : "text-muted-foreground")}>{data().description}</span>
        </Show>
      </span>
      <Show when={showCount() && !el.data?.denied}>
        <span class={cn("rounded-full px-2.5 py-0.5 text-sm font-semibold tabular-nums", featured() ? "bg-primary-foreground/20" : "bg-secondary")}>
          {el.designing ? "#" : el.loading ? "…" : formatNumber(el.data?.value)}
        </span>
      </Show>
    </>
  );

  const className = () => cn(
    "flex w-full items-center gap-3 rounded-xl border p-4 text-left transition-colors",
    featured()
      ? "border-primary bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground"
      : "bg-card text-foreground hover:border-primary/50 hover:bg-secondary/40 hover:text-foreground",
    props.class
  );

  return (
    <Show when={!el.designing && to()} fallback={<div class={className()}>{body()}</div>}>
      <Link bare to={to()} class={className()}>{body()}</Link>
    </Show>
  );
}

Shortcut.dontHaveMetaElements = ["name", "text"];

Shortcut.metaFields = () => [
  {
    group: "content",
    elements: {
      target: entityPicker({ label: "Target", description: "Entity or page it opens." }, "all"),
      action: { element: SELECT, data: { label: "Opens", options: "list\ncreate\nview", description: "list for entities, view for pages, create for a new record." } },
      url: { element: INPUT, data: { label: "URL", placeholder: "/desk/…", description: "Overrides Target + Opens." } },
      icon: { element: ICON_INPUT, data: { label: "Icon" } },
      description: { element: INPUT, data: { label: "Description" } },
      featured: { element: SWITCH, data: { label: "Featured", description: "Filled with the primary color: the main action of the page." } },
      show_count: { element: SWITCH, data: { label: "Show count", description: "Records of Target matching the filter." } },
      filter: filterField(),
    },
  },
];
