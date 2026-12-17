import { For, Show } from "solid-js";
import { Check, X } from "@@tools/icons";
import { Link } from "@link";
import { useDesigner } from "@context/designer-context";
import { cn } from "@cn/lib/utils";
import { parseLines, isOn, rootProps } from "./base/content-lines.ts";

const SAMPLE_FEATURES = "Free estimate\nMaterials included\n- Weekend service";

/**
 * One plan of a pricing table (place several in a row). Features go one per
 * line; a line starting with "-" is shown as not included.
 */
export default function PricingPlan(props?) {
  const designer = useDesigner();
  const data = (): Record<string, any> => props.data || {};
  const highlighted = () => isOn(data().highlighted);
  const features = () => parseLines(data().features || (designer.designing ? SAMPLE_FEATURES : "")).map(([line]) =>
    line.startsWith("-") ? { text: line.replace(/^-\s*/, ""), included: false } : { text: line, included: true }
  );

  return (
    <div {...rootProps(props)} class={cn("h-full", props.class)}>
      <div
        class={cn(
          "relative flex h-full flex-col gap-6 rounded-2xl border bg-card p-6 text-card-foreground md:p-8",
          highlighted() && "border-primary shadow-lg ring-1 ring-primary"
        )}
      >
        <Show when={data().badge}>
          <span class="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground">
            {data().badge}
          </span>
        </Show>

        <div class="space-y-2">
          <h3 class="text-lg font-semibold">{data().title || "Plan"}</h3>
          <Show when={data().text}><p class="text-sm text-muted-foreground">{data().text}</p></Show>
        </div>

        <p class="flex items-baseline gap-1">
          <span class="text-4xl font-bold tracking-tight">{data().price || (designer.designing ? "$99" : "")}</span>
          <Show when={data().period}><span class="text-sm text-muted-foreground">{data().period}</span></Show>
        </p>

        <Show when={features().length > 0}>
          <ul class="flex-1 space-y-3 text-sm">
            <For each={features()} keyed={false}>{(f) => (
              <li class={cn("flex items-start gap-2", !f().included && "text-muted-foreground line-through")}>
                <Show when={f().included} fallback={<X class="mt-0.5 size-4 shrink-0" />}>
                  <Check class="mt-0.5 size-4 shrink-0 text-primary" />
                </Show>
                <span>{f().text}</span>
              </li>
            )}</For>
          </ul>
        </Show>

        <Show when={data().button_label}>
          <Link to={data().to || "#"} variant={highlighted() ? "default" : "secondary"} class="w-full justify-center">
            {data().button_label}
          </Link>
        </Show>
      </div>
    </div>
  );
}

PricingPlan.metaFields = () => [
  {
    group: "custom",
    elements: {
      price: { element: INPUT, data: { label: "Price", description: "As shown, e.g. $99 or From L 1,500." } },
      period: { element: INPUT, data: { label: "Period", description: "e.g. /month, per visit." } },
      features: {
        element: TEXTAREA,
        data: { label: "Features", description: "One per line. Start a line with - to show it as not included.", rows: 6 },
      },
      button_label: { element: INPUT, data: { label: "Button Label" } },
      to: { element: INPUT, data: { label: "Button Link" } },
      highlighted: { element: SWITCH, data: { label: "Highlighted" } },
      badge: { element: INPUT, data: { label: "Badge", description: "e.g. Most popular." } },
    },
  },
];
