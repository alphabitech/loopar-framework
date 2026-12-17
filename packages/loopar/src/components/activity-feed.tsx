import { For, Show, untrack } from "solid-js";
import { cn } from "@cn/lib/utils";
import { Link } from "@link";
import { useDeskElement, timeAgo } from "@loopar/components/desk/use-desk-element";
import { __ } from "@global/i18n";

const VERB = { Created: "created", Updated: "updated", Deleted: "deleted", Restored: "restored" };

const SAMPLE = [
  { user: "maria", user_name: "Maria", action: "Updated", entity: "Customer", name: "Acme", title: "Acme", at: new Date(Date.now() - 5 * 60e3).toISOString(), live: true },
  { user: "jose", user_name: "José", action: "Created", entity: "Contact", name: "C-0012", title: "C-0012", at: new Date(Date.now() - 40 * 60e3).toISOString(), live: true },
];

const initials = (name?) => String(name || "?").split(/\s+/).map(p => p[0]).join("").slice(0, 2).toUpperCase();

/**
 * Desk page element: what the rest of the team changed lately, from Document
 * History, on records the viewer can see (core/document/desk-home.ts).
 */
export default function ActivityFeed(props?) {
  const data = () => props.data || {};
  const el = useDeskElement(untrack(() => props.node));
  const rows = () => (el.designing ? SAMPLE : el.data?.rows || []);

  const link = (row?) => row.single
    ? `/desk/${row.entity}/update`
    : `/desk/${row.entity}/update?name=${encodeURIComponent(row.name)}`;

  return (
    <Show when={!el.data?.denied}>
      <section class={cn("w-full rounded-xl border bg-card", props.class, "space-y-0")}>
        <header class="border-b px-4 py-3">
          <span class="font-semibold">{__(data().label || "Team activity")}</span>
        </header>
        <Show when={!(el.loading && !el.designing)} fallback={<div class="px-4 py-6 text-sm text-muted-foreground">…</div>}>
          <Show
            when={rows().length > 0}
            fallback={
              <div class="px-4 py-6 text-sm text-muted-foreground">
                {__(data().empty_message || "Changes made by your team will show up here.")}
              </div>
            }
          >
            <ul class="divide-y">
              <For each={rows()}>
                {(row) => (
                  <li class="flex items-center gap-3 px-4 py-2.5 text-sm">
                    <span class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-medium text-primary" aria-hidden="true">
                      {initials(row.user_name)}
                    </span>
                    <span class="min-w-0 flex-1 truncate">
                      <span class="font-medium">{row.user_name}</span>{" "}
                      <span class="text-muted-foreground">{__(VERB[row.action] || row.action)} {__(row.entity)}</span>{" "}
                      <Show when={row.live && !el.designing} fallback={<span class="font-medium">{row.title}</span>}>
                        <Link bare to={link(row)} class="font-medium text-foreground hover:underline">{row.title}</Link>
                      </Show>
                    </span>
                    <span class="shrink-0 text-xs text-muted-foreground" title={String(row.at || "")}>{timeAgo(row.at)}</span>
                  </li>
                )}
              </For>
            </ul>
          </Show>
        </Show>
      </section>
    </Show>
  );
}

ActivityFeed.dontHaveMetaElements = ["name", "text"];

ActivityFeed.metaFields = () => [
  {
    group: "content",
    elements: {
      label: { element: INPUT, data: { label: "Title", placeholder: "Team activity" } },
      limit: { element: INPUT, data: { label: "Rows", format: "int", default_value: 8 } },
      empty_message: { element: INPUT, data: { label: "Empty message" } },
    },
  },
];
