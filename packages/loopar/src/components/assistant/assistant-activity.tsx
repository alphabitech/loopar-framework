import { memo, useEffect, useMemo, useRef, useState } from "react";
import { CheckIcon, ChevronRightIcon, Loader2Icon } from "lucide-react";
import { __ } from "@global/i18n";
import type { Activity } from "./assistant-store";

/** 0:09, 1:04: always as wide, so nothing moves while it counts. */
const lasted = (seconds: number) => `${Math.floor(Math.max(0, seconds) / 60)}:${String(Math.floor(Math.max(0, seconds)) % 60).padStart(2, "0")}`;

interface Line { text: string; said?: boolean }

const Lines = memo(function Lines({ lines }: { lines: Line[] }) {
  return (
    <ol className="space-y-1 text-xs text-muted-foreground">
      {lines.map((l, i) => (l.said ? <li key={i} className="whitespace-pre-wrap break-words py-0.5 text-sm text-foreground">{l.text}</li> : (
        <li key={i} className="flex items-start gap-1.5">
          <CheckIcon className="mt-0.5 h-3 w-3 shrink-0 text-primary/70" />
          <span className="min-w-0 flex-1 break-words">{l.text}</span>
        </li>
      )))}
    </ol>
  );
});

/** The time since `start`. Apart: each second draws only this. */
function Clock({ start }: { start: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  // The server's clock may not be this one's.
  return <span className="shrink-0 tabular-nums" aria-hidden>{lasted((now - start) / 1000)}</span>;
}

/** What the server is doing for the answer: what is done, and always in sight what it does now. */
export function Working({ job }: { job?: Record<string, any> }) {
  const box = useRef<HTMLDivElement>(null);
  const start = job?.startedAt || null;
  const log = job?.log;
  const count = log?.length || 0;
  const lines = useMemo<Line[]>(() => (log || []).filter((l) => l.level === "step" || l.level === "said")
    .map((l) => ({ text: l.message, said: l.level === "said" })), [log, count]);
  const last = lines.findLastIndex((l) => !l.said);
  // That it reads what was asked is seen only while there is nothing else.
  const done = useMemo(() => lines.filter((l, i) => i !== last && l.text !== __("Reading your request")), [lines, last]);
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [done.length]);
  return (
    <div className="rounded-lg border border-border text-xs">
      {!!done.length && <div ref={box} className="max-h-[45vh] overflow-y-auto border-b border-border p-2 pr-3 [scrollbar-gutter:stable] group-data-[view=side]/assistant:max-h-48"><Lines lines={done} /></div>}
      <div className="flex items-start gap-1.5 p-2 pr-3">
        <Loader2Icon className="mt-0.5 h-3 w-3 shrink-0 animate-spin text-primary" />
        <span role="status" className="min-w-0 flex-1 break-words">{lines[last]?.text || job?.step || __("Starting…")}</span>
        {start && <Clock start={start} />}
      </div>
    </div>
  );
}

/** The same, once answered: what it looked at, and nothing when it only answered. */
export function Worked({ activity }: { activity: Activity }) {
  // The first step is always that it reads what was asked.
  const [, ...after] = activity.steps;
  const looked = [...new Set(after.filter((s) => !s.said && !s.aside).map((s) => s.text))];
  if (!looked.length) return null;
  const line = <><CheckIcon className="mt-0.5 h-3 w-3 shrink-0 text-primary/70" /><span className="min-w-0 break-words">{looked[0]}{looked.length > 1 && ` ${__("and {0} more", [looked.length - 1])}`}</span></>;
  if (looked.length === 1 && !after.some((s) => s.said)) return <p className="flex items-start gap-1.5 pb-1.5 text-xs text-muted-foreground">{line}</p>;
  return (
    <details className="group pb-1.5 text-xs text-muted-foreground">
      <summary className="flex w-fit max-w-full cursor-pointer list-none items-start gap-1.5 hover:text-foreground">
        {line}
        <ChevronRightIcon className="mt-0.5 h-3 w-3 shrink-0 transition-transform group-open:rotate-90" />
      </summary>
      <div className="max-h-72 overflow-y-auto pl-[18px] pr-3 pt-1.5 [scrollbar-gutter:stable]"><Lines lines={after.filter((s) => !s.aside)} /></div>
    </details>
  );
}
