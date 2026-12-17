import { For, Show } from "solid-js";
import { cn } from "@cn/lib/utils";
import { Link } from "@link";
import Icon from "@icon";
import { ChevronRightIcon } from "@@tools/icons";
import { useWorkspace } from "@workspace/workspace-context";
import { useDocument } from "@loopar/document";
import { useDesigner } from "@context/designer-context";
import { __ } from "@global/i18n";

/**
 * Desk page element: a card per module of the page's app, the ones the user
 * can reach (taken from the desk menu, already filtered by permissions).
 */
export default function ModuleCards(props?) {
  const data = () => props.data || {};
  const workspace = useWorkspace();
  const document = useDocument();
  const designer = useDesigner();

  const app = () => {
    const menuData = workspace.__META__?.menu_data;
    const page = document?.Document?.Entity?.name;
    return (Array.isArray(menuData) ? menuData : []).find((a) =>
      (data().app && a.name === data().app) || (!data().app && a.home === page)
    );
  };

  const modules = () => (designer?.designerMode && !app()
    ? [{ link: "", description: "Module", icon: "LayoutGrid" }, { link: "", description: "Module", icon: "LayoutGrid" }]
    : app()?.modules || []);

  const cls = "flex items-center gap-3 rounded-xl border bg-card p-3";

  return (
    <Show when={modules().length}>
      <div class={cn("w-full", props.class)}>
        <Show when={data().label}><h3 class="mb-3 font-semibold">{data().label}</h3></Show>
        <div class="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(14rem,1fr))]">
          <For each={modules()}>
            {(m) => {
              const body = () => (
                <>
                  <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-secondary">
                    <Icon data={{ icon: m.icon || "LayoutGrid" }} class="h-5 w-5" />
                  </span>
                  <span class="min-w-0 flex-1">
                    <span class="block truncate font-medium">{m.description}</span>
                    <span class="block text-xs text-muted-foreground">{(m.routes || []).length} {__("documents")}</span>
                  </span>
                  <ChevronRightIcon class="h-4 w-4 text-muted-foreground" />
                </>
              );
              return (
                <Show
                  when={!designer?.designerMode}
                  fallback={<div class={cls}>{body()}</div>}
                >
                  <Link bare to={`/desk/${m.link}`} class={cn(cls, "text-foreground transition-colors hover:border-primary/50 hover:text-foreground")}>{body()}</Link>
                </Show>
              );
            }}
          </For>
        </div>
      </div>
    </Show>
  );
}

ModuleCards.dontHaveMetaElements = ["name", "text"];

ModuleCards.metaFields = () => [
  {
    group: "content",
    elements: {
      app: { element: INPUT, data: { label: "App", description: "Empty = the app this page is the home of." } },
    },
  },
];
