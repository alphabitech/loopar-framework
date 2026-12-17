import { createSignal, For, Show, untrack } from "solid-js";
import { useDesigner } from "@context/designer-context";
import { cn } from "@cn/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@cn/components/ui/popover";
import { loopar } from "loopar";
import { DEFAULTS } from "../base/ComponentDefaults";

export const gridLayouts = [
  [100],
  [50, 50],
  [66, 33],
  [33, 66],
  [75, 25],
  [25, 75],
  [40, 60],
  [60, 40],
  [80, 20],
  [20, 80],
  [33, 33, 33],
  [50, 25, 25],
  [25, 50, 25],
  [25, 25, 50],
  [20, 40, 40],
  [40, 20, 40],
  [40, 40, 20],
  [50, 30, 20],
  [70, 15, 15],
  [25, 25, 25, 25],
  [40, 20, 20, 20],
  [20, 20, 20, 20, 20],
  [16, 16, 16, 16, 16, 16],
];

/**
 * Accepts the persisted string ("[50,50]"), an already-parsed array or
 * nothing, and always returns a usable layout (array of positive numbers).
 */
export function parseLayout(value?) {
  const parsed = Array.isArray(value) ? value : loopar.utils.JSONparse(value, null);
  if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULTS.layout;
  const nums = parsed.map(Number).filter(n => Number.isFinite(n) && n > 0);
  return nums.length === parsed.length ? nums : DEFAULTS.layout;
}

export const sameLayout = (a?, b?) =>
  a?.length === b?.length && a.every((v, i) => v === b[i]);

export const layoutLabel = (layout?) => layout.join(" / ");

/** Neutral miniature of a layout: one block per column, widths proportional. */
function LayoutThumb(props: { layout: number[]; class?: string; active?: boolean }) {
  const total = () => props.layout.reduce((acc, v) => acc + v, 0);
  return (
    <div class={cn("flex h-full w-full gap-px", props.class)}>
      <For each={props.layout}>
        {(size) => (
          <div
            class={cn("h-full rounded-[1px]", props.active ? "bg-primary" : "bg-muted-foreground/50")}
            style={{ width: `${(size / total()) * 100}%` }}
          />
        )}
      </For>
    </div>
  );
}

const stop = (e?) => { e.stopPropagation(); };

const groups = (() => {
  const byCount = new Map<number, number[][]>();
  for (const l of gridLayouts) {
    if (!byCount.has(l.length)) byCount.set(l.length, []);
    byCount.get(l.length).push(l);
  }
  return byCount;
})();

/** The row's layout picker, on the row's corner while designing. */
export function LayoutSelector(props: { setLayout: (layout: number[]) => void; current: number[] }) {
  const designer = useDesigner();
  const [open, setOpen] = createSignal(false);
  // Seeded from the row's layout; reset to it each time the popover opens.
  const [count, setCount] = createSignal(untrack(() => props.current.length));

  const counts = [...groups.keys()];
  const activeCount = () => (groups.has(count()) ? count() : props.current.length);
  const options = () => groups.get(activeCount()) || [];

  const choose = (layout?) => {
    props.setLayout(layout);
    setOpen(false);
  };

  return (
    <Show when={designer.designerMode && designer.designing}>
      <Popover
        open={open()}
        placement="top-start"
        onOpenChange={(o) => {
          setOpen(o);
          if (o) setCount(props.current.length);
        }}
      >
        <PopoverTrigger
          type="button"
          title={`Layout ${layoutLabel(props.current)}`}
          class={cn(
            "no-drag absolute bottom-1 left-1 z-11 flex items-center gap-1.5 rounded px-1.5 py-1",
            "bg-zinc-800/95 border border-zinc-600/60 shadow-md backdrop-blur-sm",
            "text-[10px] leading-none text-zinc-300 hover:text-primary hover:border-primary/60"
          )}
          onPointerDown={stop}
          onClick={stop}
        >
          <div class="h-3 w-8"><LayoutThumb layout={props.current} active /></div>
          <span class="font-mono">{layoutLabel(props.current)}</span>
        </PopoverTrigger>

        <PopoverContent class="no-drag w-64 p-2 space-y-2" onPointerDown={stop} onClick={stop}>
          <div class="flex gap-1">
            <For each={counts}>
              {(n) => (
                <button
                  type="button"
                  onClick={() => setCount(n)}
                  class={cn(
                    "flex-1 rounded py-1 text-xs border transition-colors",
                    n === activeCount()
                      ? "bg-primary text-primary-foreground border-primary"
                      : "border-border text-muted-foreground hover:bg-muted"
                  )}
                >
                  {n}
                </button>
              )}
            </For>
          </div>

          <div class="grid grid-cols-2 gap-1.5">
            <For each={options()}>
              {(layout) => {
                const active = () => sameLayout(layout, props.current);
                return (
                  <button
                    type="button"
                    onClick={() => choose(layout)}
                    class={cn(
                      "flex flex-col gap-1 rounded border p-1.5 transition-colors",
                      active() ? "border-primary bg-primary/10" : "border-border hover:bg-muted"
                    )}
                  >
                    <div class="h-5 w-full"><LayoutThumb layout={layout} active={active()} /></div>
                    <span class={cn("font-mono text-[10px] leading-none", active() ? "text-primary" : "text-muted-foreground")}>
                      {layoutLabel(layout)}
                    </span>
                  </button>
                );
              }}
            </For>
          </div>
        </PopoverContent>
      </Popover>
    </Show>
  );
}
