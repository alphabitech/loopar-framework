import { For, Show, untrack } from "solid-js";
import { cn } from "@cn/lib/utils";
import { Link } from "@link";
import { CircleCheckIcon, CircleIcon, ArrowRightIcon } from "@@tools/icons";
import { useDeskElement } from "@loopar/components/desk/use-desk-element";
import { __ } from "@global/i18n";

const SAMPLE = [
  { key: "a", label: "Company and logo", done: true },
  { key: "b", label: "Outgoing email", description: "SMTP for password resets, notifications and forms.", done: false, cta: "Configure" },
  { key: "c", label: "Automatic backups", done: false, cta: "Configure" },
];

/**
 * Desk page element: what this installation still needs (company, email,
 * backups, 2FA, website, users), checked live on the server
 * (core/document/desk-home.ts). Only administrators see it, and it leaves
 * the page once everything is done.
 */
export default function SetupChecklist(props?) {
  const data = () => props.data || {};
  const el = useDeskElement(untrack(() => props.node));

  const items = () => (el.designing ? SAMPLE : el.data?.items || []);
  const done = () => items().filter((i) => i.done).length;
  const visible = () => el.designing || (!el.loading && !el.data?.denied && !el.data?.issue && items().length && done() !== items().length);
  const pct = () => Math.round((done() / items().length) * 100);
  // Pending first, in their own order: the next step is always on top.
  const ordered = () => [...items().filter((i) => !i.done), ...items().filter((i) => i.done)];

  return (
    <Show when={visible()}>
      <section class={cn("w-full rounded-xl border bg-card", props.class, "space-y-0")}>
        <header class="space-y-3 border-b px-4 py-3">
          <div class="flex items-center justify-between gap-2">
            <span class="font-semibold">{__(data().label || "Finish setting up")}</span>
            <span class="text-sm tabular-nums text-muted-foreground">{done()} {__("of")} {items().length}</span>
          </div>
          <div class="h-1.5 w-full overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={pct()} aria-valuemin={0} aria-valuemax={100}>
            <div class="h-full rounded-full bg-primary transition-all" style={{ width: `${pct()}%` }} />
          </div>
        </header>
        <ul class="divide-y">
          <For each={ordered()}>
            {(item) => (
              <li class="flex items-start gap-3 px-4 py-3">
                <Show when={item.done} fallback={<CircleIcon class="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" aria-label={__("Pending")} />}>
                  <CircleCheckIcon class="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-label={__("Done")} />
                </Show>
                <div class="min-w-0 flex-1">
                  <div class={cn("text-sm font-medium", item.done && "text-muted-foreground")}>{__(item.label)}</div>
                  <Show when={!item.done && item.description}>
                    <div class="mt-0.5 text-sm text-muted-foreground">{__(item.description)}</div>
                  </Show>
                </div>
                <Show when={!item.done && item.cta}>
                  <Show when={!el.designing} fallback={<span class="shrink-0 text-sm text-primary">{__(item.cta)}</span>}>
                    <Link bare to={item.to} class="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-primary hover:underline">
                      {__(item.cta)} <ArrowRightIcon class="h-3.5 w-3.5" />
                    </Link>
                  </Show>
                </Show>
              </li>
            )}
          </For>
        </ul>
      </section>
    </Show>
  );
}

SetupChecklist.dontHaveMetaElements = ["name", "text"];

SetupChecklist.metaFields = () => [
  {
    group: "content",
    elements: {
      label: { element: INPUT, data: { label: "Title", placeholder: "Finish setting up" } },
    },
  },
];
