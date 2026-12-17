import { Match, Switch } from "solid-js";
import { Dynamic } from "@solidjs/web";
import { Minus, X, UserRound, Building2 } from "@@tools/icons";

/**
 * One grid cell.
 *   checked    – direct grant on this subject (exact key)
 *   inherited  – granted through a wildcard (Doc:* / App:x / *:x) or, in
 *                user mode, through one of the user's roles
 *   scope      – 'all' | 'own' (records the user owns) — amber
 *                | 'portal' (records of the portal user's subjects) — sky
 *   denied     – explicit deny (user mode)
 *   na         – the action doesn't exist for this document
 *   title      – tooltip: where the grant comes from
 */
const NARROW = {
  own: { Icon: UserRound, inherited: "border-amber-500/80 bg-amber-500/10", icon: "text-amber-500", solid: "bg-amber-500 ring-amber-500/30" },
  portal: { Icon: Building2, inherited: "border-sky-500/80 bg-sky-500/10", icon: "text-sky-500", solid: "bg-sky-500 ring-sky-500/30" },
};

const Tick = (props: { stroke: string; class?: string }) => (
  <svg width="9" height="7" viewBox="0 0 9 7" fill="none">
    <path d="M1 3.5L3.5 6L8 1" stroke={props.stroke} stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" class={props.class} />
  </svg>
);

export function Checkbox(props: { checked?: boolean; partial?: boolean; na?: boolean; inherited?: boolean; denied?: boolean; scope?: string; title?: string; onClick?: (e: MouseEvent) => void }) {
  const narrow = () => NARROW[props.scope];

  return (
    <Switch
      fallback={
        <div onClick={props.onClick} title={props.title}
          class="group inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md transition-colors hover:bg-accent">
          <Switch fallback={<div class="h-4 w-4 rounded-[4px] border-[1.5px] border-border bg-primary/70 transition-colors group-hover:border-primary/50" />}>
            <Match when={props.denied}>
              <div class="flex h-4 w-4 items-center justify-center rounded-[4px] border-[1.5px] border-destructive bg-destructive/15">
                <X size={9} class="text-destructive" strokeWidth={2.5} />
              </div>
            </Match>
            <Match when={props.inherited && narrow()}>
              <div class={`flex h-4 w-4 items-center justify-center rounded-[4px] border-[1.5px] border-dashed ${narrow().inherited}`}>
                <Dynamic component={narrow().Icon} size={9} class={narrow().icon} strokeWidth={2.5} />
              </div>
            </Match>
            <Match when={props.inherited}>
              <div class="flex h-4 w-4 items-center justify-center rounded-[4px] border-[1.5px] border-dashed border-primary/60 bg-primary/5">
                <Tick stroke="currentColor" class="text-primary/60" />
              </div>
            </Match>
            <Match when={props.checked && narrow()}>
              <div class={`flex h-4 w-4 items-center justify-center rounded-[4px] shadow-sm ring-2 ${narrow().solid}`}>
                <Dynamic component={narrow().Icon} size={10} class="text-white" strokeWidth={2.5} />
              </div>
            </Match>
            <Match when={props.checked}>
              <div class="flex h-4 w-4 items-center justify-center rounded-[4px] bg-primary shadow-sm"><Tick stroke="white" /></div>
            </Match>
            <Match when={props.partial}>
              <div class="flex h-4 w-4 items-center justify-center rounded-[4px] border-[1.5px] border-amber-500 bg-amber-500/15">
                <span class="text-[9px] font-bold leading-none text-amber-500">—</span>
              </div>
            </Match>
          </Switch>
        </div>
      }
    >
      <Match when={props.na}>
        <div class="inline-flex h-8 w-8 cursor-default items-center justify-center">
          <Minus size={11} class="text-border" strokeWidth={1.5} />
        </div>
      </Match>
    </Switch>
  );
}
