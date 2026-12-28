/**
 * What the assistant knows, in topics: each app brings its own
 * (core/document/assistant-actions.ts), the assistant has a few, and whoever
 * manages the site writes others (AI Topic). The model is told one line of
 * each, and asks for the ones it needs (read_topic), which come with their
 * tools; what is on the screen, or was used before in the conversation, it has
 * from the start. So what isn't asked about is neither paid for nor in the way.
 *
 * What an agent may use (agents.ts) is a list of them: a topic it doesn't have
 * isn't mentioned to the model, nor its tools given.
 */
import { loopar } from "loopar";
import { assistantTopics } from "loopar/core/document/assistant-actions";
import type { AssistantAction } from "loopar/core/document/assistant-actions";
import { READ_TOPIC, cut, tool } from "./chat-loop.ts";
import type { Added, Proposing, Tool } from "./chat-loop.ts";
import { HOW_PREPARED, PREFIX, preparing } from "./prepared-actions.ts";
import type { Kind } from "./ai-usage-count.ts";

const TOPIC = "AI Topic";

/** Something that can be done, and may be taken from an agent. */
export interface Part<P = any> { name: string; title: string; guide?: string; definitions?: unknown[]; proposals?: Proposing<P>[] }
export interface Topic<P = any> {
  name: string;
  title: string;
  when: string;
  /** Empty: there is nothing to tell, it is only something that can be done. */
  guide: () => string;
  parts: Part<P>[];
  /** Without its parts it says nothing of use. */
  bound?: boolean;
  tools?: Record<string, Tool>;
  definitions?: unknown[];
  /** They come with it: the model may not see that it needs them too. */
  needs?: string[];
  entities: string[];
  files: string[];
  /** Whose it is, for who chooses. */
  from: string | null;
  /** Written in this site. */
  site?: boolean;
  /** Of those: only the agents that name it have it. */
  named?: boolean;
}

const bare = (v: unknown) => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[\s_-]+/g, " ").trim();
const sentence = (v: unknown, max: number) => cut(String(v ?? "").replace(/\s+/g, " ").trim(), max);

/** Written by the site's administrator. The table comes with the update of the loopar app. */
async function written(kind: Kind) {
  if (!loopar.getRef(TOPIC) || !await loopar.db.hasTable(TOPIC)) return [];
  const rows = await loopar.db.getAll(TOPIC, ["name", "description", "content", "used_in", "adds_to", "only_named", "disabled"]) as Record<string, any>[];
  return rows.filter((r) => !loopar.utils.trueValue(r.disabled) && r.content && [kind, "both"].includes(r.used_in || "both"))
    .map((r) => ({ ...r, name: String(r.name), named: !!loopar.utils.trueValue(r.only_named) })) as { name: string; description?: string; content: string; adds_to?: string; named: boolean }[];
}

/** An action nobody put in a topic is one by itself. */
const alone = (a: AssistantAction, part: Part): Topic => ({ name: a.name, title: part.title, when: sentence(a.description, 300), guide: () => "", parts: [part], bound: true, entities: [], files: [], from: null });

export interface Asking { kind: Kind; /** The assistant's own. */ own: Topic[]; actions?: AssistantAction[]; messages?: any[]; record?: any }

/** Every topic there is for this person: the assistant's, the apps' and the site's. */
export async function allTopics({ kind, own, actions = [], messages = [], record = null }: Asking): Promise<Topic[]> {
  const { definitions, proposals } = preparing(actions, messages, record);
  const parts = new Map(actions.map((a, i) => [a.name, { name: a.name, title: a.title?.() ?? a.example?.() ?? a.name.replaceAll("_", " "), guide: a.guide.trim(), definitions: [definitions[i]], proposals: [proposals[i]!] } as Part]));
  const topics = [...own];
  const placed = new Set<string>();
  for (const t of await assistantTopics()) {
    if ((t.kind ?? "help") !== kind || topics.some((o) => o.name === t.name)) continue;
    const mine = (t.actions ?? []).filter((n) => parts.has(n) && !placed.has(n));
    mine.forEach((n) => placed.add(n));
    // What it does can't be done by this person: what is left is what it knows, if anything.
    if (!mine.length && !t.guide) continue;
    topics.push({ name: t.name, title: t.title(), when: sentence(t.when, 300), guide: () => String(typeof t.guide === "function" ? t.guide() : t.guide ?? "").trim(), parts: mine.map((n) => parts.get(n)!), bound: !t.guide, needs: t.needs ?? [], entities: t.entities ?? [], files: t.files ?? [], from: t.app });
  }
  for (const a of actions) if (!placed.has(a.name)) topics.push(alone(a, parts.get(a.name)!));

  const site = await written(kind);
  for (const w of site.filter((x) => !topics.some((t) => t.name === x.adds_to))) topics.push({ name: w.name, title: w.name, when: sentence(w.description, 300), guide: () => w.content.trim(), parts: [], entities: [], files: [], from: null, site: true, named: w.named });
  // What completes another is told with it.
  return topics.map((t) => {
    const more = site.filter((w) => w.adds_to === t.name);
    return more.length ? { ...t, bound: false, guide: () => [t.guide(), ...more.map((w) => `How this site does it (${w.name}):\n${w.content.trim()}`)].filter(Boolean).join("\n") } : t;
  });
}

/** Whatever this site writes, now or later. */
export const SITE = "site:*";

/** The ones an agent may use, with what it may do of each. `skills` null: all but those kept for who names them. */
export function allowedTopics(topics: Topic[], skills: string[] | null | undefined): Topic[] {
  if (!skills) return topics.filter((t) => !t.named);
  const has = new Set(skills);
  return topics.filter((t) => has.has(t.name) || (t.site && !t.named && has.has(SITE)))
    .map((t) => (has.has(`${t.name}/*`) ? t : { ...t, parts: t.parts.filter((p) => has.has(`${t.name}/${p.name}`)) }))
    .filter((t) => !t.bound || t.parts.length);
}

/** The ones it has from the start: those of before, in their order, and those of what the person has in front. */
export function atHand(topics: Topic[], { used = [], screen = null, files = [] }: { used?: string[]; screen?: string | null; files?: string[] }): string[] {
  const now = topics.filter((t) => (screen && t.entities.includes(screen)) || t.files.some((f) => files.includes(f))).map((t) => t.name);
  return [...new Set([...used, ...now])].filter((n) => topics.some((t) => t.name === n));
}

/** What a conversation has used: what its answers say, and whose is what they proposed. */
export function usedIn(topics: Topic[], messages: { topics?: string[]; prepared?: { action: string }; proposal?: unknown }[]): string[] {
  const owner = (part: string) => topics.find((t) => t.parts.some((p) => p.name === part))?.name;
  return [...new Set(messages.flatMap((m) => [...(m.topics ?? []), ...(m.prepared ? [owner(m.prepared.action)] : []), ...(m.proposal ? [owner("reports")] : [])]).filter(Boolean) as string[])];
}

/** What the model is told of them, and what it gets when it asks. */
export function topicKit<P>(topics: Topic<P>[], first: string[]) {
  const got: string[] = [];
  // Said once, with the first that prepares something.
  let explained = false;
  const tell = (t: Topic<P>) => {
    const prepares = t.parts.some((p) => p.guide !== undefined);
    const text = [t.guide(), ...t.parts.map((p) => p.guide ?? ""), ...(prepares && !explained ? [HOW_PREPARED] : [])].filter(Boolean).join("\n");
    explained ||= prepares;
    return text;
  };
  const take = (names: string[]) => {
    const found = names.map((n) => topics.find((t) => bare(t.name) === bare(n)) ?? topics.find((t) => bare(t.title) === bare(n)));
    const together = found.flatMap((t) => (t ? [t, ...(t.needs ?? []).map((n) => topics.find((x) => x.name === n))] : []));
    const fresh = [...new Set(together.filter((t): t is Topic<P> => !!t && !got.includes(t.name)))];
    got.push(...fresh.map((t) => t.name));
    return {
      found, fresh, texts: fresh.map(tell),
      tools: Object.assign({}, ...fresh.map((t) => t.tools ?? {})) as Record<string, Tool>,
      definitions: fresh.flatMap((t) => [...(t.definitions ?? []), ...t.parts.flatMap((p) => p.definitions ?? [])]),
      proposals: fresh.flatMap((t) => t.parts.flatMap((p) => p.proposals ?? [])),
    };
  };
  // Only something to do, that the rest already says.
  const told = topics.filter((t) => t.when);
  const start = take(first);
  const waiting = told.some((t) => !got.includes(t.name));
  const has = start.fresh.map((t, i) => (start.texts[i] ? `\n\n## ${t.name}\n${start.texts[i]}` : "")).join("");

  return {
    /** For the instructions. The list is always whole, and what is told goes after: so the beginning is the same all along the conversation. */
    text: `${told.length ? `\n\nTopics. What you know and can do here, apart from the above:\n${told.map((t) => `- ${t.name}: ${t.when}`).join("\n")}
Before answering about one or doing what it says, call ${READ_TOPIC} with it: it gives what to know and its tools. Call it in the same turn as the first things you look at, with all the ones you need and no others. If none is about what they ask, answer without it. They are yours: don't name them to the user.` : ""}${has ? `\n\nYou have already read these:${has}` : ""}`,
    tools: start.tools, definitions: [...(told.length ? [tool(READ_TOPIC, "What to know of a topic of the list, and its tools, for the rest of the conversation.", { names: { type: "array", items: { type: "string" }, description: "One or several, by their name in the list" } }, ["names"])] : []), ...start.definitions], proposals: start.proposals,
    topics: !told.length ? null : {
      read: (names: string[]): Added<P> => {
        const { found, fresh, texts, tools, definitions, proposals } = take(names);
        const unknown = names.filter((_, i) => !found[i]);
        const already = found.filter((t) => t && !fresh.includes(t)).map((t) => t!.name);
        const more = [...Object.keys(tools), ...proposals.map((p) => p.name)];
        return {
          titles: fresh.map((t) => t.title), tools, definitions, proposals,
          result: {
            ...(fresh.length ? { topics: fresh.map((t, i) => ({ topic: t.name, ...(texts[i] ? { what_to_know: texts[i] } : {}) })) } : {}),
            ...(more.length ? { you_now_have_the_tools: more } : {}),
            ...(already.length ? { already_read: already } : {}),
            ...(unknown.length ? { error: `There is no topic ${unknown.map((u) => `"${cut(u, 60)}"`).join(", ")}: they are those of the list.` } : {}),
          },
        };
      },
      ownerOf: (name: string) => told.find((t) => !got.includes(t.name) && (Object.hasOwn(t.tools ?? {}, name) || t.parts.some((p) => p.proposals?.some((x) => x.name === name || x.name === `${PREFIX}${name}`))))?.name ?? null,
    },
    /** The ones read by the end. */
    used: () => [...got],
    waiting,
  };
}
