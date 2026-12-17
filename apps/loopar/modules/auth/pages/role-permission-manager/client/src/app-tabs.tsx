import { For, Show } from "solid-js";
import { Search } from "@@tools/icons";
import { avatarColor, countAppAssigned, countAppTotal } from "../helper";
import { __ } from "loopar";

export function AppTabs(props: { permissions: Record<string, any>; currentApp: string; onSelect: (app: string) => void; search: string; onSearch: (value: string) => void }) {
  return (
    <div class="flex flex-shrink-0 items-center border-b border-border bg-secondary/80">
      <div class="flex min-w-0 flex-1 items-center overflow-x-auto" style={{ "scrollbar-width": "none" }}>
        <For each={Object.entries(props.permissions)}>{([app, docs]) => {
          const active = () => props.currentApp === app;
          return (
            <button type="button" onClick={() => props.onSelect(app)}
              class={`flex flex-shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2 text-[11px] font-medium transition-all
                ${active() ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:border-border hover:text-foreground"}`}
              style={{ "margin-bottom": "-1px" }}>
              <span class="h-1.5 w-1.5 flex-shrink-0 rounded-full" style={{ background: avatarColor(app) }} />
              {app}
              <span class={`rounded-full border px-1 py-0.5 text-[10px]
                ${active() ? "border-primary/30 bg-primary/10 text-primary" : "border-border bg-background text-muted-foreground"}`}>
                {countAppAssigned(docs)}/{countAppTotal(docs)}
              </span>
            </button>
          );
        }}</For>
      </div>
      <div class="flex flex-shrink-0 items-center gap-1.5 border-l border-border px-3">
        <Search size={11} class="flex-shrink-0 text-muted-foreground" />
        <input
          class="w-28 border-none bg-transparent text-[11px] text-foreground outline-none placeholder:text-muted-foreground"
          placeholder={__("Filter docs...")}
          value={props.search}
          onInput={(e) => props.onSearch(e.currentTarget.value)}
        />
        <Show when={props.search}>
          <button type="button" onClick={() => props.onSearch("")} class="flex-shrink-0 text-[10px] text-muted-foreground hover:text-foreground">✕</button>
        </Show>
      </div>
    </div>
  );
}
