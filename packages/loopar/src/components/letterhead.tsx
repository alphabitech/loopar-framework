import { Show } from "solid-js";
import { cn } from "@cn/lib/utils";
import { usePrintRecord } from "@loopar/print/record";
import { LetterheadBlock, LetterheadFooter } from "@loopar/print/letterhead";

/**
 * Print element: the letterhead of the print (the format's, else the default
 * one) — company block, or its footer line with `part: footer`.
 */
export default function Letterhead(props?) {
  const record = usePrintRecord();
  const footer = () => props.data?.part === "footer";

  return (
    <Show
      when={record}
      fallback={
        <div class={cn("lp-placeholder", props.class)}>
          {footer() ? "Letterhead footer" : "Letterhead: logo, company, contact"}
        </div>
      }
    >
      <div class={props.class}>
        <Show when={footer()} fallback={<LetterheadBlock />}><LetterheadFooter /></Show>
      </div>
    </Show>
  );
}

Letterhead.dontHaveMetaElements = ["name", "text", "label"];

Letterhead.metaFields = () => [
  { group: "content", elements: { part: { element: SELECT, data: { label: "Part", options: "header:Header\nfooter:Footer" } } } },
];
