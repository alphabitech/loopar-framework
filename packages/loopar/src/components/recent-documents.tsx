import { For, Show, untrack } from "solid-js";
import { cn } from "@cn/lib/utils";
import { Link } from "@link";
import { FileTextIcon } from "@@tools/icons";
import { useDeskElement, timeAgo } from "@loopar/components/desk/use-desk-element";
import { __ } from "@global/i18n";

const SAMPLE = [
  { entity: "Customer", name: "Acme", title: "Acme", at: new Date(Date.now() - 12 * 60e3).toISOString() },
  { entity: "Page", name: "Home", title: "Home", at: new Date(Date.now() - 3600e3).toISOString() },
  { entity: "User", name: "maria", title: "maria", at: new Date(Date.now() - 2 * 86400e3).toISOString() },
];

/**
 * Desk page element: the records the viewer created or edited last (from
 * Document History, see core/document/desk-home.ts), to pick up where they
 * left off.
 */
export default function RecentDocuments(props?) {
  const data = () => props.data || {};
  const el = useDeskElement(untrack(() => props.node));
  const rows = () => (el.designing ? SAMPLE : el.data?.rows || []);

  const link = (row?) => row.single
    ? `/desk/${row.entity}/update`
    : `/desk/${row.entity}/update?name=${encodeURIComponent(row.name)}`;
  const cls = "flex items-center gap-3 px-4 py-2.5";

  return (
    <Show when={!el.data?.denied}>
      <section class={cn("w-full rounded-xl border bg-card", props.class, "space-y-0")}>
        <header class="border-b px-4 py-3">
          <span class="font-semibold">{__(data().label || "Continue where you left off")}</span>
        </header>
        <Show when={!(el.loading && !el.designing)} fallback={<div class="px-4 py-6 text-sm text-muted-foreground">…</div>}>
          <Show
            when={rows().length > 0}
            fallback={
              <div class="px-4 py-6 text-sm text-muted-foreground">
                {__(data().empty_message || "The records you create or edit will show up here.")}
              </div>
            }
          >
            <ul class="divide-y">
              <For each={rows()}>
                {(row) => {
                  const content = () => (
                    <>
                      <FileTextIcon class="h-4 w-4 shrink-0 text-muted-foreground" />
                      <span class="min-w-0 flex-1">
                        <span class="block truncate text-sm font-medium">{row.title}</span>
                        <span class="block truncate text-xs text-muted-foreground">{__(row.entity)}</span>
                      </span>
                      <span class="shrink-0 text-xs text-muted-foreground" title={String(row.at || "")}>{timeAgo(row.at)}</span>
                    </>
                  );
                  return (
                    <li>
                      <Show when={!el.designing} fallback={<div class={cls}>{content()}</div>}>
                        <Link bare to={link(row)} class={cn(cls, "text-foreground hover:bg-secondary/40 hover:text-foreground")}>{content()}</Link>
                      </Show>
                    </li>
                  );
                }}
              </For>
            </ul>
          </Show>
        </Show>
      </section>
    </Show>
  );
}

RecentDocuments.dontHaveMetaElements = ["name", "text"];

RecentDocuments.metaFields = () => [
  {
    group: "content",
    elements: {
      label: { element: INPUT, data: { label: "Title", placeholder: "Continue where you left off" } },
      limit: { element: INPUT, data: { label: "Rows", format: "int", default_value: 6 } },
      empty_message: { element: INPUT, data: { label: "Empty message" } },
    },
  },
];
