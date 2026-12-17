import { __ } from "@global/i18n";
export const MetaLoadError = (props: { element?: string; error?: any }) => {
  const isDev = process.env.NODE_ENV !== "production";
  const element = () => props.element;
  const detail = () => (isDev && props.error?.message ? String(props.error.message) : null);

  return (
    <div class="my-2 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-left">
      <div class="mb-1 flex items-center gap-2">
        <span class="inline-block h-1.5 w-1.5 rounded-full bg-destructive" />
        <span class="font-mono text-xs tracking-wide text-destructive">
          {__("COMPONENT FAILED")}{element() ? ` · ${element()}` : ""}
        </span>
      </div>
      <p class="text-sm text-muted-foreground">
        {__("The component")}{" "}
        {element() ? (
          <code class="font-mono text-foreground">{element()}</code>
        ) : (
          "requested here"
        )}{" "}
        {__("could not be loaded.")}
      </p>
      {detail() ? (
        <pre
          class="mt-2 overflow-auto rounded-md border border-destructive/20 bg-muted/40 p-2 font-mono text-xs leading-relaxed text-muted-foreground"
          style={{ "white-space": "pre-wrap", "max-height": "30vh" }}
        >
          {detail()}
        </pre>
      ) : null}
    </div>
  );
};
