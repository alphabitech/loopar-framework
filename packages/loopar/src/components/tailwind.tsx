import { createSignal, onSettled, Show } from "solid-js";
import BaseInput, { useBaseInput } from "@base-input";
import {
  FormControl,
  FormDescription,
  FormLabel,
} from "@cn/components/ui/form";
import { Textarea } from "@cn/components/ui/textarea";
import { AlertTriangle, Loader2 } from "@@tools/icons";
import loopar from "loopar"
import { __ } from "@global/i18n";

const TAILWIND_CDN = "https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4";

export default function Tailwind(props?) {
  const { renderInput, data } = useBaseInput(props);
  const [scriptStatus, setScriptStatus] = createSignal(import.meta.env?.DEV ? "idle" : "loaded", { ownedWrite: true });

  // Dev only: the browser build of Tailwind previews classes that the
  // production CSS doesn't have yet.
  onSettled(() => {
    if (!import.meta.env?.DEV) return;
    if (document.querySelector<HTMLElement>(`script[src="${TAILWIND_CDN}"]`)) return void setScriptStatus("loaded");

    setScriptStatus("loading");
    const configStyle = document.createElement("style");
    configStyle.setAttribute("type", "text/tailwindcss");
    configStyle.textContent = `
      @layer theme, base, components, utilities;
      @import "tailwindcss/theme.css" layer(theme);
      @import "tailwindcss/utilities.css" layer(utilities);
    `;
    document.head.appendChild(configStyle);

    loopar.scriptManager.loadScript(TAILWIND_CDN, null, {
      async: true,
      addExtension: false,
      position: "after",
      target: "script[src*='@vite/client']",
    })
      .then(() => setScriptStatus("loaded"))
      .catch(() => setScriptStatus("error"));
  });

  return renderInput((field) => (
    <div>
      <FormLabel>{data.label}</FormLabel>
      <div class="relative">
        <FormControl>
          <Textarea
            name={field.name}
            value={field.value ?? ""}
            onInput={field.onInput}
            onBlur={field.onBlur}
            placeholder={data.placeholder || data.label}
            class="w-full rounded-xm border border-input bg-transparent p-2 disabled:opacity-50"
            rows={6}
            disabled={scriptStatus() !== "loaded"}
          />
        </FormControl>
        <Show when={scriptStatus() === "loading"}>
          <div class="pointer-events-none absolute inset-0 flex items-center justify-center rounded-xm bg-background/80">
            <Loader2 class="h-5 w-5 animate-spin text-muted-foreground" />
            <span class="ml-2 text-sm text-muted-foreground">{__("Loading Tailwind...")}</span>
          </div>
        </Show>
      </div>

      <Show when={scriptStatus() === "error"}>
        <p class="mt-1 flex items-center gap-1 text-xs text-destructive">
          <AlertTriangle class="h-3 w-3" />
          {__("Failed to load Tailwind. You can still type classes manually.")}
        </p>
      </Show>

      <FormDescription class="mt-2 flex flex-col rounded-xm border border-input bg-muted p-2">
        <span>{__("Powered by")} <a class="text-blue-600 visited:text-purple-600" href="https://tailwindcss.com/docs/installation/using-vite" target="_blank" rel="noreferrer">{__("Tailwind")}</a></span>
        <span class="text-xs text-muted-foreground">
          {__("Use Tailwind classes like")} <code class="rounded bg-muted px-1">bg-red-500</code>{__(". Custom classes require your own CSS file.")}
        </span>
        <span class="mt-1 flex items-center gap-1 text-xs text-amber-500">
          <AlertTriangle class="h-3 w-3" />
          {__("Classes preview only works in development mode")}
        </span>
      </FormDescription>
    </div>
  ));
}

Tailwind.metaFields = () => BaseInput.metaFields();
