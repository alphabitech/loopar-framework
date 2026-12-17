import { Show } from "solid-js";
import { usePrintRecord } from "@loopar/print/record";
import { __ } from "@global/i18n";

/** Print element: forces the next content onto a new page. */
export default function PageBreak() {
  const record = usePrintRecord();
  return (
    <Show when={record} fallback={<div class="lp-page-break-design">{__("Page break")}</div>}>
      <div class="lp-page-break" />
    </Show>
  );
}

PageBreak.dontHaveMetaElements = ["name", "text", "label"];
