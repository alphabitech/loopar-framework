import { For, Show } from "solid-js";
import { CheckIcon } from "@@tools/icons";
import { cn } from "@cn/lib/utils";
import { Link } from "@link";
import { ActionButton, normalizeActions } from "../chrome/toolbar";
import { useViewOptions } from "../base/view-options-context";

/**
 * Where a record stands in its process and what comes next — the `flow` view
 * option of a form, drawn between the header and the fields:
 *
 *   flow: {
 *     steps: [{ key, label, hint?, state: "done" | "current" | "todo" | "skipped" }],
 *     next?: {
 *       title, description?,           // what happens now, in plain words
 *       tone?: "default" | "warning" | "danger" | "muted",
 *       actions?: { key: action },     // same descriptors as `actions`; the first `primary` is filled
 *       links?: [{ label, to }],       // related records worth a click (the invoice a credit note credits…)
 *     },
 *   }
 *
 * Steps are information; the actions are the step's own (the header keeps the rest).
 * `flow` may be a function (evaluated on render) or null/undefined (nothing drawn).
 */
const TONES = {
  default: "border-border bg-muted/30",
  muted: "border-border bg-muted/40 text-muted-foreground",
  warning: "border-amber-500/40 bg-amber-500/10",
  danger: "border-red-500/40 bg-red-500/10",
};

function StepDot(props: { state: string; index: number }) {
  return (
    <span
      class={cn(
        "flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-medium",
        props.state === "done" && "border-primary bg-primary text-primary-foreground",
        props.state === "current" && "border-primary bg-background text-primary ring-4 ring-primary/15",
        props.state === "todo" && "border-border bg-background text-muted-foreground",
        props.state === "skipped" && "border-dashed border-border bg-background text-muted-foreground"
      )}
    >
      <Show when={props.state === "done"} fallback={props.index + 1}><CheckIcon class="size-3.5" /></Show>
    </span>
  );
}

function Steps(props: { steps: any[] }) {
  return (
    <ol class="flex min-w-0 items-start gap-2 overflow-x-auto pb-1" aria-label="Progress">
      <For each={props.steps}>
        {(step, i) => (
          <>
            <Show when={i() > 0}>
              <li aria-hidden="true" class={cn(
                "mt-3 h-px min-w-6 flex-1",
                ["done", "current"].includes(step.state) ? "bg-primary" : "bg-border",
                step.state === "skipped" && "border-t border-dashed border-border bg-transparent"
              )} />
            </Show>
            <li class="flex shrink-0 items-start gap-2" aria-current={step.state === "current" ? "step" : undefined}>
              <StepDot state={step.state} index={i()} />
              <span class="flex flex-col leading-tight">
                <span class={cn(
                  "text-sm",
                  step.state === "current" ? "font-semibold text-foreground" : "text-muted-foreground",
                  step.state === "done" && "text-foreground",
                  step.state === "skipped" && "line-through decoration-muted-foreground/50"
                )}>
                  {step.label}
                </span>
                <Show when={step.hint}><span class="text-xs text-muted-foreground">{step.hint}</span></Show>
              </span>
            </li>
          </>
        )}
      </For>
    </ol>
  );
}

function Next(props: { next: any }) {
  const actions = () => normalizeActions(props.next.actions);
  const primary = () => actions().find((a) => a.primary);
  const links = () => (props.next.links || []).filter((l) => l?.to && l?.label);

  return (
    <div class={cn("flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-center", TONES[props.next.tone] || TONES.default)}>
      <div class="min-w-0 flex-1 space-y-1">
        <p class="text-sm font-semibold text-foreground">{props.next.title}</p>
        <Show when={props.next.description}><p class="text-sm text-muted-foreground">{props.next.description}</p></Show>
        <Show when={links().length > 0}>
          <p class="flex flex-wrap gap-x-3 text-sm">
            <For each={links()}>{(l) => <Link to={l.to} variant="link" class="h-auto p-0">{l.label}</Link>}</For>
          </p>
        </Show>
      </div>
      <Show when={actions().length > 0}>
        <div class="flex shrink-0 flex-wrap items-center gap-2 [&_:is(a,button)]:h-9">
          {/* The step's main action last, where the eye ends (like a dialog's OK). */}
          <For each={actions().filter((a) => a !== primary())}>{(a) => <ActionButton action={a} variant="outline" />}</For>
          <Show when={primary()}><ActionButton action={primary()} variant="default" /></Show>
        </div>
      </Show>
    </div>
  );
}

export function DocumentFlow() {
  const options = useViewOptions();
  const value = () => {
    const flow = options.flow;
    return typeof flow === "function" ? flow() : flow;
  };

  return (
    <Show when={value() && (value().steps?.length || value().next)}>
      <section data-print-hide class="flex flex-col gap-3 rounded-xl border bg-card p-3">
        <Show when={value().steps?.length > 0}><Steps steps={value().steps} /></Show>
        <Show when={value().next}><Next next={value().next} /></Show>
      </section>
    </Show>
  );
}
