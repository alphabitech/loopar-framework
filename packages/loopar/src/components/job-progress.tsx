'use strict';

import loopar, { useRealtime, __ } from "loopar";
import { createEffect, createSignal, For, Match, onSettled, Show, Switch, type Accessor } from "solid-js";
import { cn } from "@cn/lib/utils";
import { Link } from "@link";
import { CheckCircle2Icon, CheckIcon, Loader2Icon, TriangleAlertIcon, XCircleIcon, XIcon } from "@@tools/icons";
import { LoopSocket } from "@services/realtime/LoopSocket";

/**
 * Following a background job (core/jobs) from the browser. The server sends
 * the job's state and new log lines to `user:<me>` (action `job`); the full
 * log is read once from the entity's `job` action.
 *
 *   useJobEvents(handler)                    every job event of this user
 *   <JobProgress job={job} entity="App Manager" />
 *   openJobProgress(job, { entity })         the same, in a dialog that can be
 *                                            closed: the job keeps running
 *
 * Realtime is the fast path. While a job is active its state is also read
 * from the server: every few seconds when the socket is down (or there is no
 * user to route events to, as in the setup wizard), and only after a long
 * silence when it is up (a socket connected but not in the room).
 * `endpoint`: where to read the job — { entity, action } (default action "job").
 */

const POLL_MS = 2000;
const QUIET_MS = 2500;
const QUIET_CONNECTED_MS = 8000;

/** Should a follower read the job from the server now? */
export function shouldPoll(lastEventAt?, { realtime = true }: Record<string, any> = {}) {
  const quiet = Date.now() - (lastEventAt || 0);
  if (!realtime || !LoopSocket.connected) return true;
  return quiet >= QUIET_CONNECTED_MS;
}

const ACTIVE = ["queued", "running"];
export const isActiveJob = (job?) => !!job && ACTIVE.includes(job.state);

const userChannel = () => (typeof window !== "undefined" && window.__user__ ? `user:${window.__user__}:job` : null);

/** Every job event of the signed-in user (null handler = not listening). */
export function useJobEvents(handler?) {
  useRealtime(userChannel(), handler);
}

/** One job, kept up to date: the initial read plus the realtime events. */
export function useJob(initial?, options: { entity?: string; action?: string; realtime?: boolean } = {}): Accessor<any> {
  const action = options.action ?? "job";
  const realtime = options.realtime ?? true;
  const [job, setJob] = createSignal<any>(initial || null, { ownedWrite: true });
  const id = initial?.id;
  // Plain mirror: the poller reads the latest state between flushes.
  let current = initial || null;
  let lastEvent = 0;
  const update = (fn: (prev: any) => any) => { current = fn(current); setJob(current); };

  onSettled(() => {
    if (!id || !options.entity) return;
    let alive = true;
    // The server's copy is complete (state + whole log): it replaces ours.
    // Silent: a poll that fails (a busy server mid-install) just tries again.
    const read = () => loopar.call(options.entity, action, { query: { id }, freeze: false, notifyError: false })
      .then((r) => { if (alive && r?.job) update((prev) => ({ ...prev, ...r.job })); })
      .catch((e) => {
        // The server no longer knows the job (the core restarted while it
        // ran): it won't report again, so stop waiting for it.
        if (!alive || (e?.code ?? e?.status) !== 404) return;
        update((prev) => isActiveJob(prev)
          ? { ...prev, state: "failed", error: __("The job was interrupted: the server restarted while it ran.") }
          : prev);
      });

    read();
    const timer = setInterval(() => {
      if (!isActiveJob(current)) return;
      if (Date.now() - lastEvent < QUIET_MS) return;
      if (shouldPoll(lastEvent, { realtime })) read();
    }, POLL_MS);
    return () => { alive = false; clearInterval(timer); };
  });

  useJobEvents((event) => {
    if (!event || event.id !== id) return;
    lastEvent = Date.now();
    update((prev) => {
      const { lines = [], ...state } = event;
      return { ...(prev || {}), ...state, log: [...(prev?.log || []), ...lines] };
    });
  });

  return job;
}

/** "6.2 s" / "1 min 4 s", or null without both ends. */
function formatDuration(start?, end?) {
  if (!start || !end || end < start) return null;
  const s = (end - start) / 1000;
  if (s < 60) return `${s < 10 ? s.toFixed(1) : Math.round(s)} s`;
  return `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`;
}

const LEVEL_CLASS = {
  step: "text-foreground font-medium",
  warn: "text-amber-500",
  error: "text-red-500",
  info: "text-foreground/80",
};

/**
 * A log line's mark: what is done reads as done. The step still running (the
 * last one while the job is active) spins; finished steps and done items get
 * a check; warnings and errors their own sign.
 */
function LineMark(props: { line: Record<string, any>; running: boolean; failedHere: boolean }) {
  const cls = "mt-[3px] h-3 w-3 flex-shrink-0";
  return (
    <Switch fallback={<CheckIcon class={cn(cls, props.line.level === "step" ? "text-emerald-500" : "text-emerald-500/70")} />}>
      <Match when={props.line.level === "error" || props.failedHere}><XIcon class={cn(cls, "text-red-500")} /></Match>
      <Match when={props.line.level === "warn"}><TriangleAlertIcon class={cn(cls, "text-amber-500")} /></Match>
      <Match when={props.running}><Loader2Icon class={cn(cls, "animate-spin text-primary")} /></Match>
    </Switch>
  );
}

export function JobProgress(props: { job?: any; entity?: string; action?: string; realtime?: boolean; closable?: boolean; onEnd?: (job: any) => void }) {
  const live = useJob(props.job, { entity: props.entity, action: props.action, realtime: props.realtime });
  const job = (): Record<string, any> => live() || props.job || {};
  const log = (): any[] => job().log || [];
  let logEl!: HTMLDivElement;

  // Once, when the job ends (the page decides what comes next).
  let ended = false;
  createEffect(
    () => job().state,
    (state) => {
      if (ended || !state || isActiveJob(job())) return;
      ended = true;
      props.onEnd?.(job());
    },
  );

  // Follow the end of the log unless the user scrolled up to read. Whether to
  // follow is decided on scroll (before new lines grow the box), so a burst
  // of lines can't push the bottom out of reach.
  let follow = true;
  const onLogScroll = (e) => {
    const el = e.currentTarget;
    follow = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
  };
  // The step in progress (or the one that failed): the last step line.
  const lastStepIndex = () => log().findLastIndex((line) => line.level === "step");
  createEffect(
    () => [log().length, log()[log().length - 1]],
    () => { if (logEl && follow) logEl.scrollTop = logEl.scrollHeight; },
  );

  const progress = (): Record<string, any> => job().progress || {};
  const active = () => isActiveJob(job());
  const failed = () => job().state === "failed";
  const completed = () => job().state === "completed";
  // Overall percent from the server (phases); a bare counter otherwise.
  const percent = () => {
    const { done = 0, total = 0 } = progress();
    return completed() || failed() ? 100
      : job().percent != null ? job().percent
      : total ? Math.min(99, Math.round((done / total) * 100))
      // Queued / just started: an empty bar, never a guess that later goes back.
      : 0;
  };
  const duration = () => formatDuration(job().startedAt, job().finishedAt);

  return (
    <div class="space-y-3 text-left">
      <div class="flex items-center gap-2 text-sm">
        <Show when={active()}><Loader2Icon class="h-4 w-4 flex-shrink-0 animate-spin text-primary" /></Show>
        <Show when={completed()}><CheckCircle2Icon class="h-4 w-4 flex-shrink-0 text-emerald-500" /></Show>
        <Show when={failed()}><XCircleIcon class="h-4 w-4 flex-shrink-0 text-red-500" /></Show>
        <span class={cn("min-w-0 flex-1 truncate", failed() && "text-red-500")}>
          {failed() ? __("Failed") : completed() ? __("Finished") : (job().step || __("Starting…"))}
        </span>
        <Show when={active()}><span class="flex-shrink-0 font-mono text-xs text-muted-foreground">{percent()}%</span></Show>
      </div>

      <div class="h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <div
          class={cn(
            "h-full rounded-full transition-[width] duration-500",
            failed() ? "bg-red-500" : completed() ? "bg-emerald-500" : "bg-primary",
            // Steps without a counter (snapshot, rebuild…) keep pulsing.
            active() && !job().progress && "animate-pulse"
          )}
          style={{ width: `${percent()}%` }}
        />
      </div>
      <Show when={active() && progress().label}>
        <p class="truncate font-mono text-[11px] text-muted-foreground" title={progress().label}>
          {progress().done ?? 0}/{progress().total ?? 0} · {progress().label}
        </p>
      </Show>

      <div
        ref={logEl}
        onScroll={onLogScroll}
        class="max-h-72 min-h-24 overflow-y-auto rounded-md border bg-black/30 p-2 font-mono text-[11px] leading-relaxed"
      >
        <Show when={log().length} fallback={<span class="text-muted-foreground">{__("Waiting for the first steps…")}</span>}>
          <For each={log()}>{(line, i) => (
            <div class={cn("flex items-start gap-1.5", LEVEL_CLASS[line.level] || LEVEL_CLASS.info)}>
              <LineMark line={line} running={active() && i() === lastStepIndex()} failedHere={failed() && i() === lastStepIndex()} />
              <span class="min-w-0 whitespace-pre-wrap break-words">{line.message}</span>
            </div>
          )}</For>
        </Show>
      </div>

      {/* The outcome, impossible to miss: the log above is the detail. */}
      <Show when={completed()}>
        <div role="status" class="flex items-center gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 animate-in fade-in-0 slide-in-from-bottom-1">
          <CheckCircle2Icon class="h-6 w-6 flex-shrink-0 text-emerald-500" />
          <div class="min-w-0">
            <p class="font-medium text-emerald-600 dark:text-emerald-400">{__("{0} completed", [job().title || __("Job")])}</p>
            <Show when={duration()}><p class="text-xs text-muted-foreground">{__("Took {0}", [duration()])}</p></Show>
          </div>
        </div>
      </Show>
      <Show when={failed()}>
        <div role="alert" class="flex items-start gap-3 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 animate-in fade-in-0 slide-in-from-bottom-1">
          <XCircleIcon class="mt-0.5 h-6 w-6 flex-shrink-0 text-red-500" />
          <div class="min-w-0">
            <p class="font-medium text-red-600 dark:text-red-400">{__("{0} failed", [job().title || __("Job")])}</p>
            <Show when={job().error}><p class="break-words text-xs text-muted-foreground">{job().error}</p></Show>
            <Show when={job().errorLink?.to}>
              <Link to={job().errorLink.to} variant="outline" size="sm" class="mt-2 h-7 px-2 text-xs">{__(job().errorLink.label)}</Link>
            </Show>
          </div>
        </div>
      </Show>

      <Show when={active() && props.closable !== false}>
        <p class="text-xs text-muted-foreground">
          {__("You can close this window: the job keeps running and you'll be notified when it ends.")}
        </p>
      </Show>
    </div>
  );
}

/** The job's progress in a dialog; closing it leaves the job running. */
export function openJobProgress(job?, { entity }: Record<string, any> = {}) {
  if (!job?.id) return;
  loopar.dialog({
    id: `job-${job.id}`,
    title: job.title || __("Background job"),
    size: "lg",
    content: () => <JobProgress job={job} entity={entity} />,
    buttons: [{ name: "close", text: __("Close"), variant: "secondary", dismiss: true, onClick: () => {} }],
  });
}
