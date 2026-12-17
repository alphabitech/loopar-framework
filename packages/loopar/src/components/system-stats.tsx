import { For, Show, untrack } from "solid-js";
import { cn } from "@cn/lib/utils";
import { Link } from "@link";
import { useDeskElement, formatNumber, timeAgo } from "@loopar/components/desk/use-desk-element";
import { __ } from "@global/i18n";

const SAMPLE = [
  { key: "backup", label: "Last backup", value: new Date(Date.now() - 6 * 3600e3).toISOString(), kind: "time", hint: "Automatic" },
  { key: "visits", label: "Website visits", value: 1284, kind: "number", hint: "Last 7 days" },
  { key: "users", label: "Users", value: 4, kind: "number", hint: "Enabled accounts" },
  { key: "errors", label: "Errors", value: 2, kind: "number", hint: "Last 24 hours", tone: "warning" },
];

/**
 * Desk page element: a row of system figures (last backup, website visits,
 * users, recent errors). Each figure appears only when its source is
 * installed and the viewer may see it (core/document/desk-home.ts).
 */
export default function SystemStats(props?) {
  const el = useDeskElement(untrack(() => props.node));
  const items = () => (el.designing ? SAMPLE : el.data?.items || []);
  const visible = () => !el.data?.denied && (el.designing || el.loading || items().length);

  const display = (item?) => {
    if (item.kind === "time") return item.value ? timeAgo(item.value) : __("Never");
    return formatNumber(item.value);
  };
  const cls = "block rounded-xl border bg-card p-4";

  return (
    <Show when={visible()}>
      <div class={cn("grid w-full grid-cols-2 gap-4 lg:grid-cols-4", props.class, "space-y-0")}>
        <For each={el.loading && !el.designing ? [1, 2, 3, 4].map((k) => ({ key: k })) : items()}>
          {(item: any) => {
            const body = () => (
              <>
                <div class="text-sm text-muted-foreground">{item.label ? __(item.label) : " "}</div>
                <div class={cn("mt-1 text-2xl font-semibold tabular-nums", item.tone === "warning" && "text-amber-600 dark:text-amber-400")}>
                  {item.label ? display(item) : "…"}
                </div>
                <Show when={item.hint}><div class="mt-0.5 text-xs text-muted-foreground">{__(item.hint)}</div></Show>
              </>
            );
            return (
              <Show when={!el.designing && item.to} fallback={<div class={cls}>{body()}</div>}>
                <Link bare to={item.to} class={cn(cls, "text-foreground transition-colors hover:border-primary/50 hover:text-foreground")}>{body()}</Link>
              </Show>
            );
          }}
        </For>
      </div>
    </Show>
  );
}

SystemStats.dontHaveMetaElements = ["name", "text"];
SystemStats.metaFields = () => [];
