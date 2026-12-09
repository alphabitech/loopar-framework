import { useEffect } from 'react';
import { useDocument } from '@loopar/document';
import { useJob } from '@@components/job-progress';
import { Loader2Icon, TriangleAlertIcon } from 'lucide-react';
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
  const { Document }: Record<string, any> = useDocument() || {};
  const job = useJob(Document?.running_job || null, { entity: "System", realtime: false });
  const state = job?.state;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (state === 'completed') {
      const back = new URLSearchParams(window.location.search).get('redirect');
      const timer = setTimeout(() => window.location.replace(back || '/desk'), 800);
      return () => clearTimeout(timer);
    }
    if (state === 'failed' || !job) {
      const timer = setTimeout(() => window.location.reload(), FAILED_RELOAD_MS);
      return () => clearTimeout(timer);
    }
  }, [state, job]);

  const failed = state === 'failed' || !job;

  return (
    <div className="mx-auto flex w-full max-w-md flex-col items-center gap-4 p-6 text-center">
      {failed
        ? <TriangleAlertIcon className="h-8 w-8 text-amber-500" />
        : <Loader2Icon className="h-8 w-8 animate-spin text-primary" />}
      <div className="space-y-1">
        <h2 className="text-xl font-semibold tracking-tight">
          {failed ? __("We'll be back shortly") : __("Updating the system")}
        </h2>
        <p className="text-sm text-muted-foreground">
          {failed
            ? __("The system is under maintenance. This page will retry automatically.")
            : state === 'completed'
              ? __("Done. Taking you back…")
              : __("This only takes a moment. You'll be taken back automatically when it's done.")}
        </p>
      </div>
      {!failed && typeof job?.percent === 'number' && (
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div className="h-full bg-primary transition-all" style={{ width: `${Math.max(3, job.percent)}%` }} />
        </div>
      )}
    </div>
  );
}
