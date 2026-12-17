import { createMemo, createSignal, For, Show } from "solid-js";
import { DesignElement } from "./design-element";
import { ELEMENT_GROUPS, paletteDefinition } from "@global/element-definition";
import { useDocument } from "@loopar/document";
import { useWorkspace } from "@workspace/workspace-context";
import { Input } from "@cn/components/ui/input";
import { ChevronDown } from "@@tools/icons";
import loopar from "loopar";
import { __ } from "@global/i18n";

const COLLAPSED_KEY = "designer-palette-collapsed";

const readCollapsed = (): Record<string, boolean> => {
  try {
    return JSON.parse(localStorage.getItem(COLLAPSED_KEY)) || {};
  } catch {
    return {};
  }
};

/** The palette: the elements this document can hold, by group, with a search. */
export function DesignerForm() {
  const document = useDocument();
  const workspace = useWorkspace();
  const [search, setSearch] = createSignal("", { ownedWrite: true });
  const [collapsed, setCollapsed] = createSignal<Record<string, boolean>>(readCollapsed(), { ownedWrite: true });

  const toggleGroup = (group: string) => {
    setCollapsed((prev) => {
      const next = { ...prev, [group]: !prev[group] };
      try { localStorage.setItem(COLLAPSED_KEY, JSON.stringify(next)); } catch {}
      return next;
    });
  };

  const query = () => search().trim().toLowerCase();

  const groups = createMemo(() => {
    const installedApps = workspace.__META__?.installed_apps || null;
    return Object.entries(paletteDefinition(document.entity, installedApps)).map(([group, elements]: [string, any[]]) => {
      let visible = elements.filter((el) => el.show_in_design !== false);
      if (query()) visible = visible.filter((el) => el.element.replace(/[_-]/g, " ").toLowerCase().includes(query()));
      return { group, elements: visible };
    }).filter((g) => g.elements.length > 0);
  });

  return (
    <div class="flex flex-col">
      <div class="sticky top-0 z-10 bg-background p-2 pb-1 dark:bg-background-dark">
        <Input type="search" placeholder={__("Search elements...")} value={search()} onInput={(e) => setSearch(e.currentTarget.value)} />
      </div>
      <For each={groups()}>{(g) => {
        const isCollapsed = () => !query() && collapsed()[g.group];
        return (
          <div class="pb-3">
            <button type="button" class="flex w-full items-center justify-between px-3 py-2 text-left" onClick={() => toggleGroup(g.group)}>
              <h2 class="text-2xl">{ELEMENT_GROUPS[g.group]?.label ?? loopar.utils.Capitalize(g.group)} {__("Elements")}</h2>
              <ChevronDown class={`h-5 w-5 text-muted-foreground transition-transform ${isCollapsed() ? "-rotate-90" : ""}`} />
            </button>
            <Show when={!isCollapsed()}>
              <div class="grid grid-cols-3 gap-1">
                <For each={g.elements}>{(element) => <DesignElement element={element} />}</For>
              </div>
            </Show>
          </div>
        );
      }}</For>
      <Show when={query() && groups().length === 0}>
        <p class="p-3 text-sm text-muted-foreground">{__("No elements match \"")}{search().trim()}"</p>
      </Show>
    </div>
  );
}
