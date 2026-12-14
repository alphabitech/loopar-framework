import { lazy, Suspense, useEffect, useState } from "react";

/*
 * Toasts (sonner, ~30 KB) are not part of the first paint: the Toaster loads
 * once the page has hydrated, and a notification raised before it is up waits
 * in `pending` until it is. Server and first client render draw nothing, so
 * the hydration is unaffected.
 */
const Toaster = lazy(() => import("@sonner").then((m) => ({ default: m.Toaster })));

let toastFn: any = null;
let mounted = false;
const pending: ((toast: any) => void)[] = [];

function flush() {
  if (!mounted || !toastFn) return;
  for (const show of pending.splice(0)) show(toastFn);
}

/** Runs `show(toast)` once sonner and its Toaster are ready. */
export function notify(show: (toast: any) => void) {
  pending.push(show);
  if (toastFn) return flush();
  import("sonner").then((m) => { toastFn = m.toast; flush(); }).catch(() => {});
}

function ReadyToaster(props?) {
  // Runs after <Toaster> itself mounted (it was suspended until its chunk came).
  useEffect(() => {
    mounted = true;
    flush();
    return () => { mounted = false; };
  }, []);
  return <Toaster {...props} />;
}

export function Notify({ theme }: Record<string, any>) {
  const [show, setShow] = useState(false);
  useEffect(() => setShow(true), []);
  if (!show) return null;
  return (
    <Suspense fallback={null}>
      <ReadyToaster richColors theme={theme} />
    </Suspense>
  );
}
