/**
 * Which AI model answers best about the reports of this site (AI Comparison):
 * the same questions to each one, as a user would ask them in "Reports and
 * help", graded without another AI.
 *
 * The questions come with the apps: `apps/<app>/ai-questions.ts` exports a
 * function that gives a list of `Question`, each with the report that answers it.
 * Its texts go in `__()`: a comparison is in one language, chosen when it
 * starts, and the function is called in it. An answer is right when
 * it gives the same figures over the same days, and counts the same states:
 * how it was written doesn't matter. Nothing is saved but the grades.
 */
import path from "node:path";
import { pathToFileURL } from "node:url";
import { loopar, checkReport, reportFields, reportResult, linkTarget, optionValues, availableLanguages, requestLanguage, withLanguage, DEFAULT_LANGUAGE, __ } from "loopar";
import { findSource } from "loopar/core/source-files";
import { baseLanguage, languageName, normalizeLanguage } from "loopar/core/global/i18n";
import { filterKind } from "loopar/core/global/list-filters";
import type { DataReport } from "loopar/core/global/report-spec";
import { listJobs, publicJob, startJob, stopJob } from "loopar/core/jobs/jobs";
import { help } from "./report-helper.ts";
import type { HelpMessage } from "./report-helper.ts";
import { cut, plain } from "./chat-loop.ts";
import { priceOf } from "./ai-included.ts";
import type { Price } from "./ai-included.ts";

const COMPARISON = "AI Comparison";
const APP_FILE = "ai-questions";
const MAX_MODELS = 8;
/** Nobody waits longer than this for a report. */
const PATIENCE = 4 * 60_000;

export interface Question {
  /** Unique in its app. */
  id: string;
  /** What the user says; several: one after another, in the same conversation. */
  ask: string | string[];
  /** The report that answers the last thing said. `chart` counts only with `chart: true` below. */
  report?: Partial<DataReport> & Pick<DataReport, "entity">;
  chart?: boolean;
  /** Answered with words: it says all of these, each by any of its texts: "refund|reimburs". One translation holds them all: each language has its own ways. */
  mentions?: string[];
}
type Asked = Question & { app: string };

export interface Graded {
  id: string;
  ok: boolean;
  /** Why not. */
  why?: string;
  /** The provider failed: it says nothing of the model. */
  failed?: boolean;
  seconds: number;
  input: number; output: number; cached: number;
  /** What it proposed, or said. */
  answer?: string;
}
export interface ModelResult { model: string; provider: string | null; price: Price | null; graded: Graded[]; stopped?: string }
export interface Results { /** The one they were asked in. */ language?: string; questions: { id: string; app: string; ask: string }[]; models: ModelResult[]; /** Not asked: there is nothing here to answer them with. */ skipped?: string[] }

/* -------------------------------------------------------------- questions */

/** Those of the installed apps whose entities this user can read, in a language. */
export async function questions(language: string = requestLanguage()): Promise<Asked[]> {
  const out: Asked[] = [];
  for (const app of Object.keys(loopar.installedApps || {}).sort()) {
    const file = findSource(path.join(loopar.pathRoot, "apps", app, APP_FILE));
    if (!file) continue;
    try {
      const { default: list } = await import(`${pathToFileURL(file).href}?t=${Date.now()}`) as { default: () => Question[] };
      for (const q of withLanguage(language, list)) {
        const { problems, denied } = q.report ? checkReport(q.report) : { problems: [], denied: [] };
        if (problems.length) console.warn(`[ai-questions] ${app}/${q.id}: ${problems.join(" ")}`);
        if (!problems.length && !denied.length && (q.report || q.mentions?.length)) out.push({ ...q, app });
      }
    } catch (e) { console.warn(`[ai-questions] ${app}: ${e?.message || e}`); }
  }
  return out;
}
const idOf = (q: Asked) => `${q.app}/${q.id}`;
const turnsOf = (q: Question) => (Array.isArray(q.ask) ? q.ask : [q.ask]);
const saidIn = (list: Asked[]) => list.map((q) => turnsOf(q).join(" → "));

/** Those some question is translated to, and English: in another one they would be asked in English. */
async function languages() {
  const english = saidIn(await questions(DEFAULT_LANGUAGE)).join("\n");
  const out = [DEFAULT_LANGUAGE];
  for (const code of availableLanguages()) if (code !== DEFAULT_LANGUAGE && saidIn(await questions(code)).join("\n") !== english) out.push(code);
  return out;
}
/** The one asked for, else the user's, if there are questions in it. */
async function languageOf(wanted?: unknown) {
  const all = await languages();
  const code = normalizeLanguage(wanted) || requestLanguage();
  return { all, language: [code, baseLanguage(code)].find((c) => c && all.includes(c)) ?? DEFAULT_LANGUAGE };
}

/* ---------------------------------------------------------------- grading */

const OPERATORS = new Set(["eq", "ne", "gt", "gte", "lt", "lte", "between", "in", "nin", "like", "nlike", "empty", "filled"]);
const near = (a: number | null | undefined, b: number | null | undefined) => Math.abs((a ?? 0) - (b ?? 0)) <= 0.006 + Math.abs(b ?? 0) * 1e-6;

/** The field at the end of a path, and the entity it is of. */
function fieldAt(report: DataReport, at: string) {
  const parts = at.split(".");
  let ref = loopar.getRef(report.entity) as any;
  while (ref && parts.length > 1) {
    const step = parts.shift()!;
    ref = step === "parent" ? loopar.getRef(report.of || "") : linkTarget(reportFields(ref).get(step));
  }
  const field = ref && reportFields(ref).get(parts[0]);
  return field ? { id: `${ref.__NAME__}.${parts[0]}`, field } : null;
}

/** What each filter over a choice lets through: { "Sale.status": {Paid, On Account} }. */
function letsThrough(report: DataReport) {
  const out = new Map<string, { label: string; all: string[]; kept: Set<string> }>();
  for (const [key, value] of Object.entries(report.filters || {})) {
    const cutAt = key.lastIndexOf(".");
    const last = key.slice(cutAt + 1);
    const [at, op] = cutAt > 0 && OPERATORS.has(last) ? [key.slice(0, cutAt), last] : [key, Array.isArray(value) ? "in" : "eq"];
    const found = fieldAt(report, at);
    if (!found) continue;
    const yesNo = filterKind(found.field) === "bool";
    const all = yesNo ? ["no", "yes"] : [...(optionValues(found.field)?.keys() ?? [])];
    if (!all.length || !["eq", "ne", "in", "nin"].includes(op)) continue;
    const said = (Array.isArray(value) ? value : ["in", "nin"].includes(op) ? String(value).split(",") : [value]).map((v) => (yesNo ? (loopar.utils.trueValue(v) ? "yes" : "no") : String(v).trim()));
    const entry = out.get(found.id) ?? { label: String(found.field.data.label || at), all, kept: new Set(all) };
    const keeps = (v: string) => said.includes(v) === (op === "eq" || op === "in");
    entry.kept = new Set([...entry.kept].filter(keeps));
    out.set(found.id, entry);
  }
  return out;
}

const measured = (r: any) => r.rows.length + (Object.values(r.totals.values).some((v) => v) ? 1 : 0) > 0 && [r.totals, ...r.rows].some((row: any) => Object.values(row.values).some((v) => v));
const rowKey = (row: any) => row.keys.map((k: string, i: number) => row.labels[i] ?? k).sort().join(" · ");

/** Whether some column of `got` says what the first of `wanted` does. */
function sameFigures(wanted: any, got: any): boolean {
  const main = wanted.values[0].key;
  const pairs = (key: string): boolean => {
    if (!wanted.groups.length) return near(got.totals.values[key], wanted.totals.values[main]) && (!wanted.totals.before || near(got.totals.before?.[key], wanted.totals.before[main]));
    const theirs = new Map<string, any>(got.rows.map((r: any) => [rowKey(r), r]));
    for (const row of wanted.rows) {
      const other = theirs.get(rowKey(row));
      if (!near(other?.values[key], row.values[main]) || (row.before && !near(other?.before?.[key], row.before[main]))) return false;
      theirs.delete(rowKey(row));
    }
    return [...theirs.values()].every((r) => near(r.values[key], 0));
  };
  return got.groups.length >= (wanted.groups.length ? 1 : 0) && got.values.some((v: any) => pairs(v.key));
}

/** Without figures to compare, whether it asks for the same. */
function sameQuestion(wanted: DataReport, got: DataReport) {
  const id = (r: DataReport, at: string) => fieldAt(r, at)?.id ?? at;
  const [value] = wanted.values;
  return wanted.groups.length === got.groups.length
    && wanted.groups.every((g) => got.groups.some((o) => (o.grain || null) === (g.grain || null) && (id(got, o.field) === id(wanted, g.field) || o.field.startsWith(`${g.field}.`))))
    && got.values.some((v) => (value.formula ? !!v.formula : v.fn === value.fn && (!value.field || id(got, v.field || "") === id(wanted, value.field))));
}

/** Null when it is right, else why not. */
export async function gradeReport(question: Pick<Question, "report" | "chart">, proposed: DataReport): Promise<string | null> {
  const { report: wanted } = checkReport(question.report);
  const read = async (r: DataReport) => {
    const result = await reportResult(r) as any;
    if (result.denied || result.issue) throw new Error(result.issue || "It reads what this user can't see.");
    return result;
  };
  const [right, theirs] = [await read(wanted), await read(proposed)];

  const [should, does] = [letsThrough(wanted), letsThrough(proposed)];
  for (const id of new Set([...should.keys(), ...does.keys()])) {
    const { all, label } = (should.get(id) ?? does.get(id))!;
    const [a, b] = [should.get(id)?.kept ?? new Set(all), does.get(id)?.kept ?? new Set(all)];
const names = (vs: string[]) => vs.map((v) => __(v)).join(", ");
    const [more, less] = [[...b].filter((v) => !a.has(v)), [...a].filter((v) => !b.has(v))];
    if (more.length) return __("By {0}, it also counts: {1}.", [__(label), names(more)]);
    if (less.length) return __("By {0}, it leaves out: {1}.", [__(label), names(less)]);
  }
  // The start is enough: a period up to today and one up to its end hold the same.
  if (right.period?.now && theirs.period?.now && right.period.now.from !== theirs.period.now.from) return __("It looks at other days: {0}.", [`${theirs.period.now.from} – ${theirs.period.now.to}`]);
  if (right.period?.now && theirs.period && !theirs.period.now) return __("It looks at other days: {0}.", [__("All the time")]);
  if ((right.period?.compare || null) !== (theirs.period?.compare || null) && right.period?.compare) return __("It doesn't compare with the period asked for.");
  if (!sameFigures(right, theirs)) return measured(right) || measured(theirs) ? __("Its figures are others.") : sameQuestion(wanted, proposed) ? null : __("It asks for something else.");

  // Few records can look alike by chance: all the time has more.
  if (wanted.period && proposed.period) {
    const always = (r: DataReport): DataReport => ({ ...r, period: { field: r.period!.field, range: "all" }, limit: undefined });
    const [a, b] = [await read(always(wanted)), await read(always(proposed))];
    if (!sameFigures(a, b)) return __("Its figures are right for these days only by chance: over all the time they are others.");
    if (!measured(a) && !sameQuestion(wanted, proposed)) return __("It asks for something else.");
  } else if (!measured(right) && !sameQuestion(wanted, proposed)) return __("It asks for something else.");
  if (question.chart && wanted.chart !== proposed.chart) return __("Its chart is another one.");
  return null;
}

/** There are records to answer it with, on any date. */
async function answerable(raw: NonNullable<Question["report"]>) {
  const { report } = checkReport(raw);
  const r = await reportResult({ ...report, ...(report.period ? { period: { field: report.period.field, range: "all" } } : {}) }) as any;
  return !r.denied && !r.issue && !!measured(r);
}

export function gradeWords(mentions: string[], text: string): string | null {
  const flat = (v: string) => v.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[\u2018\u2019]/g, "'");
  const said = flat(text);
  const missing = mentions.map((m) => m.split("|")).find((any) => !any.some((m) => said.includes(flat(m))));
  return missing ? __("It doesn't mention: {0}.", [missing[0]]) : null;
}

/* ----------------------------------------------------------------- asking */

const seconds = (since: number) => Math.round((Date.now() - since) / 100) / 10;

async function askOne(q: Asked, model: string, language: string, signal: AbortSignal): Promise<Graded> {
  const spent = { input: 0, output: 0, cached: 0 };
  const started = Date.now();
  const waited = AbortSignal.timeout(PATIENCE);
  const end = (more: Partial<Graded>): Graded => ({ id: idOf(q), ok: false, seconds: seconds(started), ...spent, ...more });
  try {
    const messages: HelpMessage[] = [];
    let last: Awaited<ReturnType<typeof help>> | null = null;
    for (const content of turnsOf(q)) {
      messages.push({ role: "user", content });
      // As a user of that language: the names of the screen too.
      last = await withLanguage(language, () => help({ messages, model, quiet: true, signal: AbortSignal.any([signal, waited]), onUsage: (u) => { spent.input += u.input; spent.output += u.output; spent.cached += u.cached || 0; } }));
      messages.push({ role: "assistant", content: last.message, topics: last.topics, ...(last.proposal ? { proposal: last.proposal } : {}) });
    }
    const took = seconds(started);
    const reports = last?.proposal?.reports ?? [];
    if (!q.report) {
      const why = reports.length ? __("It made a report instead of answering.") : gradeWords(q.mentions!, last!.message);
      return end({ ok: !why, ...(why ? { why } : {}), seconds: took, answer: cut(last!.message, 1500) });
    }
    if (!reports.length) return end({ why: __("It made no report."), seconds: took, answer: cut(last!.message, 1500) });
    let why: string | null = null;
    // Several reports are right if one of them answers.
    for (const r of reports) if (!(why = await gradeReport(q, r.definition).catch((e) => plain(e)))) break;
    return end({ ok: !why, ...(why ? { why } : {}), seconds: took, answer: cut(JSON.stringify(reports.map((r) => ({ title: r.title, ...r.definition }))), 4000) });
  } catch (e) {
    if (signal.aborted) throw e;
    if (waited.aborted) return end({ why: __("It took more than {0} minutes.", [PATIENCE / 60_000]) });
    // What the loop says when it goes round and round is the model's; the rest, the provider's.
    const mine = /didn't get to an answer/.test(String(e?.message));
    return end({ why: cut(plain(e), 600), ...(mine ? {} : { failed: true }) });
  }
}

/** The models that have a provider with its key. */
async function models() {
  const keyed = new Set((await loopar.db.getAll("AI Provider", ["name", "api_key"])).filter((p: any) => p.api_key).map((p: any) => p.name));
  const rows = await loopar.db.getAll("AI Model", ["name", "ai_provider", "model_id", "input_price", "output_price", "cached_price"]);
  return rows.filter((m: any) => keyed.has(m.ai_provider)).map((m: any) => ({ name: m.name as string, provider: (m.ai_provider || null) as string | null, id: (m.model_id || m.name) as string, price: priceOf(m) }));
}

/** Its table comes with the update of the loopar app. */
const assertInstalled = async () => {
  if (!await loopar.db.hasTable(COMPARISON)) loopar.throw({ code: 409, message: __("Update the loopar app first (App Manager).") });
};

export async function options(wanted?: unknown) {
  await assertInstalled();
  const { all, language } = await languageOf(wanted);
  return {
    models: await models(), language, languages: all,
    questions: (await questions(language)).map((q) => ({ id: idOf(q), app: q.app, ask: turnsOf(q).join(" → "), words: !q.report })),
  };
}

const runningOf = (name: string) => listJobs({ active: true }).find((j) => j.kind === "ai-comparison" && j.meta?.comparison === name) ?? null;
const line = (m: ModelResult) => `${m.model} ${m.graded.filter((g) => g.ok).length}/${m.graded.length}`;

/** Starts it: each model at once, one question after another. */
export async function start({ models: chosen, questions: picked, language: wantedLanguage }: { models?: string[]; questions?: string[]; language?: string }) {
  await assertInstalled();
  const usable = await models();
  const these = usable.filter((m) => (chosen || []).includes(m.name));
  const { language } = await languageOf(wantedLanguage);
  const all = await questions(language);
  const wanted = picked?.length ? all.filter((q) => picked.includes(idOf(q))) : all;
  // Without records, saying that there are none is as right as making the report.
  const asked: Asked[] = [];
  for (const q of wanted) if (!q.report || await answerable(q.report)) asked.push(q);
  if (!these.length) return loopar.throw({ code: 400, message: __("Choose at least one model.") });
  if (these.length > MAX_MODELS) return loopar.throw({ code: 400, message: __("At most {0} models at once.", [MAX_MODELS]) });
  if (!asked.length) return loopar.throw({ code: 400, message: wanted.length ? __("There are no records to answer those questions with.") : __("Choose at least one question.") });
  if (listJobs({ active: true }).some((j) => j.kind === "ai-comparison")) return loopar.throw({ code: 409, message: __("Another comparison is running. Wait for it, or stop it.") });

  const results: Results = {
    language,
    questions: asked.map((q) => ({ id: idOf(q), app: q.app, ask: turnsOf(q).join(" → ") })),
    ...(wanted.length > asked.length ? { skipped: wanted.filter((q) => !asked.includes(q)).map((q) => turnsOf(q).join(" → ")) } : {}),
    models: these.map(({ name, provider, price }) => ({ model: name, provider, price, graded: [] })),
  };
  const doc = await loopar.newDocument(COMPARISON, { title: `${these.map((m) => m.name).join(" · ")} (${languageName(language)})`, owner_user: loopar.auth.user(), started_at: new Date().toISOString(), state: "running", questions: asked.length, results: JSON.stringify(results) }) as any;
  await doc.save();
  const name = doc.name as string;

  // One write at a time: the models end their questions when they like.
  let saving = Promise.resolve();
  const save = (state = "running") => (saving = saving.then(async () => {
    await loopar.db.qx()(COMPARISON).where({ name }).update({ state, summary: results.models.map(line).join(" · "), results: JSON.stringify(results) });
  }));

  const job = startJob({
    kind: "ai-comparison", title: "Compare AI models", key: `ai-comparison:${name}`, meta: { comparison: name },
    run: async (ctl) => {
      ctl.stoppable(true);
      const total = these.length * asked.length;
      let done = 0;
      try {
        await Promise.all(results.models.map(async (m) => {
          for (const q of asked) {
            const graded = await askOne(q, m.model, language, ctl.signal);
            m.graded.push(graded);
            ctl.progress(++done, total, m.model);
            await save();
            // It never answered: the key, the address or the model is wrong.
            if (graded.failed && m.graded.length >= 2 && m.graded.every((g) => g.failed)) { m.stopped = graded.why; done += asked.length - m.graded.length; await save(); return; }
          }
        }));
        await save("completed");
      } catch (e) {
        await save(ctl.signal.aborted ? "stopped" : "failed");
        if (!ctl.signal.aborted) throw e;
      } finally { ctl.stoppable(false); }
    },
  });
  return { name, job };
}

/** A comparison as it is now. */
export async function show(name: string) {
  const [row] = name ? await loopar.db.getAll(COMPARISON, ["name", "title", "state", "started_at", "results"], { name }) : [];
  if (!row) return loopar.throw({ code: 404, message: __("That comparison doesn't exist.") });
  const running = runningOf(name);
  // The server stopped in the middle.
  const state = row.state === "running" && !running ? "stopped" : row.state;
  return { name: row.name, title: row.title, state, started_at: row.started_at, results: loopar.utils.JSONparse(row.results, { questions: [], models: [] }), job: running ? publicJob(running, { withLog: false }) : null };
}

export const stop = (name: string) => ({ stopped: stopJob(runningOf(name)) });
