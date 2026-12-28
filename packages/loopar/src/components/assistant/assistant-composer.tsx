import { useLayoutEffect, useState } from "react";
import type { ReactNode, RefObject } from "react";
import { ArrowUpIcon, SquareIcon } from "lucide-react";
import { Button } from "@cn/components/ui/button";
import { cn } from "@cn/lib/utils";
import { __ } from "@global/i18n";
import { AttachButton } from "./assistant-attach";

interface Props {
  input: RefObject<HTMLTextAreaElement | null>;
  text: string;
  /** What to write in it: on one line, cut where it doesn't fit. */
  hint: string;
  /** More about what the hint says is open. */
  note?: string;
  busy: boolean;
  reading: boolean;
  ready: boolean;
  /** What goes with the message: files, code. */
  with?: ReactNode;
  /** What is chosen for it: who answers. */
  children?: ReactNode;
  /** Only while there is something that can be stopped. */
  onStop?: () => void;
  stopping: boolean;
  onText: (text: string) => void;
  onFiles: (files: File[]) => void;
  onSend: () => void;
}

const GROWS = typeof CSS !== "undefined" && CSS.supports("field-sizing", "content");
const LINE = 36;

/**
 * Where the message is written, with what can be done with it inside: one
 * line, and once the text needs more it takes the whole width, over them.
 */
export function AssistantComposer({ input, text, hint, note, busy, reading, ready, with: carried, children, onStop, stopping, onText, onFiles, onSend }: Props) {
  // It stays tall until it is empty: going back at the edge of a line would make it jump.
  const [tall, setTall] = useState(false);
  useLayoutEffect(() => {
    const el = input.current;
    if (!el) return;
    if (!GROWS) { el.style.height = "auto"; el.style.height = `${el.scrollHeight}px`; }
    setTall((was) => !!text && (was || el.scrollHeight > LINE + 4));
  }, [text, tall]);

  return (
    <div
      data-composer={tall ? "tall" : "line"}
      className="cursor-text rounded-3xl border border-input bg-background p-1.5 dark:bg-muted/60 transition-colors focus-within:border-primary"
      onMouseDown={(e) => { if (!(e.target as HTMLElement).closest("button, textarea, a, input")) { e.preventDefault(); input.current?.focus(); } }}
    >
      {carried && <div className="px-1.5 pb-1">{carried}</div>}
      <div className="flex flex-wrap items-end gap-1">
        <div className={cn("relative min-w-0", tall ? "order-first w-full shrink-0" : "order-2 flex-1")}>
          <textarea
            ref={input}
            value={text}
            rows={1}
            maxLength={10000}
            aria-label={__("Message")}
            aria-placeholder={hint}
            title={text ? undefined : note}
            className={cn("block max-h-48 w-full resize-none border-0 bg-transparent py-1.5 text-sm leading-6 outline-none [field-sizing:content]", tall ? "px-2" : "px-1")}
            onChange={(e) => onText(e.target.value)}
            onPaste={(e) => { if (e.clipboardData.files.length) { e.preventDefault(); onFiles([...e.clipboardData.files]); } }}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
              e.preventDefault();
              onSend();
            }}
          />
          {!text && <span aria-hidden className="pointer-events-none absolute inset-x-1 top-1.5 truncate text-sm leading-6 text-muted-foreground">{hint}</span>}
        </div>
        <div className={cn("flex h-9 shrink-0 items-center", tall ? "order-2 mr-auto" : "order-1")}><AttachButton disabled={busy || reading} onPick={onFiles} /></div>
        <div className="order-3 flex h-9 min-w-0 items-center gap-1.5">
          {children}
          {onStop ? (
            <Button type="button" size="icon" className="h-8 w-8 shrink-0 rounded-full" aria-label={__("Stop")} title={__("Stop")} disabled={stopping} onClick={onStop}>
              <SquareIcon className="h-3 w-3 fill-current" />
            </Button>
          ) : (
            <Button type="button" size="icon" variant={ready ? "default" : "secondary"} className="h-8 w-8 shrink-0 rounded-full" aria-label={__("Send")} title={__("Send")} disabled={!ready} onClick={onSend}>
              <ArrowUpIcon className="h-4 w-4" />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
