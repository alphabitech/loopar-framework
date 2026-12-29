/**
 * The conversations with the assistant (assistant.ts): each one a record of
 * its user, with what was said, the plans and what was built, and the
 * documents it was about — so an entity can tell which conversations read,
 * created or changed it.
 *
 * Two kinds, that never mix: `build` changes the site, for who may write its
 * code; `help` makes reports and explains, for the people who use it.
 *
 * The browser sends words and says which plan to build; the plan is the one
 * kept here, never one that comes back from it.
 */
import type { StepKind } from "./chat-loop.ts";
import { randomUUID } from "node:crypto";
import { loopar, PermissionManager, __ } from "loopar";
import { currentJob, listJobs, publicJob, startJob, stopJob } from "loopar/core/jobs/jobs";
import { CORE_RUN } from "loopar/core/document/entity-code";
import { assertPlan, assist } from "./assistant.ts";
import { buildPlan, undoPlan } from "./plan-build.ts";
import type { Built } from "./plan-build.ts";
import { PAGE, changedSince } from "./plan-spec.ts";
import { wholeSource } from "loopar/core/ai/source-reader";
import type { Plan } from "./plan-spec.ts";
import { help, helpTopics, preview, saveProposal } from "./report-helper.ts";
import type { Proposal, Saved } from "./report-helper.ts";
import { assistantActions, openRecord } from "loopar/core/document/assistant-actions";
import type { OpenRecord } from "loopar/core/document/assistant-actions";
import { openCode, tellCode } from "./open-code.ts";
import { canvasOf, fingerprint, intoDesign, newDesign, onlyChange, openDesign } from "./open-design.ts";
import type { OpenDesign } from "./open-design.ts";
import { DEFAULTS, agentOf, agentsFor } from "./agents.ts";
import type { Agent } from "./agents.ts";
import { allowedTopics } from "./topics.ts";
import { attach, attachedBy, dropAttached } from "./attachments.ts";
import type { Attached } from "./attachments.ts";
import { act, cardOf, saidOf } from "./prepared-actions.ts";
import type { Prepared } from "./prepared-actions.ts";
import { assertHelpLeft, count, helpLeft } from "./ai-usage-count.ts";
import type { Kind } from "./ai-usage-count.ts";
import { INCLUDED, assertIncluded, countIncluded, includedAI } from "./ai-included.ts";

const CONVERSATION = "AI Conversation";
const DOCUMENTS = "AI Conversation Document";
const MAX_MESSAGE = 10_000;
const MAX_KEPT = 200;
const LISTED = 100;

export interface Message {
  id: string;
  at: string;
  role: "user" | "assistant";
  content: string;
  plan?: Plan;
  /** The plan was built, or another one came after: it can't be built from here. */
  closed?: boolean;
  /** The user said no to the plan. */
  discarded?: boolean;
  /** The plan was put in the designer, to be saved there or not. */
  designed?: boolean;
  /** Apps of the plan with changes not committed. */
  uncommitted?: string[];
  built?: Built[];
  /** What takes the build back (plan-build.ts). */
  undo?: string;
  /** Server code was saved: the run of the core that doesn't have it. */
  restart?: string;
  /** What to ask for next (Plan.next). */
  next?: string;
  /** Said by Loopar and not sent to the model. */
  error?: boolean;
  /** The user stopped the answer. */
  stopped?: boolean;
  /** Written by Loopar for the model. */
  auto?: boolean;
  activity?: Activity;
  /** The code files it read: what a name in the answer refers to. */
  files?: string[];
  /** What it needed to know (topics.ts): it has it for the rest of the conversation. */
  topics?: string[];
  /** Who answered, when it isn't the one for everybody. */
  by?: string;
  /** help: the reports it proposes, and what they were saved as. */
  proposal?: Proposal;
  saved?: Saved;
  /** Files the user gave with it. */
  attached?: Attached[];
  /** Code files that were in their editor when they said it. */
  code?: string[];
  /** help: what it prepared to be done with a button, and what was done. */
  prepared?: Prepared;
}

/** What was done to answer: each step, at its second; `said`: words of the model on the way; `aside`: it looked at nothing. */
export interface Activity { seconds: number; steps: { t: number; text: string; said?: boolean; aside?: boolean }[] }
const MAX_STEPS = 200;

/** How a conversation used a document: the later ones say more. */
const USES = ["open", "read", "changed", "created"] as const;
export type Use = (typeof USES)[number];
interface Used { document_type: string; document: string; use: Use }

const plain = (e: any) => String(e?.message || e).replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]*>/g, "");
const me = () => loopar.auth.user() as string;
const message = (role: Message["role"], content: string, more: Partial<Message> = {}): Message => ({ id: randomUUID(), at: new Date().toISOString(), role, content, ...more });

/* ---------------------------------------------------------------- records */

/** The site has the conversations' table: it comes with the update of the loopar app. */
const installed = async () => await loopar.db.hasTable(CONVERSATION) && await loopar.db.hasTable(DOCUMENTS)
  && await loopar.db.knex.schema.hasColumn(CONVERSATION, "agent");
const assertInstalled = async () => {
  if (!await installed()) loopar.throw({ code: 409, message: "Update the loopar app first (App Manager): the assistant keeps its conversations in it." });
};

/** One of the user's own, of that kind; any other is as if it didn't exist. */
async function own(name: string, kind: Kind = "build") {
  await assertInstalled();
  const doc = name ? await loopar.getDocument(CONVERSATION, name, null, { ifNotFound: null }) : null;
  if (!doc || doc.owner_user !== me() || (doc.kind || "build") !== kind) return loopar.throw({ code: 404, message: "That conversation doesn't exist." });
  return doc;
}

const messagesOf = (doc: any): Message[] => { try { return JSON.parse(doc.messages || "[]"); } catch { return []; } };
const usedOf = async (doc: any): Promise<Used[]> => ((await doc.documents) || []).map(({ document_type, document, use }: any) => ({ document_type, document, use }));

/** Adds messages (and the documents they are about) to a conversation as it is now. */
async function append(name: string, added: Message[], used: Used[] = [], change: (all: Message[]) => void = () => {}, about: About | null = null, agent: Agent | null = null) {
  const doc = await loopar.getDocument(CONVERSATION, name) as any;
  const all = messagesOf(doc);
  change(all);
  // A plan is approved while it is the last thing said.
  if (added.length) for (const m of all) if (m.plan) m.closed = true;
  all.push(...added);
  // The code of a plan that is closed is in the files, or was never written.
  for (const m of all) if (m.closed && m.plan) m.plan.code = m.plan.code.map((c) => ({ ...c, content: "" }));
  doc.messages = JSON.stringify(all.slice(-MAX_KEPT));
  doc.last_at = new Date().toISOString();
  if (agent) doc.agent = agent.key;
  if (about) Object.assign(doc, { about_type: about.type, about: about.name });

  const uses = new Map((await usedOf(doc)).map((u) => [`${u.document_type}:${u.document}`, u]));
  for (const u of used) {
    const key = `${u.document_type}:${u.document}`;
    const before = uses.get(key);
    if (!before || USES.indexOf(u.use) > USES.indexOf(before.use)) uses.set(key, u);
  }
  doc.documents = [...uses.values()];
  await doc.save();
}

const typeOf = (name: string) => (loopar.getRef(name) as any)?.__ENTITY__ || "Entity";
const usedByBuild = (built: Built[]): Used[] => built.map((b) => ({
  document_type: b.kind === "app" ? "App" : b.kind === "module" ? "Module" : b.kind === "page" ? PAGE : typeOf(b.name),
  document: b.name,
  use: b.action === "create" && b.kind !== "code" ? "created" : "changed",
}));

const runningJob = (name: string) => listJobs({ user: me(), active: true }).find((j) => j.kind === "assistant" && j.meta?.conversation === name) ?? null;
const assertIdle = (name: string) => { if (runningJob(name)) loopar.throw({ code: 409, message: "This conversation is still working on the last request." }); };
const job = (name: string, title: string, run: () => Promise<unknown>, key = `assistant:${name}`) => {
  const started = startJob({ kind: "assistant", title, key, meta: { conversation: name }, run });
  if (started.alreadyRunning) loopar.throw({ code: 409, message: "Another plan is being built. Try again when it ends." });
  return started;
};

/* ------------------------------------------------------------------ about */

/**
 * What a conversation is about: its group. An entity or a page by its name; an
 * app or a module; a report. Of the site's records, what they are, never which.
 */
export interface About { type: string; name: string }
const NAMED = ["App", "Module", "Data Report"];
const DESIGNED = ["Entity", PAGE];

/** The page of a module goes by its name alone: /desk/billing. */
async function moduleCalled(name: unknown) {
  if (!name || loopar.getRef(String(name))) return null;
  const wanted = String(name).toLowerCase();
  return (await loopar.db.getAll("Module", ["name"]) as { name: string }[]).find((m) => m.name.toLowerCase() === wanted)?.name ?? null;
}

/** The same the browser works out from its address (assistant-about.ts). Null: nothing in particular. */
async function aboutOf(screen: unknown, record: unknown, report: unknown): Promise<About | null> {
  if (report) return { type: "Data Report", name: String(report).slice(0, 140) };
  const ref = screen ? loopar.getRef(String(screen)) as any : null;
  if (!ref) { const module = await moduleCalled(screen); return module ? { type: "Module", name: module } : null; }
  const type = ref.__NAME__ as string;
  if (NAMED.includes(type)) return record ? { type, name: String(record).slice(0, 140) } : null;
  if (!DESIGNED.includes(type)) return { type: typeOf(type), name: type };
  const designed = record ? loopar.getRef(String(record)) as any : null;
  return designed ? { type: typeOf(designed.__NAME__), name: designed.__NAME__ } : null;
}

/** Where a build leaves a conversation: with the app it made; one that wasn't about anything, with the first thing it made. */
function aboutBuilt(built: Built[], before: string | null): About | null {
  const made = built.filter((b) => b.action === "create" && b.kind !== "code");
  const one = made.find((b) => b.kind === "app") ?? (before ? null : made.find((b) => b.kind === "module") ?? made[0]);
  const [used] = one ? usedByBuild([one]) : [];
  return used ? { type: used.document_type, name: used.document } : null;
}

/* ---------------------------------------------------------------- reading */

/** Who only asks for help doesn't choose who is paid for it: who sets the AI up does. */
const mayChoose = (kind: Kind) => kind === "build" || PermissionManager.can("AI", "update");

/**
 * The user's conversations, the latest first; `document`: only those about it
 * and the ones that read, created or changed it, which say so in `use`.
 */
export async function history({ document: asked = null, type = null }: { document?: string | null; type?: string | null } = {}, kind: Kind = "build") {
  // An app and an entity can have the same name; an entity's may come as the address has it.
  const named = NAMED.includes(String(type)) ? String(type) : null;
  const document = asked && (named ? String(asked) : (loopar.getRef(String(asked)) as any)?.__NAME__ ?? await moduleCalled(asked) ?? String(asked));
  const model = kind === "help" ? await whoHelps() : await modelName();
  const models = mayChoose(kind) ? await usableModels() : [];
  if (!await installed()) return { conversations: [], model, models, agents: [], needs_update: true };
  const agents = await agentsShown(kind);

  let ids: number[] | null = null;
  const uses = new Map<number, Use>();
  if (document) {
    const rows = await loopar.db.qx()(DOCUMENTS).where({ parent_document: CONVERSATION, document, ...(named ? { document_type: named } : {}) }).select("parent_id", "use");
    for (const r of rows) uses.set(Number(r.parent_id), r.use);
    ids = [...uses.keys()];
  }
  const query = loopar.db.qx()(CONVERSATION).where({ owner_user: me() }).whereNull("__deleted_at__")
    .where((w) => (kind === "help" ? w.where({ kind }) : w.where({ kind }).orWhereNull("kind").orWhere({ kind: "" })));
  if (ids) query.where((w) => w.where({ about: document, ...(named ? { about_type: named } : {}) }).orWhereIn("id", ids!));
  const rows = await query.orderBy("last_at", "desc").limit(LISTED).select("id", "name", "title", "last_at", "about", "about_type");
  return { conversations: rows.map((r: any) => ({ name: r.name, title: r.title, at: r.last_at, ...(r.about ? { about: { type: r.about_type, name: r.about } } : {}), ...(uses.has(Number(r.id)) ? { use: uses.get(Number(r.id)) } : {}) })), model, models, agents };
}

/** The agents this person can choose, as the browser shows them: who reads what they write, and what they could ask for. */
async function agentsShown(kind: Kind) {
  const topics = kind === "help" ? await helpTopics() : [];
  const actions = kind === "help" ? await assistantActions() : [];
  return Promise.all((await agentsFor(kind)).map(async ({ key, title, description, model, skills }) => {
    const parts = new Set(allowedTopics(topics, skills).flatMap((t) => t.parts.map((p) => p.name)));
    return {
      key, title, description, model: model ? await modelName(model) : null,
      ...(kind === "help" ? { reports: parts.has("reports"), examples: actions.filter((a) => a.example && parts.has(a.name)).map((a) => a.example!()) } : {}),
    };
  }));
}

/** Who answers: what is written, and what it looks up, goes there. Null: nobody yet. */
async function modelName(which: string | null = null) {
  try {
    const name = which || (await loopar.getDocument("AI") as any).ai_model;
    const row = name && (await loopar.db.getAll("AI Model", ["name", "ai_provider"], { name }))[0];
    return row ? { name: row.name, provider: row.ai_provider || null } : null;
  } catch { return null; }
}

const helpModel = async () => { const ai = await loopar.getDocument("AI") as any; return (ai.help_model || ai.ai_model || null) as string | null; };

/** Who answers for help: a model of the site, else the one its plan includes. */
async function whoHelps(kept: string | null = null) {
  const own = kept || await helpModel();
  if (own) return modelName(own);
  const included = await includedAI();
  return included && { name: "", provider: included.provider, included: true };
}

/** The models a new conversation can choose: those whose provider has its key. */
async function usableModels() {
  try {
    const keyed = new Set((await loopar.db.getAll("AI Provider", ["name", "api_key"])).filter((p) => p.api_key).map((p) => p.name));
    return (await loopar.db.getAll("AI Model", ["name", "ai_provider"])).filter((m) => keyed.has(m.ai_provider)).map((m) => ({ name: m.name as string, provider: m.ai_provider as string }));
  } catch { return []; }
}

/** A conversation as the browser shows it. The code of its plans travels as a diff. */
export async function open(name: string, kind: Kind = "build") {
  const doc = await own(name, kind);
  const running = runningJob(name);
  return {
    conversation: {
      name: doc.name, title: doc.title, about: doc.about ? { type: doc.about_type, name: doc.about } : null, agent: doc.agent || null, model: kind === "help" ? await whoHelps(doc.ai_model) : await modelName(doc.ai_model),
      messages: await Promise.all(messagesOf(doc).map(async ({ restart, plan, prepared, ...m }) => ({
        ...m,
        // The card is asked for apart, as it is now.
        ...(prepared ? { prepared: { action: prepared.action, ...(prepared.done ? { done: { ...prepared.done, said: await saidOf(prepared) } } : {}) } } : {}),
        ...(restart === CORE_RUN ? { restart: true } : {}),
        // It can't be built over what somebody changed after it was made.
        ...(plan && !m.closed ? { changed: changedSince(plan) } : {}),
        ...(plan ? { plan: { ...plan, code: plan.code.map(({ content: _content, ...c }) => c) } } : {}),
      }))),
    },
    job: running ? publicJob(running, { withLog: false }) : null,
    ...(kind === "help" ? await share(doc.ai_model) : {}),
  };
}

/** What is left of the AI of the plan, when it is the one that answers. */
async function share(kept: string | null = null) {
  return { included: kept || await helpModel() ? null : await includedAI() };
}

export async function remove(name: string, kind: Kind = "build") {
  const doc = await own(name, kind);
  assertIdle(name);
  const files = messagesOf(doc).flatMap((m) => m.attached ?? []);
  await doc.delete({ sofDelete: false });
  dropAttached(files);
  return { removed: true };
}

/* ---------------------------------------------------------------- talking */

/** What the user has in front when they ask. */
interface Screen { screen?: string | null; report?: string | null; record?: OpenRecord | null; place?: string; code?: string; design?: OpenDesign | null }

/** The assistant's answer to what the conversation says now, added to it. An error is an answer too. */
async function answer(name: string, { screen = null, report = null, record = null, place = "", code = "", design = null }: Screen = {}) {
  const used = new Map<string, Used>();
  const doc = await loopar.getDocument(CONVERSATION, name) as any;
  const job = currentJob();
  const files = new Set<string>();
  const started = Date.now();
  const since = () => Math.round((Date.now() - started) / 1000);
  const steps: Activity["steps"] = [];
  const how = () => ({ activity: { seconds: since(), steps }, ...(files.size ? { files: [...files] } : {}) });
  const onStep = (text: string, kind?: StepKind) => { if (steps.length < MAX_STEPS) steps.push({ t: since(), text, ...(kind ? { [kind]: true } : {}) }); };
  const kind: Kind = doc.kind === "help" ? "help" : "build";
  const spent = { input: 0, output: 0 };
  const agent = await agentOf(kind, doc.agent);
  const by = agent && agent.key !== DEFAULTS[kind] ? { by: agent.title } : {};
  const onUsage = (u: { input: number; output: number }) => { spent.input += u.input; spent.output += u.output; };
  job?.stoppable(true);
  try {
    if (kind === "help") {
      const { message: content, topics, proposal, prepared } = await help({ agent, messages: messagesOf(doc).filter((m) => !m.error && !m.stopped), report, screen, record, place, code, model: doc.ai_model || await helpModel() || INCLUDED, signal: job?.signal, onStep, onUsage });
      await append(name, [message("assistant", content, { ...(proposal ? { proposal } : {}), ...(prepared ? { prepared } : {}), ...(topics.length ? { topics } : {}), ...by, ...how() })]);
      return;
    }
    const { message: content, topics, plan, uncommitted } = await assist({
      agent,
      messages: messagesOf(doc).filter((m) => !m.error && !m.stopped), entity: screen, design, place, code,
      model: doc.ai_model || null, signal: job?.signal,
      onStep, onUsage,
      onFile: (file) => files.add(file),
      onRead: (document) => used.set(document, { document_type: typeOf(document), document, use: "read" }),
    });
    await append(name, [message("assistant", content, { plan, ...(topics.length ? { topics } : {}), ...by, ...how(), ...(uncommitted?.length ? { uncommitted } : {}) })], [...used.values()]);
  } catch (e) {
    const stopped = !!job?.signal.aborted;
    if (!stopped) console.error("[assistant]", e?.message || e);
    await append(name, [message("assistant", stopped ? __("Stopped.") : plain(e), { ...(stopped ? { stopped } : { error: true }), ...how() })], [...used.values()]);
  } finally {
    job?.stoppable(false);
    await count(kind, spent, doc.owner_user).catch((e) => console.warn("[assistant] usage:", e?.message || e));
  }
}

/** Stops the answer a conversation is waiting for. Building isn't stopped halfway: it ends, and can be undone. */
export async function stop(name: string, kind: Kind = "build") {
  await own(name, kind);
  const running = runningJob(name);
  return { stopped: stopJob(running) };
}

/** A code file an answer talks about. */
export function source(path: string) {
  return wholeSource(path) ?? loopar.throw({ code: 404, message: "There is no code file there." });
}

/** Says something in a conversation (a new one without `name`) and has it answered. `retry`: answers the last message again. */
export async function say({ name = null, content = "", open: screen = null, report = null, model = null, files = null, record = null, designing = true, design = null, agent: who = null, code = null, beside = null, retry = false, auto = false }: Record<string, any>, kind: Kind = "build") {
  await assertInstalled();
  const said = String(content ?? "").trim().slice(0, MAX_MESSAGE);
  if (!said && !files?.length && !(retry && name)) return loopar.throw({ code: 400, message: "There is no message." });
  const kept = name ? await own(String(name), kind) : null;
  if (kind === "help") await assertHelpLeft();
  // Chosen for the conversation, and it can be another one later. The one asked for that isn't there any more, or never was, is the one for everybody.
  const agent = await agentOf(kind, who ?? kept?.agent);
  // Another company's model hasn't been told what was said: it is chosen once, for the whole conversation.
  const ai = await loopar.getDocument("AI") as any;
  const chosen = kept?.ai_model ? kept.ai_model as string : String((mayChoose(kind) && model) || (!kept && agent?.model) || (kind === "help" ? await helpModel() : ai.ai_model) || "") || null;
  if (!kept && mayChoose(kind) && model && !(await usableModels()).some((m) => m.name === chosen)) return loopar.throw({ code: 400, message: `The AI model "${chosen}" can't be used: check its provider and its key.` });
  // Not configured: said now, before anything is kept.
  const included = kind === "help" && !chosen ? await includedAI() : null;
  if (included) assertIncluded(included);
  else await ai.getSettings(chosen);
  const ref = screen ? loopar.getRef(String(screen)) as any : null;
  const used: Used[] = ref && kind === "build" && designing ? [{ document_type: typeOf(ref.__NAME__), document: ref.__NAME__, use: "open" }] : [];

  const on = await openRecord(ref?.__NAME__, record);
  const files_open = openCode(code);
  const about = await aboutOf(designing && kind === "build" ? "Entity" : screen, designing && kind === "build" ? screen : record, report);
  const now: Screen = {
    design: kind === "help" ? null : designing ? openDesign(ref, design) : newDesign(design),
    screen: kind === "help" || designing ? ref?.__NAME__ ?? null : null, report: report ? String(report) : null, record: kind === "help" ? on : null,
    code: tellCode(files_open, (Array.isArray(beside) ? beside : []).slice(0, 40).map((f) => String(f).slice(0, 200))),
    // An app or a module goes by its name; of the site's records only what they are.
    place: about?.type === "Module" && !ref ? `The user is on the page of the module "${about.name}".` : kind === "help" || designing || !ref ? "" : on && ["App", "Module"].includes(on.document) ? `The user has the ${on.document.toLowerCase()} "${on.name}" open: "this" or "here" is it, unless they say otherwise.` : `The user is on the screen of "${ref.__NAME__}" (its list or one of its records): "this" is that entity, unless they say otherwise.`,
  };
  let id = kept ? kept.name as string : null;
  if (id) assertIdle(id);
  const attached = attachedBy(files);
  if (!id) {
    const doc = await loopar.newDocument(CONVERSATION, { title: (said || attached.map((f) => f.name).join(", ")).replace(/\s+/g, " ").slice(0, 80), owner_user: me(), kind, ai_model: chosen, agent: agent?.key ?? null, messages: "[]", about_type: about?.type ?? null, about: about?.name ?? null }) as any;
    await doc.save();
    id = doc.name as string;
  } else if (agent && who && agent.key !== (kept!.agent || DEFAULTS[kind])) await append(id, [], [], undefined, null, agent);
  if (said || attached.length) await append(id, [message("user", said, { ...(auto ? { auto: true } : {}), ...(attached.length ? { attached } : {}), ...(files_open.length ? { code: files_open.map((f) => f.path) } : {}) })], used);
  await count(kind, { questions: 1 });
  if (included) await countIncluded();
  return { name: id, job: job(id, "Assistant", () => answer(id!, now)) };
}

/* --------------------------------------------------------------- building */

const find = (all: Message[], id: string, has: (m: Message) => unknown) => all.find((m) => m.id === id && has(m));

/** Builds the plan of a message. What can't be saved goes back to the model, whose answer is only another plan. */
export async function build(name: string, id: string) {
  const doc = await own(name);
  assertIdle(name);
  const from = find(messagesOf(doc), id, (m) => m.plan && !m.closed);
  if (!from) return loopar.throw({ code: 409, message: "That plan was built already, or another one came after." });
  if (from.plan!.unsaved) return loopar.throw({ code: 409, message: __("That plan was made from changes that aren't saved: see it in the designer, and save it there.") });
  const plan = await assertPlan(from.plan);

  return {
    job: job(name, "Build the plan", async () => {
      const { built, failed, undo: undoId, restart } = await buildPlan(plan);
      const names = [...new Set(built.map((b) => b.name))].join(", ");
      const added: Message[] = [];
      if (built.length) added.push(message("assistant", failed ? __("Built so far: {0}", [names]) : __("Done: {0}", [names]), { built, undo: undoId, restart, ...(failed ? {} : { next: plan.next }) }));
      if (failed) {
        added.push(message("assistant", __("{0} could not be saved: {1}", [failed.name, failed.error]), { error: true }));
        added.push(message("user", `Saving ${failed.name} failed: ${failed.error}\nWhat was built before it stays. Propose a corrected plan with only what is left.`, { auto: true }));
      }
      await append(name, added, usedByBuild(built), undefined, aboutBuilt(built, doc.about || null));
      if (failed) await answer(name);
      return { touched: built.map(({ kind, name: n }) => ({ kind, name: n })) };
    }, "assistant-build"),
  };
}

/**
 * The plan in the canvas of the designer, as it is there now: nothing is
 * saved. `stale`: a page is written whole, and it isn't the one the plan was
 * made from. `same`: it is there already.
 */
export async function design(name: string, id: string, elements: unknown) {
  const doc = await own(name);
  assertIdle(name);
  const from = find(messagesOf(doc), id, (m) => m.plan && !m.closed);
  const change = from && onlyChange(from.plan!);
  const canvas = canvasOf(elements);
  if (!change || !canvas) return loopar.throw({ code: 409, message: "That plan can't be seen in the designer." });
  if (change.page && fingerprint(change.page.elements) === fingerprint(canvas)) return { same: true };
  const made = change.page ?? change.entity!;
  if (change.page?.seen && change.page.seen !== fingerprint(canvas)) return { stale: true };
  const result = intoDesign(change, canvas);
  if (!result.added.length && !result.changed.length && !result.removed) return { same: true };
  await append(name, [], [], (all) => { const m = find(all, id, () => true); if (m) m.designed = true; }, made.action === "create" && !doc.about ? { type: change.page ? PAGE : "Entity", name: made.name } : null);
  return result;
}

/** The user doesn't want the plan: it can't be built any more, and the model is told so. */
export async function discard(name: string, id: string) {
  const doc = await own(name);
  assertIdle(name);
  if (!find(messagesOf(doc), id, (m) => m.plan && !m.closed)) return loopar.throw({ code: 409, message: "That plan was built already, or another one came after." });
  await append(name, [], [], (all) => {
    const m = find(all, id, () => true);
    if (m) Object.assign(m, { closed: true, discarded: true });
  });
  return { discarded: true };
}

/** Takes back what a message built, if nobody used it since. */
export async function undo(name: string, id: string) {
  const doc = await own(name);
  assertIdle(name);
  const from = find(messagesOf(doc), id, (m) => m.undo);
  if (!from) return loopar.throw({ code: 409, message: "There is nothing to undo there." });

  return {
    job: job(name, "Undo the plan", async () => {
      try {
        const { undone, touched, restart } = await undoPlan(from.undo!);
        await append(name, [message("assistant", __("Undone: {0}", [undone.join(", ")]), { restart })], [], (all) => {
          const m = find(all, id, () => true);
          if (m) { delete m.undo; delete m.restart; delete m.next; delete m.built; }
        });
        return { touched };
      } catch (e) {
        await append(name, [message("assistant", plain(e), { error: true })]);
        return { touched: [] };
      }
    }, "assistant-build"),
  };
}

/* ------------------------------------------------------------------- help */

/** A proposal of the conversation, still to be saved or not. */
async function proposalOf(name: string, id: string, waiting = true) {
  const m = find(messagesOf(await own(name, "help")), id, (x) => x.proposal && (!waiting || (!x.saved && !x.discarded)));
  return m?.proposal ?? loopar.throw({ code: 409, message: "Those reports were saved already, or discarded." });
}

/** Something prepared in the conversation. Only the last one of its kind can be done: another took the place of the others. */
async function preparedOf(name: string, id: string) {
  const all = messagesOf(await own(name, "help"));
  const m = find(all, id, (x) => x.prepared && !x.discarded);
  if (!m || all.some((x, i) => i > all.indexOf(m) && x.prepared?.action === m.prepared!.action && !x.discarded)) return loopar.throw({ code: 409, message: __("It was discarded, or another one took its place.") });
  return m.prepared!;
}
const keepPrepared = (name: string, id: string, more: Partial<Prepared>) => append(name, [], [], (all) => { const m = find(all, id, (x) => x.prepared); if (m) Object.assign(m.prepared!, more); });
const textsOnly = (raw: any) => Object.fromEntries(Object.entries(raw && typeof raw === "object" ? raw : {}).slice(0, 500).map(([k, v]) => [k.slice(0, 100), String(v ?? "").slice(0, 5000)]));
/** Conversations with something being done: two windows don't do it twice. */
const acting = new Set<string>();
async function alone<T>(name: string, run: () => Promise<T>): Promise<T> {
  const key = `${loopar.tenantId}:${name}`;
  assertIdle(name);
  if (acting.has(key)) return loopar.throw({ code: 409, message: __("It is already being done.") });
  acting.add(key);
  try { return await run(); } finally { acting.delete(key); }
}

/** What a user of the site may do with their conversations about reports and help. */
export const HELP: Record<string, (data: Record<string, any>) => Promise<unknown>> = {
  mine: async (d) => ({ ...await history({ document: d.document, type: d.type }, "help"), left: await helpLeft(), ...await share() }),
  open: (d) => open(String(d.name ?? ""), "help"),
  say: (d) => say({ name: d.name, content: d.content, open: d.open, report: d.report, record: d.record, code: d.code, beside: d.beside, model: d.model, agent: d.agent, files: d.files, retry: d.retry }, "help"),
  attach: async (d) => ({ files: await attach(d.__REQ_FILES__) }),
  stop: (d) => stop(String(d.name ?? ""), "help"),
  remove: (d) => remove(String(d.name ?? ""), "help"),
  preview: async (d) => preview(await proposalOf(String(d.name ?? ""), String(d.message ?? ""), false) as Proposal, Number(d.index) || 0),
  save: async (d) => {
    const name = String(d.name ?? ""), id = String(d.message ?? "");
    const proposal = await proposalOf(name, id) as Proposal;
    assertIdle(name);
    const saved = await saveProposal(proposal);
    await append(name, [], [], (all) => { const m = find(all, id, () => true); if (m) m.saved = saved; });
    return { saved };
  },
  /** The card of what was prepared, with what they chose in it. */
  card: async (d) => {
    const name = String(d.name ?? ""), id = String(d.message ?? "");
    const prepared = await preparedOf(name, id);
    if (!d.choices || prepared.done) return cardOf(prepared);
    return alone(name, async () => {
      const choices = { ...prepared.choices, ...textsOnly(d.choices) };
      const card = await cardOf({ ...prepared, choices });
      await keepPrepared(name, id, { choices });
      return card;
    });
  },
  act: (d) => {
    const name = String(d.name ?? ""), id = String(d.message ?? "");
    return alone(name, async () => act(await preparedOf(name, id), { step: d.step ? String(d.step) : null, seen: String(d.seen ?? "") }, (done) => keepPrepared(name, id, { done })));
  },
  discard: async (d) => {
    const name = String(d.name ?? ""), id = String(d.message ?? "");
    const waiting = find(messagesOf(await own(name, "help")), id, (m) => m.prepared && !m.prepared.done && !m.discarded);
    if (!waiting) await proposalOf(name, id);
    assertIdle(name);
    await append(name, [], [], (all) => { const m = find(all, id, () => true); if (m) m.discarded = true; });
    return { discarded: true };
  },
};
