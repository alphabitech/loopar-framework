/**
 * "A new version is available" — non-blocking, never forced.
 *
 * Shown once versionWatch sees a newer build. "Reload" goes through
 * versionWatch.reload(), which flushes every open form's unsaved work to the
 * draft store first, so the user lands on the new version with their changes
 * restored. "Later" hides it until the next deploy; the next navigation will
 * pick up the new version anyway (see workspace-provider).
 */
import { createSignal, onSettled, Show } from "solid-js";
import { RefreshCw, X } from "@@tools/icons";
import { Button } from "@cn/components/ui/button";
import { versionWatch } from "./version-watch.ts";
import { __ } from "@global/i18n";

export function UpdateBanner() {
  const [latest, setLatest] = createSignal<string | null>(null);
  const [dismissed, setDismissed] = createSignal<string | null>(null);

  onSettled(() => {
    const offOutdated = versionWatch.onOutdated(({ latest }: Record<string, any>) => setLatest(latest));
    const offCurrent = versionWatch.onCurrent(() => setLatest(null));
    return () => { offOutdated(); offCurrent(); };
  });

  return (
    <Show when={latest() && dismissed() !== latest()}>
    <div
      role="status"
      aria-live="polite"
      class="fixed inset-x-0 bottom-4 z-[100] flex justify-center px-4 pointer-events-none"
    >
      <div class="pointer-events-auto flex max-w-xl items-center gap-3 rounded-lg border border-border bg-popover px-4 py-3 text-sm text-popover-foreground shadow-lg">
        <RefreshCw class="size-4 shrink-0 text-primary" aria-hidden="true" />
        <div class="flex-1 leading-snug">
          <p class="font-medium">{__("A new version is available.")}</p>
          <p class="text-muted-foreground">{__("Reload to update — any unsaved changes will be kept.")}</p>
        </div>
        <Button size="sm" onClick={() => versionWatch.reload(undefined, "update")}>
          {__("Reload")}
        </Button>
        <Button
          size="icon"
          variant="ghost"
          class="size-8"
          aria-label={__("Dismiss")}
          onClick={() => setDismissed(latest())}
        >
          <X class="size-4" />
        </Button>
      </div>
    </div>
    </Show>
  );
}

export default UpdateBanner;
