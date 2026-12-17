import { createEffect, Show } from 'solid-js';
import { useDocument } from '@loopar/document';
import { useJob } from '@@components/job-progress';
import { Loader2Icon, TriangleAlertIcon } from '@@tools/icons';
import { __ } from "loopar";

// While a failed update waits for its next attempt, the page reloads now and
// then: the load after the server's retry window starts the update again.
const FAILED_RELOAD_MS = 60 * 1000;

/**
 * The workspace needs an update to work. The server starts it on the first
 * page load (System/update) and hands every visitor the running job: this
 * page only says "updating" and, when the job ends, goes back to where the
 * visitor was headed (`?redirect=`).
 */
export default function UpdateForm() {
  const document = useDocument();
  const job = useJob(document?.Document?.running_job || null, { entity: "System", realtime: false });
  const state = () => job()?.state;
  const failed = () => state() === 'failed' || !job();

  createEffect(
    () => [state(), !!job()] as const,
    ([s, has]) => {
      if (s === 'completed') {
        const back = new URLSearchParams(window.location.search).get('redirect');
        const timer = setTimeout(() => window.location.replace(back || '/desk'), 800);
        return () => clearTimeout(timer);
      }
      if (s === 'failed' || !has) {
        const timer = setTimeout(() => window.location.reload(), FAILED_RELOAD_MS);
        return () => clearTimeout(timer);
      }
    },
  );

  return (
    <div class="mx-auto flex w-full max-w-md flex-col items-center gap-4 p-6 text-center">
      <Show when={failed()} fallback={<Loader2Icon class="h-8 w-8 animate-spin text-primary" />}>
        <TriangleAlertIcon class="h-8 w-8 text-amber-500" />
      </Show>
      <div class="space-y-1">
        <h2 class="text-xl font-semibold tracking-tight">{failed() ? __("We'll be back shortly") : __("Updating the system")}</h2>
        <p class="text-sm text-muted-foreground">
          {failed()
            ? __("The system is under maintenance. This page will retry automatically.")
            : state() === 'completed'
              ? __("Done. Taking you back…")
              : __("This only takes a moment. You'll be taken back automatically when it's done.")}
        </p>
      </div>
      <Show when={!failed() && typeof job()?.percent === 'number'}>
        <div class="h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div class="h-full bg-primary transition-all" style={{ width: `${Math.max(3, job().percent)}%` }} />
        </div>
      </Show>
    </div>
  );
}
