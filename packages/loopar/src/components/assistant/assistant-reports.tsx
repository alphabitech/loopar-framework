import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { BanIcon, CheckIcon, EyeIcon, LayoutDashboardIcon, SaveIcon } from "lucide-react";
import { Button } from "@cn/components/ui/button";
import { Link } from "@link";
import { cn } from "@cn/lib/utils";
import { __ } from "@global/i18n";
import { ReportResult, periodText } from "../data-report/report-result";
import type { Result } from "../data-report/report-result";
import type { Message } from "./assistant-store";

/** The reports the assistant proposes, with their figures: Loopar reads them for whoever is looking, the model never does. */

/** No record matches: a report by something, without anything. */
const isNone = (r: Result) => !r.issue && !r.denied && r.groups.length > 0 && !r.rows.length;

function Preview({ title, description, none, hidden, look, load, onNone }: { title: string; description?: string; none?: string; hidden: boolean; look: boolean; load: () => Promise<Result>; onNone: (none: boolean) => void }) {
  const [asked, setAsked] = useState(look);
  const [result, setResult] = useState<Result | null>(null);
  useEffect(() => {
    if (!asked) return;
    let alive = true;
    load().then((r) => { if (alive) { setResult(r); onNone(isNone(r)); } }).catch((e) => { if (alive) setResult({ issue: String(e?.message || e).replace(/<[^>]*>/g, "") } as Result); });
    return () => { alive = false; };
  }, [asked]);
  return (
    <section hidden={hidden} className="rounded border border-border bg-background p-2.5">
      <h3 className="font-semibold">{title}</h3>
      {description && <p className="text-xs text-muted-foreground">{description}</p>}
      {result && !result.issue && !result.denied && <p className="text-xs text-muted-foreground">{periodText(result)}</p>}
      <div className="pt-2">
        {result && none && isNone(result) ? <p className="py-4 text-center text-sm text-muted-foreground">{none}</p>
          : result ? <ReportResult result={result} height={220} tableHeight={260} />
          : asked ? <p className="h-24 text-xs text-muted-foreground">{__("Loading…")}</p>
            : <Button type="button" size="sm" variant="ghost" className="h-7" onClick={() => setAsked(true)}><EyeIcon className="mr-1.5 h-3.5 w-3.5" /> {__("See the figures")}</Button>}
      </div>
    </section>
  );
}

const report = (name: string) => `/desk/Data Report/view?name=${encodeURIComponent(name)}`;

export function ProposedReports({ message, summary, latest, busy, load, onSave, onDiscard }: {
  message: Message; /** The words of the assistant. */ summary: ReactNode; latest: boolean; busy: boolean; load: (index: number) => Promise<Result>; onSave: () => void; onDiscard: () => void;
}) {
  const { reports, dashboard } = message.proposal!;
  const { saved, discarded } = message;
  // As they were when it proposed them, and as they are once read.
  const [none, setNone] = useState(() => reports.map((r) => !!r.none));
  const nothing = !dashboard && !saved && none.every(Boolean);
  const answers = [...new Set(reports.map((r) => r.if_none).filter(Boolean))];
  return (
    <>
    {nothing ? <p className="font-medium" data-nothing>{answers.length ? answers.join(" ") : __("There is nothing now: no record matches.")}</p> : summary}
    <div className={cn("mt-2 space-y-2", discarded && "opacity-60")}>
      {dashboard && (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <LayoutDashboardIcon className="h-3.5 w-3.5 shrink-0" /> {dashboard.action === "add" ? __("They are added to the dashboard {0}", [dashboard.name]) : __("Dashboard {0}", [dashboard.name])}
        </p>
      )}
      {reports.map((r, i) => <Preview key={i} title={r.title} description={r.description} none={r.if_none} hidden={nothing} look={latest && !discarded} load={() => load(i)} onNone={(is) => setNone((all) => (all[i] === is ? all : all.map((x, k) => (k === i ? is : x))))} />)}
      {saved ? (
        <div className="space-y-1">
          {saved.dashboard && <Saved to={`/desk/Dashboard/view?name=${encodeURIComponent(saved.dashboard)}`} text={saved.dashboard} />}
          {saved.reports.map((r) => <Saved key={r.name} to={report(r.name)} text={r.title} />)}
        </div>
      ) : discarded ? <p className="flex items-center gap-1.5 text-xs"><BanIcon className="h-3.5 w-3.5 shrink-0" /> {__("Discarded.")}</p> : nothing ? (
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer">{__("What it looked at")}</summary>
          <div className="space-y-2 pt-1.5">
            {summary}
            <Button type="button" size="sm" variant="outline" className="h-7" disabled={busy} onClick={onSave}><SaveIcon className="mr-1.5 h-3.5 w-3.5" /> {reports.some((r) => r.update) ? __("Save the changes") : __("Save it for another day")}</Button>
          </div>
        </details>
      ) : (
        <>
          <div className="flex gap-1.5">
            <Button type="button" size="sm" className="min-w-0 flex-1" disabled={busy} onClick={onSave}><SaveIcon className="mr-2 h-4 w-4" /> {reports.some((r) => r.update) ? __("Save the changes") : __("Save")}</Button>
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={onDiscard}>{__("Discard")}</Button>
          </div>
          <p className="text-center text-xs text-muted-foreground">{__("Or write below what to change.")}</p>
        </>
      )}
    </div>
    </>
  );
}

const Saved = ({ to, text }: { to: string; text: string }) => (
  <Link to={to} variant="link" size="sm" className="flex h-auto w-fit items-center gap-1 whitespace-normal p-0 text-left text-primary"><CheckIcon className="h-3.5 w-3.5 shrink-0" /> {text}</Link>
);
