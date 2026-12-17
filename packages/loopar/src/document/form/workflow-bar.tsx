import { createSignal, For, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import loopar from "loopar";
import { cn } from "@cn/lib/utils";
import { EntryModal } from "@loopar/entry-modal-host";
import { __ } from "@global/i18n";

/** Badge colors for workflow states (theme-friendly, light and dark). */
export const STATE_COLORS = {
  gray: "bg-muted text-muted-foreground border-border",
  blue: "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30",
  amber: "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30",
  green: "bg-green-500/10 text-green-700 dark:text-green-400 border-green-500/30",
  red: "bg-red-500/10 text-red-700 dark:text-red-400 border-red-500/30",
  violet: "bg-violet-500/10 text-violet-700 dark:text-violet-400 border-violet-500/30",
};

export function StateBadge(props: { state: any; color?: string; class?: string }) {
  return (
    <span class={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium",
      STATE_COLORS[props.color] || STATE_COLORS.gray, props.class)}>
      <span class="size-1.5 rounded-full bg-current" />
      {props.state}
    </span>
  );
}

/** Flattened field definitions of a doc structure, by name. */
function fieldsByName(docStructure?) {
  const out: Record<string, any> = {};
  const walk = (nodes = []) => nodes.forEach((el) => {
    if (el.data?.name) out[el.data.name] = el;
    walk(el.elements);
  });
  walk(loopar.utils.JSONparse(docStructure, []));
  return out;
}

const SELECT_CLASS = "flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm";

/** Inputs for a transition's required fields; writes into `values` (a plain object). */
function TransitionFields(props: { fields: string[]; defs: Record<string, any>; values: Record<string, any>; current?: Record<string, any> }) {
  return (
    <div class="space-y-3 text-left">
      <For each={props.fields}>
        {(name) => {
          const el = props.defs[name] || { element: "input", data: { name } };
          const data: Record<string, any> = el.data || {};
          const label = data.label || name;
          const options = String(data.options || "").split("\n").filter(Boolean);
          const initial = props.values[name] ?? props.current?.[name] ?? "";
          const set = (e?) => { props.values[name] = e.currentTarget.value; };
          const id = `wf_${name}`;

          const input = (): JSX.Element => {
            if (el.element === "select" && options.length > 1) {
              return (
                <select id={id} class={SELECT_CLASS} value={initial} onChange={set}>
                  <option value="">{__("Select")} {label}</option>
                  <For each={options}>
                    {(o) => {
                      const [value, text] = o.split(":");
                      return <option value={value}>{text || value}</option>;
                    }}
                  </For>
                </select>
              );
            }
            if (el.element === "textarea" || el.element === "markdown_input") {
              return <textarea id={id} class={cn(SELECT_CLASS, "h-24 py-2")} value={initial} onInput={set} />;
            }
            const type = el.element === "date" ? "date" : el.element === "date_time" ? "datetime-local" : "text";
            return <input id={id} type={type} class={SELECT_CLASS} value={initial} onInput={set} />;
          };

          return (
            <label for={id} class="block space-y-1.5">
              <span class="text-sm font-medium">{label}</span>
              {input()}
            </label>
          );
        }}
      </For>
    </div>
  );
}

/**
 * Runs a workflow transition: asks the transition's required fields (or its
 * confirm message), calls `{Entity}/transition` and refreshes, or navigates
 * where the transition's method says. Shared by the form and the Kanban board.
 */
export function runTransition({ entity, name, transition, docStructure, current, onDone, onOpen }: Record<string, any>) {
  const send = (values: Record<string, any> = {}) => {
    // Submit / Cancel / Amend of submittable records go to `lifecycle`.
    loopar.call(entity, transition.endpoint || "transition", {
      query: { name },
      body: { action: transition.action, values: JSON.stringify(values) },
      success: (r?) => {
        // A document the transition created (worker, opportunity…) opens in
        // a modal when the caller can host one, so the user stays where they
        // are. The caller refreshes when the modal closes: refreshing now
        // would remount the form and drop the modal.
        if (r?.navigate && onOpen) return onOpen(r.navigate, r);
        onDone ? onDone(r) : loopar.refresh();
        if (r?.navigate) loopar.navigate(r.navigate);
      },
    });
  };

  const fields = transition.required_fields || [];
  if (fields.length) {
    const values: Record<string, any> = {};
    loopar.dialog({
      type: "confirm",
      title: transition.action,
      content: () => (
        <div class="space-y-3">
          <Show when={transition.confirm}><p class="text-sm text-muted-foreground">{transition.confirm}</p></Show>
          <TransitionFields fields={fields} defs={fieldsByName(docStructure)} values={values} current={current} />
        </div>
      ),
      ok: () => send(values),
    });
    return;
  }

  if (transition.confirm) return loopar.confirm(transition.confirm, () => send());
  send();
}

/**
 * The record's workflow in the header: its state (a badge next to the title)
 * and one action per available transition — `style: primary` is the record's
 * main action, `destructive` sits last in "Actions". `modal` hosts a document
 * a transition opens; render it once. Getters: read them where used.
 */
export function useWorkflowActions(Document: () => Record<string, any>) {
  const [opened, setOpened] = createSignal<string | null>(null);
  const workflow = () => (Document()?.isNew ? null : Document()?.workflow);

  return {
    get state() { return workflow() || null; },
    get actions() {
      const doc = Document() || {};
      const wf = workflow();
      if (!wf) return [];
      return (wf.transitions || []).map((t) => ({
        key: `__wf_${t.action}`,
        label: t.action,
        primary: t.style === "primary",
        danger: t.style === "destructive",
        group: "workflow",
        onClick: (e?) => {
          e?.preventDefault?.();
          // An extension's form runs its base record's workflow (document/entity-extensions.ts).
          runTransition({
            entity: wf.entity || doc.Entity?.name,
            name: doc.name,
            transition: t,
            docStructure: wf.doc_structure || doc.Entity?.doc_structure,
            current: wf.data || doc.data,
            onOpen: setOpened,
          });
        },
      }));
    },
    modal: () => (
      <Show when={opened()}>
        {(path) => <EntryModal initialPath={path()} onClose={() => { setOpened(null); loopar.refresh(); }} />}
      </Show>
    ),
  };
}
