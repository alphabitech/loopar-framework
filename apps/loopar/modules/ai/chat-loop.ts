/**
 * One answer of a model that may use tools: it looks with them, and ends with
 * words or with a proposal that passed its check. What builds in the site
 * (assistant.ts) and what helps people with their data (report-helper.ts)
 * only differ in what they are told, what they can look at and what they propose.
 */
import { loopar, __ } from "loopar";
import { currentJob, jobStep } from "loopar/core/jobs/jobs";
import { tell } from "./attachments.ts";
import type { Attached } from "./attachments.ts";

/** Answers of the model in one request: exploring, proposing, correcting. */
const MAX_TURNS = 32;
/** From here on it no longer reads: it answers with what it has. */
const LAST_READING_TURN = MAX_TURNS - 6;
/** All it reads in one request, about 100,000 tokens: what the models it may use can hold. */
const MAX_READ = 400_000;
const MAX_CHARS = 12000;

export const plain = (e: any) => String(e?.message || e).replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]*>/g, "");
export const cut = (value: unknown, max = MAX_CHARS) => { const s = String(value ?? ""); return s.length > max ? `${s.slice(0, max)}…` : s; };

/** What a tool found, as the model reads it: a cut one says so. */
const asResult = (result: unknown, max = 40000) => {
  const all = JSON.stringify(result);
  return all.length > max ? `${all.slice(0, max)}… [cut: ${all.length - max} characters more that you have not seen]` : all;
};

/** `content` in parts when it has pictures. */
export interface Turn { role: string; content: string | Record<string, unknown>[] }

export type Tool = { step: (a: any) => string; run: (a: any) => unknown };

/** A tool as the model is told about it (OpenAI's format). */
export const S = (description: string, more: Record<string, unknown> = {}) => ({ type: "string", description, ...more });
export const N = (description: string) => ({ type: "integer", description });
export const B = (description: string) => ({ type: "boolean", description });
export const tool = (name: string, description: string, properties: Record<string, unknown> = {}, required: string[] = []) =>
  ({ type: "function", function: { name, description, parameters: { type: "object", properties, required } } });

/**
 * The conversation as the model reads it. What it proposed before goes as a
 * note of ours with the user's next message: written as its own words, it
 * learns to write a proposal instead of calling the tool.
 */
export async function asHistory<M extends { role: string; content: string; attached?: Attached[] }>(messages: M[], noteOf: (m: M) => string | null): Promise<Turn[]> {
  const out: Turn[] = [];
  const latest = messages.findLast((m) => m.attached?.length);
  let note: string | null = null;
  const noted = () => (note ? `[Note of the application, the user didn't write it: ${note}]` : "");
  for (const m of messages) {
    if (m.role === "user") {
      const { text, images } = m.attached?.length ? await tell(m.attached, m === latest) : { text: "", images: [] };
      const words = [noted(), cut(m.content), text].filter(Boolean).join("\n\n");
      out.push({ role: "user", content: images.length ? [{ type: "text", text: words }, ...images.map((url) => ({ type: "image_url", image_url: { url } }))] : words });
      note = null;
      continue;
    }
    if (note) { out.push({ role: "user", content: noted() }); note = null; }
    out.push({ role: "assistant", content: cut(m.content).replace(AS_TEXT, "").trim() || "Here it is." });
    note = noteOf(m);
  }
  if (note) out.push({ role: "user", content: noted() });
  return out;
}

/** A proposal written in the answer: it shows nothing and builds nothing. */
const AS_TEXT = /\s*\[(?:What|The plan) I proposed[\s\S]*$/;
const WRITTEN = /\[(?:What|The plan) I proposed|"(?:reports|entities|pages|code|lines)"\s*:\s*\[\s*\{/;

/** `cached`: what of the input the provider had already read, when it says so. */
export interface Usage { input: number; output: number; cached?: number }

/** A tool it may end with, and what it says while it is checked. */
export interface Proposing<P> { name: string; step: () => string; check: (args: any) => Promise<{ proposed: P; problems: string[] }> }

/** What the model gets when it asks for a topic (topics.ts): from there on it has its tools too. */
export interface Added<P> { result: Record<string, unknown>; titles: string[]; tools: Record<string, Tool>; definitions: unknown[]; proposals: Proposing<P>[] }
export const READ_TOPIC = "read_topic";

export type StepKind = "said" | "aside";

export interface Chat<P> {
  system: string;
  history: Turn[];
  /** Said with the last message, and only now: what is on the screen. */
  now?: string;
  tools: Record<string, Tool>;
  definitions: unknown[];
  proposals: Proposing<P>[];
  /** What it can ask for on the way. `ownerOf`: the topic a tool it doesn't have yet is of. */
  topics?: { read: (names: string[]) => Added<P>; ownerOf: (tool: string) => string | null } | null;
  /** Another AI Model than the site's. */
  model?: string | null;
  signal?: AbortSignal;
  /** `said`: words of the model on the way. `aside`: it looks at nothing, and once answered it isn't told. */
  onStep?: (text: string, kind?: StepKind) => void;
  /** What each tool gave back. */
  onResult?: (name: string, args: any, result: any) => void;
  onUsage?: (usage: Usage) => void;
  /** Inside a job that is about something else: it isn't told each step. */
  quiet?: boolean;
}

export async function converse<P>({ system, history, now = "", tools: looking, definitions: given, proposals: ending, topics = null, model = null, signal, onStep = () => {}, onResult = () => {}, onUsage = () => {}, quiet = false }: Chat<P>): Promise<{ message: string; proposed: P | null }> {
  const ai = await loopar.getDocument("AI");
  // What a topic brings goes after the rest: the provider has already read what comes before.
  const tools = { ...looking }, definitions = [...given], proposals = [...ending];
  const add = (names: string[]) => {
    const more = topics!.read(names);
    if (more.titles.length) step(__("Looking up: {0}", [more.titles.join(", ")]));
    Object.assign(tools, more.tools);
    definitions.push(...more.definitions);
    proposals.push(...more.proposals);
    return more.result;
  };
  const chat: any[] = [{ role: "system", content: system }, ...history];
  // At the end, not in the system's: what the provider already read of the conversation still counts as read.
  const last = chat.at(-1);
  if (now && last.role === "user") chat[chat.length - 1] = { ...last, content: typeof last.content === "string" ? `${last.content}\n\n${now}` : [...last.content, { type: "text", text: now }] };

  const job = quiet ? null : currentJob();
  const step = (text: string, kind?: StepKind) => { if (!quiet) jobStep(text); onStep(text, kind); };
  // What it writes is shown as it comes, a few times a second.
  let shown = 0;
  const onText = (text: string) => { if (Date.now() - shown > 250) { shown = Date.now(); job?.live(text); } };

  let readSoFar = 0;
  let corrected = 0;
  // While it thinks over what it read, what it looked up last stays in sight.
  step(__("Reading your request"), "aside");
  for (let turn = 0; turn < MAX_TURNS; turn++) {
    const answer = await ai.chat({ messages: chat, tools: definitions as any[], model, signal, onText, onUsage });
    const calls = (answer.tool_calls ?? []).filter((c) => c.type === "function");
    if (!calls.length && WRITTEN.test(String(answer.content ?? "")) && corrected++ < 2) {
      chat.push(answer, { role: "user", content: `[Note of the application: that was only text, the user can't use it. Call ${proposals.length ? `${proposals.map((p) => p.name).join(" or ")} with it` : `${READ_TOPIC} of what it is about, and then its tool`}.]` });
      continue;
    }
    if (!calls.length) return { message: String(answer.content ?? "").replace(AS_TEXT, "").trim() || "I have no answer for that. Could you say it another way?", proposed: null };

    // As it came: some models want their own reasoning back with the results.
    chat.push(answer);
    const words = String(answer.content ?? "").trim();
    if (words && !calls.some((c) => proposals.some((p) => p.name === c.function?.name))) { job?.log(cut(words, 600), "said"); onStep(cut(words, 600), "said"); }
    let done: { proposed: P } | null = null;
    for (const call of calls) {
      signal?.throwIfAborted();
      const name = call.function?.name;
      let result: unknown;
      try {
        const args = JSON.parse(call.function?.arguments || "{}");
        const proposal = proposals.find((p) => p.name === name);
        if (proposal) {
          step(proposal.step(), "aside");
          const { proposed, problems } = await proposal.check(args);
          if (problems.length) result = { problems };
          else { done = { proposed }; result = { ok: true }; }
        } else if (topics && name === READ_TOPIC) {
          result = add((Array.isArray(args.names) ? args.names : [args.names ?? args.name]).map(String));
        } else if (Object.hasOwn(tools, name) && (readSoFar > MAX_READ || turn > LAST_READING_TURN)) {
          result = { error: "No more can be read in this request. Answer or propose with what you have, and tell the user what is left to look at." };
        } else if (Object.hasOwn(tools, name)) {
          step(tools[name].step(args));
          result = await tools[name].run(args);
          onResult(name, args, result);
        } else {
          // It knows it from another time in the conversation: what it needs to use it, and once more.
          const owner = topics?.ownerOf(String(name)) ?? null;
          result = { error: owner ? `"${name}" is of the topic "${owner}", that you hadn't read. Here it is: call it now.` : `There is no tool "${name}".`, ...(owner ? add([owner]) : {}) };
        }
      } catch (e) {
        result = { error: plain(e) };
      }
      const content = asResult(result);
      readSoFar += content.length;
      chat.push({ role: "tool", tool_call_id: call.id, content });
    }
    if (done) return { message: String(answer.content ?? "").trim(), proposed: done.proposed };
  }
  throw new Error("The AI didn't get to an answer. Try a smaller request, or say more about what you need.");
}
