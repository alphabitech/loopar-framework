import { createMemo, createSignal, For, Match, Show, Switch } from "solid-js";
import loopar from "loopar";
import { Loader2, PencilLineIcon } from "@@tools/icons";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@cn/components/ui/dialog";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@cn/components/ui/select";
import { Input } from "@cn/components/ui/input";
import { Button } from "@cn/components/ui/button";
import { useWorkspace } from "@workspace/workspace-context";
import { isImportableField } from "@global/list-import";
import { filterKind } from "@global/list-filters";
import { parseOptionLines } from "@global/select-options";
import { __ } from "@global/i18n";
import { useTable } from "./table-context";

/**
 * Bulk actions on the selected records (core/document/list-bulk.ts): set one
 * field to the same value on all of them (`{Entity}/bulkUpdate`) or, on
 * entities with a workflow, run one of its actions (`{Entity}/bulkTransition`).
 * Records fail on their own; the rest are done.
 */
export function BulkEditDialog(props: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const table = useTable();
  const workspace = useWorkspace();
  const entity = () => table.Document?.Entity?.name;

  const fields = createMemo(() => {
    const seen = new Set<string>();
    return table.baseColumns()
      .filter((el) => el?.data?.name && el.data.name !== "name" && !el.isCustom && el.data.write_policy !== "create_only"
        && isImportableField(el) && !seen.has(el.data.name) && seen.add(el.data.name))
      .map((el) => ({ name: el.data.name, label: el.data.label || el.data.name, element: el.element, kind: filterKind(el), data: el.data }));
  });

  // Workflow actions that need nothing else from the user.
  const actions = createMemo(() => {
    const seen = new Set<string>();
    return (table.Document?.workflow?.board || [])
      .filter((t) => t.action && !(t.required_fields || []).length && !seen.has(t.action) && seen.add(t.action))
      .map((t) => t.action as string);
  });

  const canUpdate = () => fields().length > 0 && !!workspace.award(entity(), "update");
  const canTransition = () => actions().length > 0 && !!workspace.award(entity(), "transition");

  const [field, setField] = createSignal("", { ownedWrite: true });
  const [value, setValue] = createSignal("", { ownedWrite: true });
  const [action, setAction] = createSignal("", { ownedWrite: true });
  const [busy, setBusy] = createSignal<string | null>(null, { ownedWrite: true });
  const [result, setResult] = createSignal<any>(null, { ownedWrite: true });
  const [issue, setIssue] = createSignal<string | null>(null, { ownedWrite: true });

  const meta = () => fields().find((f) => f.name === field());
  const options = () => {
    const m = meta();
    return m && ["select", "radio_group"].includes(m.element) && typeof m.data.options === "string"
      ? parseOptionLines(m.data.options).filter((o) => o.value !== "")
      : null;
  };

  const run = async (kind: string, body: Record<string, any>) => {
    setBusy(kind);
    setIssue(null);
    setResult(null);
    try {
      const response = await loopar.call(entity(), kind, { body: { names: table.selectedRows, ...body }, freeze: false, notifyError: false });
      setResult(response);
      if (response.done) workspace.refresh();
    } catch (e) {
      setIssue(e?.message || __("The action could not be done."));
    } finally {
      setBusy(null);
    }
  };

  const valueReady = () => !!meta() && (meta().kind === "bool" ? value() !== "" : String(value()).trim() !== "");

  return (
    <Dialog open={props.open} onOpenChange={(next) => { if (!next) { setResult(null); setIssue(null); } props.onOpenChange(next); }}>
      <DialogContent class="max-h-[85vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle class="flex items-center gap-2"><PencilLineIcon class="size-4" />{__("Edit {0} selected", [table.selectedRows.length])}</DialogTitle>
          <DialogDescription>{__("The change is applied to each selected record, as if it were edited in its form.")}</DialogDescription>
        </DialogHeader>

        <Show when={canUpdate()}>
          <div class="flex flex-col gap-2 rounded-md border p-3">
            <div class="text-sm font-medium">{__("Set a field")}</div>
            <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Select value={field() || undefined} onValueChange={(name) => { setField(name); setValue(""); }}>
                <SelectTrigger class="h-9"><SelectValue placeholder={__("Field")} /></SelectTrigger>
                <SelectContent>
                  <For each={fields()}>{(f) => <SelectItem value={f.name}>{__(f.label)}</SelectItem>}</For>
                </SelectContent>
              </Select>

              <Switch fallback={<div />}>
                <Match when={meta()?.kind === "bool"}>
                  <Select value={value() || undefined} onValueChange={setValue}>
                    <SelectTrigger class="h-9"><SelectValue placeholder={__("Value")} /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="1">{__("Yes")}</SelectItem>
                      <SelectItem value="0">{__("No")}</SelectItem>
                    </SelectContent>
                  </Select>
                </Match>
                <Match when={meta() && options()}>
                  <Select value={value() || undefined} onValueChange={setValue}>
                    <SelectTrigger class="h-9"><SelectValue placeholder={__("Value")} /></SelectTrigger>
                    <SelectContent>
                      <For each={options()}>{(o) => <SelectItem value={String(o.value)}>{__(o.label ?? o.value)}</SelectItem>}</For>
                    </SelectContent>
                  </Select>
                </Match>
                <Match when={meta()}>
                  <Input
                    class="h-9"
                    type={meta().kind === "date" ? "date" : meta().kind === "number" ? "number" : "text"}
                    value={value()}
                    placeholder={meta().element === "connection" ? __("Name or title of the record") : __("Value")}
                    onInput={(e) => setValue(e.currentTarget.value)}
                  />
                </Match>
              </Switch>
            </div>
            <div class="flex justify-end">
              <Button type="button" class="h-9" disabled={!valueReady() || !!busy()} onClick={() => run("bulkUpdate", { field: field(), value: value() })}>
                <Show when={busy() === "bulkUpdate"}><Loader2 class="mr-1 size-4 animate-spin" /></Show>
                {__("Apply to {0} records", [table.selectedRows.length])}
              </Button>
            </div>
          </div>
        </Show>

        <Show when={canTransition()}>
          <div class="flex flex-col gap-2 rounded-md border p-3">
            <div class="text-sm font-medium">{__("Change state")}</div>
            <div class="flex items-center gap-2">
              <Select value={action() || undefined} onValueChange={setAction}>
                <SelectTrigger class="h-9 flex-1"><SelectValue placeholder={__("Action")} /></SelectTrigger>
                <SelectContent>
                  <For each={actions()}>{(name) => <SelectItem value={name}>{__(name)}</SelectItem>}</For>
                </SelectContent>
              </Select>
              <Button type="button" class="h-9" disabled={!action() || !!busy()} onClick={() => run("bulkTransition", { action: action() })}>
                <Show when={busy() === "bulkTransition"}><Loader2 class="mr-1 size-4 animate-spin" /></Show>
                {__("Run")}
              </Button>
            </div>
          </div>
        </Show>

        <Show when={!canUpdate() && !canTransition()}>
          <p class="text-sm text-muted-foreground">{__("There is nothing you can change in bulk on this list.")}</p>
        </Show>

        <Show when={issue()}><p class="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm">{issue()}</p></Show>

        <Show when={result()}>
          {(r) => (
            <div class="rounded-md border p-3 text-sm">
              <div class="flex flex-wrap gap-x-4 tabular-nums">
                <span>{__("Done: {0}", [r().done])}</span>
                <span class={r().failed ? "text-destructive" : "text-muted-foreground"}>{__("With errors: {0}", [r().failed])}</span>
              </div>
              <Show when={r().issues?.length > 0}>
                <ul class="mt-2 max-h-40 space-y-1 overflow-y-auto border-t pt-2 text-xs">
                  <For each={r().issues}>{(i: any) => <li><span class="font-medium">{i.name}:</span> {i.message}</li>}</For>
                </ul>
              </Show>
            </div>
          )}
        </Show>
      </DialogContent>
    </Dialog>
  );
}
