import { For, Show } from "solid-js";
import { Link } from "@link";
import { cn } from "@cn/lib/utils";

/**
 * Underline tabs for the header's third row (`headerTabs`): links, one per
 * item `{ key, label, to, count?, active }`.
 */
export function HeaderTabs(props: { items: any[]; label?: string }) {
  return (
    <nav aria-label={props.label} class="flex w-max min-w-full flex-row gap-1">
      <For each={props.items}>
        {(t) => (
          <Link
            award={false}
            bare
            to={t.to}
            aria-current={t.active ? "page" : undefined}
            class={cn(
              "-mb-px inline-flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors",
              t.active ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            {t.label}
            <Show when={t.count != null}>
              <span class={cn("rounded-full px-1.5 text-xs tabular-nums", t.active ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground")}>
                {t.count}
              </span>
            </Show>
          </Link>
        )}
      </For>
    </nav>
  );
}
