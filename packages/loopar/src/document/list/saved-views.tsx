import { createEffect, createSignal, For, Show } from "solid-js";
import loopar from "loopar";
import { BookmarkIcon, Loader2, MailIcon, Trash2Icon, UsersIcon } from "@@tools/icons";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@cn/components/ui/select";
import { Popover, PopoverTrigger, PopoverContent } from "@cn/components/ui/popover";
import { Button } from "@cn/components/ui/button";
import { Input } from "@cn/components/ui/input";
import { Checkbox } from "@cn/components/ui/checkbox";
import { useWorkspace } from "@workspace/workspace-context";
import { queryOf } from "@@table/list-url";
import { REPORT_PARAMS } from "@global/list-report";
import { __ } from "@global/i18n";

const SAVED_VIEW = "Saved View";

// Labels are functions: translated on render, in the page's language.
const SCHEDULES = {
  none: () => __("Never"),
  daily: () => __("Every day"),
  weekly: () => __("Every Monday"),
  monthly: () => __("The 1st of every month"),
};

/** Email schedule of one of the user's own views: when, and to whom (default: the user). */
function ScheduleForm(props: { view: any; onSaved: () => void }) {
  const [schedule, setSchedule] = createSignal(props.view.email_schedule || "none");
  const [to, setTo] = createSignal(props.view.email_to || "");
  const [saving, setSaving] = createSignal(false);

  const save = async (e?) => {
    e.preventDefault();
    setSaving(true);
    try {
      await loopar.call(SAVED_VIEW, "schedule", { body: { name: props.view.name, schedule: schedule(), to: to() }, freeze: false });
      props.onSaved();
    } catch {
      // The error toast already says why.
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} class="mb-1 ml-2 flex flex-col gap-2 rounded-md border bg-muted/30 p-2">
      <div class="text-xs text-muted-foreground">{__("Send this view by email (a table, and the whole of it as CSV)")}</div>
      <Select value={schedule()} onValueChange={setSchedule}>
        <SelectTrigger class="h-8"><SelectValue /></SelectTrigger>
        <SelectContent>
          <For each={Object.entries(SCHEDULES)}>{([key, label]) => <SelectItem value={key}>{label()}</SelectItem>}</For>
        </SelectContent>
      </Select>
      <Show when={schedule() !== "none"}>
        <Input class="h-8" value={to()} placeholder={__("Emails, separated by commas (empty: yours)")} onInput={(e) => setTo(e.currentTarget.value)} />
      </Show>
      <div class="flex justify-end">
        <Button type="submit" class="h-8" disabled={saving()}>{__("Save")}</Button>
      </div>
    </form>
  );
}

/** What a saved view keeps of the list's URL: filters, sort and — on the Report view — the report. */
function currentQuery(url?, viewType?) {
  const params = queryOf(url);
  ["page", "preloaded", "workspace", ...(viewType === "Report" ? [] : REPORT_PARAMS)].forEach((key) => params.delete(key));
  return params.toString();
}

/**
 * Saved views of a list (core/document/saved-views.ts): a menu to open one —
 * its filters, sort, view type and report — and to save the list as it is
 * now, for oneself or shared with everyone who can open the list.
 */
export function SavedViewsMenu(props: { Document: any; viewType: string; applyView: (view: any) => void }) {
  const entity = () => props.Document.Entity?.name;
  const workspace = useWorkspace();
  const [open, setOpen] = createSignal(false);
  const [state, setState] = createSignal<{ loading: boolean; views: any[] }>({ loading: false, views: [] });
  const [title, setTitle] = createSignal("");
  const [shared, setShared] = createSignal(false);
  const [saving, setSaving] = createSignal(false);
  // The view whose email schedule is being edited.
  const [scheduling, setScheduling] = createSignal<string | null>(null);

  const load = () => {
    setState((s) => ({ ...s, loading: true }));
    loopar.call(SAVED_VIEW, "views", { query: { entity: entity() }, freeze: false, notifyError: false })
      .then((r) => setState({ loading: false, views: r?.views || [] }))
      .catch(() => setState({ loading: false, views: [] }));
  };

  createEffect(() => open() && entity(), (watch) => { if (watch) load(); });

  const query = () => currentQuery(workspace.pathname, props.viewType);
  const isCurrent = (view?) => view.view_type === props.viewType && view.query === query();

  const save = async (e?) => {
    e?.preventDefault();
    if (!title().trim() || saving()) return;
    setSaving(true);
    try {
      await loopar.call(SAVED_VIEW, "save", { body: { entity: entity(), title: title(), query: query(), view_type: props.viewType, shared: shared() ? 1 : 0 }, freeze: false });
      setTitle("");
      setShared(false);
      load();
    } catch {
      // The error toast already says why.
    } finally {
      setSaving(false);
    }
  };

  const remove = async (view?) => {
    try {
      await loopar.call(SAVED_VIEW, "remove", { body: { name: view.name }, freeze: false });
      load();
    } catch {
      // The error toast already says why.
    }
  };

  return (
    <Popover open={open()} onOpenChange={setOpen} placement="bottom-end">
      <PopoverTrigger as={Button} class="px-2" variant="secondary" title={__("Saved views")} aria-label={__("Saved views")}>
        <BookmarkIcon />
        {/* Shown when the toolbar folds into its menu (phones), like the view switch. */}
        <span class="lp-menu-label pl-1">{__("Saved views")}</span>
      </PopoverTrigger>
      <PopoverContent class="w-80 p-3">
        <div class="mb-2 flex items-center gap-2 text-sm font-medium">
          {__("Saved views")}
          <Show when={state().loading}><Loader2 class="size-3.5 animate-spin text-muted-foreground" /></Show>
        </div>

        <Show when={state().views.length === 0 && !state().loading}>
          <p class="mb-3 text-sm text-muted-foreground">{__("No saved views yet. Set filters, sort or a report and save it here.")}</p>
        </Show>

        <ul class="mb-3 flex max-h-64 flex-col gap-0.5 overflow-y-auto empty:hidden">
          <For each={state().views}>
            {(view) => (
              <li class="flex flex-col">
                <div class="group flex items-center gap-1">
                  <button
                    type="button"
                    class={`flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent ${isCurrent(view) ? "bg-accent/60 font-medium" : ""}`}
                    onClick={() => { setOpen(false); props.applyView(view); }}
                  >
                    <span class="min-w-0 flex-1 truncate">{view.title}</span>
                    <Show when={view.shared}><UsersIcon class="size-3.5 shrink-0 text-muted-foreground" aria-label={__("Shared")} /></Show>
                    <span class="shrink-0 text-xs text-muted-foreground">{__(view.view_type === "Kanban" ? "Board" : view.view_type)}</span>
                  </button>
                  <Show when={view.mine}>
                    <button
                      type="button"
                      class={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md hover:bg-accent hover:text-foreground hover:opacity-100 ${view.email_schedule && view.email_schedule !== "none" ? "text-primary" : "text-muted-foreground opacity-60"}`}
                      title={__("Send by email on a schedule")} aria-label={__("Send by email on a schedule")}
                      onClick={() => setScheduling((current) => (current === view.name ? null : view.name))}
                    >
                      <MailIcon class="size-3.5" />
                    </button>
                    <button
                      type="button"
                      class="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground opacity-60 hover:bg-accent hover:text-foreground hover:opacity-100"
                      title={__("Remove this view")} aria-label={__("Remove this view")}
                      onClick={() => remove(view)}
                    >
                      <Trash2Icon class="size-3.5" />
                    </button>
                  </Show>
                </div>
                <Show when={scheduling() === view.name}>
                  <ScheduleForm view={view} onSaved={() => { setScheduling(null); load(); }} />
                </Show>
              </li>
            )}
          </For>
        </ul>

        <form onSubmit={save} class="flex flex-col gap-2 border-t pt-3">
          <div class="text-xs text-muted-foreground">{__("Save the list as it is now")}</div>
          <div class="flex items-center gap-2">
            <Input class="h-9" value={title()} maxlength={80} placeholder={__("View name")} onInput={(e) => setTitle(e.currentTarget.value)} />
            <Button type="submit" class="h-9" disabled={!title().trim() || saving()}>{__("Save")}</Button>
          </div>
          <label class="flex items-center gap-2 text-sm">
            <Checkbox checked={shared()} onCheckedChange={(checked) => setShared(!!checked)} />
            {__("Share with everyone who can open this list")}
          </label>
        </form>
      </PopoverContent>
    </Popover>
  );
}
