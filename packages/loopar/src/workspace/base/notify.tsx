import { lazy, Loading, onSettled, Show, createSignal } from "solid-js";

/*
 * Toasts (sonner) are not part of the first paint: the Toaster loads once
 * the page has hydrated, and a notification raised before it is up waits in
 * `pending` until it is. Server and first client render draw nothing, so the
 * hydration is unaffected.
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
  import("solid-sonner").then((m) => { toastFn = m.toast; flush(); }).catch(() => {});
}

function ReadyToaster(props: { theme?: string }) {
  // Settles once <Toaster> itself mounted (it was pending until its chunk came).
  onSettled(() => {
    mounted = true;
    flush();
    return () => { mounted = false; };
  });
  return <Toaster richColors theme={props.theme as any} />;
}

export function Notify(props: { theme?: string }) {
  const [show, setShow] = createSignal(false);
  onSettled(() => { setShow(true); });
  return (
    <Show when={show()}>
      <Loading fallback={null}>
        <ReadyToaster theme={props.theme} />
      </Loading>
    </Show>
  );
}
