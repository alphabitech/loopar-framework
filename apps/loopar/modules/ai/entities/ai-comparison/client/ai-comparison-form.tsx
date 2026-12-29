import { Fragment, useEffect, useRef, useState } from "react";
import loopar from "loopar";
import { CheckIcon, Loader2Icon, PlayIcon, SquareIcon, TriangleAlertIcon, XIcon } from "lucide-react";
import DeskUI from "@loopar/document/chrome/desk-ui";
import { useActions, useDocument } from "@loopar/document";
import { isActiveJob, useJob } from "@loopar/components/job-progress";
import { Button } from "@cn/components/ui/button";
import { cn } from "@cn/lib/utils";
import { Link } from "@link";
import { __, languageName } from "@global/i18n";

export const config = { hasHistory: false, hasSidebar: false, hasPrint: false, canUpdate: false, titleField: "title" };

const ENTITY = "AI Comparison";
interface Price { input: number; output: number; cached: number }
interface Graded { id: string; ok: boolean; why?: string; failed?: boolean; seconds: number; input: number; output: number; cached: number; answer?: string }
interface ModelResult { model: string; provider: string | null; price: Price | null; graded: Graded[]; stopped?: string }
interface Comparison { state: string; job: Record<string, any> | null; results: { language?: string; questions: { id: string; ask: string }[]; models: ModelResult[]; skipped?: string[] } }
interface Options { language: string; languages: string[]; models: { name: string; provider: string | null; id: string; price: Price | null }[]; questions: { id: string; app: string; ask: string; words: boolean }[] }

const call = (action: string, data: Record<string, any> = {}, post = false) => loopar.call(ENTITY, action, { ...(post ? { body: data } : { query: data }), freeze: false });
const cost = (g: Pick<Graded, "input" | "output" | "cached">, p: Price) => ((g.input - g.cached) * p.input + g.cached * p.cached + g.output * p.output) / 1e6;
const usd = (n: number, digits = 2) => `$${n.toFixed(digits)}`;
const toggled = (set: Set<string>, id: string) => { const next = new Set(set); if (!next.delete(id)) next.add(id); return next; };

/** Which models, and what they are asked. */
function Start() {
  const [options, setOptions] = useState<Options | null>(null);
  const [models, setModels] = useState<Set<string>>(new Set());
  const [questions, setQuestions] = useState<Set<string>>(new Set());
  const [starting, setStarting] = useState(false);
  useEffect(() => {
    call("options").then((r: Options) => { setOptions(r); setModels(new Set(r.models.map((m) => m.name))); setQuestions(new Set(r.questions.map((q) => q.id))); }).catch(() => {});
  }, []);
  // The same questions, said in another language: what was chosen stays.
  const speak = (language: string) => { call("options", { language }).then(setOptions).catch(() => {}); };
  if (!options) return <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground"><Loader2Icon className="h-4 w-4 animate-spin" /> {__("Loading…")}</p>;

  const run = () => {
    setStarting(true);
    call("start", { models: [...models], questions: [...questions], language: options.language }, true)
      .then((r) => loopar.navigate(`/desk/${ENTITY}/update?name=${encodeURIComponent(r.name)}`))
      .catch(() => setStarting(false));
  };
  const all = questions.size === options.questions.length;
  return (
    <div className="max-w-4xl space-y-6">
      <p className="text-sm text-muted-foreground">{__("Each model gets the same questions, as a user would ask them in Reports and help, and its figures are compared with the right ones. Each question is paid to its provider.")}</p>
      <section className="space-y-2">
        <h2 className="font-semibold">{__("Models")}</h2>
        {!options.models.length && <p className="text-sm text-muted-foreground">{__("There is no model whose provider has its key.")} <Link to="/desk/AI Model/list" variant="link" className="h-auto p-0">AI Model</Link></p>}
        <div className="grid gap-2 sm:grid-cols-2">
          {options.models.map((m) => (
            <label key={m.name} className={cn("flex cursor-pointer items-start gap-3 rounded-lg border p-3", models.has(m.name) && "border-primary")}>
              <input type="checkbox" className="mt-1 accent-primary" checked={models.has(m.name)} onChange={() => setModels(toggled(models, m.name))} />
              <span className="min-w-0">
                <span className="block font-medium">{m.name}</span>
                <span className="block truncate text-xs text-muted-foreground">{[m.provider, m.id].filter(Boolean).join(" · ")}</span>
                <span className="block text-xs text-muted-foreground">{m.price ? __("{0} sent, {1} answered, per million tokens", [usd(m.price.input), usd(m.price.output)]) : <Link to={`/desk/AI Model/update?name=${encodeURIComponent(m.name)}`} variant="link" className="h-auto p-0 text-xs">{__("Without prices: write them to see its cost")}</Link>}</span>
              </span>
            </label>
          ))}
        </div>
      </section>
      {options.languages.length > 1 && (
        <label className="flex items-center gap-3 text-sm">
          <span className="font-semibold">{__("Language")}</span>
          <select className="h-9 rounded-md border border-input bg-background px-3 text-sm" value={options.language} onChange={(e) => speak(e.target.value)}>
            {options.languages.map((l) => <option key={l} value={l}>{languageName(l)}</option>)}
          </select>
        </label>
      )}
      <Button type="button" disabled={starting || !models.size || !questions.size} onClick={run}><PlayIcon className="mr-2 h-4 w-4" /> {__("Compare")}</Button>
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">{__("Questions")} <span className="font-normal text-muted-foreground">{questions.size}/{options.questions.length}</span></h2>
          {!!options.questions.length && <Button type="button" variant="ghost" size="sm" onClick={() => setQuestions(new Set(all ? [] : options.questions.map((q) => q.id)))}>{all ? __("None") : __("All")}</Button>}
        </div>
        {!options.questions.length && <p className="text-sm text-muted-foreground">{__("No installed app brings questions (ai-questions.ts).")}</p>}
        <ul className="divide-y rounded-lg border">
          {options.questions.map((q) => (
            <li key={q.id}><label className="flex cursor-pointer items-start gap-3 px-3 py-2 text-sm"><input type="checkbox" className="mt-0.5 accent-primary" checked={questions.has(q.id)} onChange={() => setQuestions(toggled(questions, q.id))} /> <span>{q.ask}</span></label></li>
          ))}
        </ul>
      </section>
    </div>
  );
}

const Mark = ({ graded }: { graded?: Graded }) => (!graded ? <span className="text-muted-foreground">·</span>
  : graded.ok ? <CheckIcon className="mx-auto h-4 w-4 text-emerald-500" aria-label={__("Right")} />
    : graded.failed ? <TriangleAlertIcon className="mx-auto h-4 w-4 text-amber-500" aria-label={__("It couldn't be asked")} />
      : <XIcon className="mx-auto h-4 w-4 text-red-500" aria-label={__("Wrong")} />);

/** The grades, as they come. */
function Grades({ name }: { name: string }) {
  const [comparison, setComparison] = useState<Comparison | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const read = () => call("show", { name }).then(setComparison).catch(() => {});
  useEffect(() => { read(); }, [name]);
  const job: Record<string, any> | null = useJob(comparison?.job, { entity: ENTITY });
  const running = !!comparison?.job && isActiveJob(job);
  const done = job?.progress?.done;
  // Each question that ends, and the end.
  const seen = useRef<string | null>(null);
  useEffect(() => {
    if (!comparison?.job) return;
    const now = `${job?.state}:${done}`;
    if (seen.current !== null && seen.current !== now) read();
    seen.current = now;
  }, [job?.state, done]);
  if (!comparison) return <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground"><Loader2Icon className="h-4 w-4 animate-spin" /> {__("Loading…")}</p>;

  const { language, questions, models, skipped = [] } = comparison.results;
  const sums = models.map((m) => {
    const answered = m.graded.filter((g) => !g.failed);
    const right = answered.filter((g) => g.ok).length;
    const each = m.price && answered.length ? answered.reduce((sum, g) => sum + cost(g, m.price!), 0) / answered.length : null;
    return { m, answered, right, each, seconds: answered.length ? answered.reduce((sum, g) => sum + g.seconds, 0) / answered.length : null, failed: m.graded.length - answered.length };
  }).sort((a, b) => b.right - a.right || (a.each ?? Infinity) - (b.each ?? Infinity));
  const th = "px-3 py-2 text-left text-xs font-medium text-muted-foreground";
  return (
    <div className="space-y-6">
      {running && (
        <div className="flex items-center gap-3 text-sm">
          <Loader2Icon className="h-4 w-4 animate-spin text-primary" />
          <span>{__("{0} of {1} answers", [done ?? 0, questions.length * models.length])}</span>
          <Button type="button" size="sm" variant="outline" onClick={() => call("stop", { name }, true)}><SquareIcon className="mr-1.5 h-3 w-3 fill-current" /> {__("Stop")}</Button>
        </div>
      )}
      {!running && comparison.state === "stopped" && <p className="text-sm text-muted-foreground">{__("It was stopped: these are the answers it had.")}</p>}
      {language && <p className="text-sm text-muted-foreground">{__("Language")}: {languageName(language)}</p>}
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50"><tr><th className={th}>{__("Model")}</th><th className={th}>{__("Right answers")}</th><th className={th}>{__("Time of each")}</th><th className={th}>{__("Tokens of each")}</th><th className={th}>{__("Cost of each")}</th><th className={th}>{__("Of 300 questions")}</th></tr></thead>
          <tbody className="divide-y">
            {sums.map(({ m, answered, right, each, seconds, failed }) => (
              <tr key={m.model}>
                <td className="px-3 py-2"><span className="font-medium">{m.model}</span>{m.provider && <span className="block text-xs text-muted-foreground">{m.provider}</span>}</td>
                <td className="px-3 py-2">
                  <span className="font-semibold">{right}/{answered.length}</span>
                  {!!failed && <span className="block text-xs text-amber-600 dark:text-amber-400">{__("{0} couldn't be asked", [failed])}</span>}
                  {m.stopped && <span className="block max-w-md text-xs text-muted-foreground [overflow-wrap:anywhere]">{m.stopped}</span>}
                </td>
                <td className="px-3 py-2 tabular-nums">{seconds === null ? "—" : `${seconds.toFixed(1)} s`}</td>
                <td className="px-3 py-2 tabular-nums">{answered.length ? Math.round(answered.reduce((sum, g) => sum + g.input + g.output, 0) / answered.length).toLocaleString() : "—"}</td>
                <td className="px-3 py-2 tabular-nums">{each === null ? "—" : usd(each, 4)}</td>
                <td className="px-3 py-2 tabular-nums">{each === null ? "—" : usd(each * 300)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50"><tr><th className={th}>{__("Question")}</th>{models.map((m) => <th key={m.model} className={cn(th, "text-center")}>{m.model}</th>)}</tr></thead>
          <tbody className="divide-y">
            {questions.map((q) => {
              const of = (m: ModelResult) => m.graded.find((g) => g.id === q.id);
              return (
                <Fragment key={q.id}>
                  <tr>
                    <td className="px-3 py-2"><button type="button" className="text-left hover:underline" aria-expanded={open === q.id} onClick={() => setOpen(open === q.id ? null : q.id)}>{q.ask}</button></td>
                    {models.map((m) => <td key={m.model} className="px-3 py-2 text-center" title={of(m)?.why}><Mark graded={of(m)} /></td>)}
                  </tr>
                  {open === q.id && (
                    <tr><td colSpan={models.length + 1} className="space-y-3 bg-muted/30 px-3 py-3">
                      {models.filter(of).map((m) => { const g = of(m)!; return (
                        <div key={m.model} className="space-y-1">
                          <p><span className="font-medium">{m.model}</span> · {g.seconds} s · {g.ok ? __("Right") : g.why}</p>
                          {g.answer && <pre className="max-h-60 overflow-auto whitespace-pre-wrap rounded border bg-background p-2 text-xs [overflow-wrap:anywhere]">{g.answer}</pre>}
                        </div>
                      ); })}
                    </td></tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      {!!skipped.length && (
        <div className="text-sm text-muted-foreground">
          <p>{__("Not asked, because there are no records to answer them with:")}</p>
          <ul className="list-disc pl-5">{skipped.map((q) => <li key={q}>{q}</li>)}</ul>
        </div>
      )}
    </div>
  );
}

export default function AIComparisonForm() {
  const { ctrl, Document }: Record<string, any> = useDocument();
  const name = Document.meta?.action === "create" ? null : Document.data?.name;
  useActions(name ? { another: { label: __("Compare again"), icon: PlayIcon, to: `/desk/${ENTITY}/create` } } : {});
  return <DeskUI docRef={ctrl}><div className="pt-2">{name ? <Grades key={name} name={name} /> : <Start />}</div></DeskUI>;
}
