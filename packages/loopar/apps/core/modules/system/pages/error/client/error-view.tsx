import { Show } from "solid-js";
import { useHead } from "@solidjs/web";

function ErrorPanel(props: { data: Record<string, any> }) {
  const data = () => props.data;
  const message = () => data().message || data().description || "An error occurred";
  const status = () => Number(data().code) || 500;
  const scope = () => (status() >= 500 ? "SERVER" : status() >= 400 ? "CLIENT" : "INFO");
  const reason = () => (data().frame ? "PARSE ERROR"
    : status() === 404 ? "NOT FOUND"
    : status() === 403 ? "FORBIDDEN"
    : status() === 401 ? "UNAUTHORIZED"
    : "ERROR");
  const detail = () => data().frame || data().stack || null;

  return (
    <div class="flex h-full w-full flex-1 flex-col items-center justify-center overflow-auto px-6 py-10">
      <span class="mb-4 inline-flex items-center gap-2 rounded-full bg-destructive/10 px-3 py-1 font-mono text-xs tracking-wide text-destructive">
        <span class="inline-block h-1.5 w-1.5 rounded-full bg-destructive" />
        {scope()} · {reason()}
      </span>

      <div
        class="rounded-2xl bg-foreground/5 p-10 text-6xl font-extrabold tracking-widest text-primary shadow-2xl shadow-destructive/40 sm:text-8xl md:text-9xl"
        style={{ "-webkit-text-stroke": "3px rgb(212,212,216,0.6)", "user-select": "none" }}
      >
        <div class="transition-all duration-300 ease-in-out hover:scale-110 hover:transform">{status()}</div>
      </div>

      <h1 class="pt-14 text-4xl font-bold text-foreground">{data().title}</h1>
      <span class="mt-2 max-w-[92%] text-center text-lg font-medium text-muted-foreground">{message()}</span>

      <Show when={detail()}>
        <pre
          class="mt-8 w-full max-w-3xl overflow-auto rounded-xl border border-destructive/25 bg-muted/30 p-4 text-left font-mono text-xs leading-relaxed text-muted-foreground md:text-sm"
          style={{ "white-space": "pre", "max-height": "42vh" }}
        >
          {detail()}
        </pre>
      </Show>
    </div>
  );
}

/** Standalone: renders outside the document shell on purpose. */
export default function ErrorView(props: { Document?: Record<string, any> }) {
  const data = (): Record<string, any> => props.Document?.data || {};
  // Standalone view: no DocumentProvider around it, so it sets its own <title>.
  useHead(() => ({ tag: "title", props: { children: props.Document?.meta?.title || data().title || `${data().code || 500} Error` } }));

  return <ErrorPanel data={data()} />;
}
