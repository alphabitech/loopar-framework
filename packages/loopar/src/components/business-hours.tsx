import { For, Show } from "solid-js";
import { Clock } from "@@tools/icons";
import { useDesigner } from "@context/designer-context";
import { parseLines, rootProps } from "./base/content-lines.ts";

const SAMPLE = "Monday – Friday | 7:00 AM – 6:00 PM\nSaturday | 8:00 AM – 2:00 PM\nSunday | Closed";

/** Opening hours: one row per line, `Days | Hours`. */
export default function BusinessHours(props?) {
  const designer = useDesigner();
  const data = (): Record<string, any> => props.data || {};
  const rows = () => parseLines(data().items || (designer.designing ? SAMPLE : ""), 2);

  return (
    <Show when={rows().length}>
      <div {...rootProps(props)}>
        <div class="space-y-4 rounded-xl border bg-card p-6 text-card-foreground">
          <Show when={data().title}>
            <h3 class="flex items-center gap-2 font-semibold">
              <Clock class="size-5 text-primary" />
              {data().title}
            </h3>
          </Show>
          <dl class="divide-y divide-border text-sm">
            <For each={rows()} keyed={false}>{(row) => (
              <div class="flex justify-between gap-4 py-2">
                <dt class="text-muted-foreground">{row()[0]}</dt>
                <dd class="text-right font-medium">{row()[1]}</dd>
              </div>
            )}</For>
          </dl>
          <Show when={data().note}><p class="text-xs text-muted-foreground">{data().note}</p></Show>
        </div>
      </div>
    </Show>
  );
}


BusinessHours.metaFields = () => [
  {
    group: "custom",
    elements: {
      items: {
        element: TEXTAREA,
        data: { label: "Hours", description: "One per line: Days | Hours", rows: 6 },
      },
      note: { element: INPUT, data: { label: "Note", description: "e.g. Emergency service available 24/7." } },
    },
  },
];
