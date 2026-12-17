import { Show } from "solid-js";

export function OwnChip(props: { action: string; checked: boolean; saving?: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={props.onClick} disabled={props.saving}
      class={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-all disabled:cursor-wait disabled:opacity-50
        ${props.checked ? "border-primary/25 bg-primary/10 text-primary hover:bg-primary/20" : "border-border bg-background text-muted-foreground hover:border-input hover:text-foreground"}`}>
      <Show when={props.saving} fallback={<span class="text-[9px]">{props.checked ? "✓" : "+"}</span>}>
        <span class="inline-block h-2 w-2 animate-spin rounded-full border border-current border-t-transparent" />
      </Show>
      {props.action}
    </button>
  );
}
