import path from 'path';
import { pathToFileURL } from 'node:url';
import { loopar } from '../loopar.ts';
import { shouldServeProduction } from '../server/runtime-mode.ts';
import { findSource } from '../source-files.ts';
import { fileManage } from '../file-manage.ts';
import { linkTarget, readScope } from './report-data.ts';
import { SCOPE } from '../auth/PermissionManager.ts';
import { CREATED_BY_COLUMN } from '../global/audit.ts';

/*
 * What the AI assistant can prepare in an app, for a person to look at and do
 * with a button: a quote to send. An installed app opts in by shipping
 * `apps/<app>/assistant.ts` (the framework's own are in apps/loopar):
 *
 *   export const actions: AssistantAction[] = [{ name: "quote", … }];
 *
 * The model only says what the person asked for, in the person's words (`check`):
 * it is never told a record. The app finds the records those words name, as
 * that person may see them, and shows them in a card (`view`) where the person
 * chooses and corrects. Nothing is written until they press a button: `save`
 * makes the record, and `steps` is what can be done with it after (to send it).
 *
 * The same file says what the app knows and who answers for it:
 *
 *   export const topics: AssistantTopic[] = [{ name: "collections", … }];
 *   export const agents: AssistantAgent[] = [{ name: "accountant", … }];
 *
 * A topic is told to the model only when it is needed (apps/loopar/modules/ai/topics.ts):
 * until then it has one line of it, so another app costs nothing to who
 * doesn't ask about it. An agent is who answers, with some topics at hand; the
 * site's administrator adjusts it, or makes others (entity AI Agent).
 */

/** A value of the card. `shown` can't be changed. `key`: what `choices` calls it. */
export interface CardField {
  key: string;
  label: string;
  kind: 'choice' | 'number' | 'text' | 'long' | 'shown';
  value: string;
  options?: { value: string; label: string }[];
  /** Said under it, in need of attention. */
  note?: string;
}
export interface ActionCard {
  title: string;
  fields: CardField[];
  rows: { fields: CardField[]; amount?: string }[];
  totals: { label: string; value: string; strong?: boolean }[];
  /** What keeps it from being done, in the person's words. */
  missing: string[];
  /** What to look at before doing it, that doesn't stop it. */
  notes?: string[];
  buttons: ActionButton[];
}
/** `step`: null only saves; else one of `steps`, saving first what isn't. */
export interface ActionButton { step: string | null; label: string; confirm?: string; primary?: boolean; disabled?: string }
/** What the person chose in the card, by the key of each field. */
export type Choices = Record<string, string>;
export interface Done { document: string; name: string; title: string; /** Where it is seen, when it isn't a record's form. */ link?: string; /** The steps done with it. */ steps: string[] }

/** What the model writes for the record the user has open. */
export const OPEN = '@open';
export interface OpenRecord { document: string; name: string }

/** The record of `entity` meant by OPEN: the one open, or the one it is of (the customer of an invoice). */
export async function openOf(entity: string, open: OpenRecord | null): Promise<string | null> {
  if (!open) return null;
  if (open.document === entity) return open.name;
  const link = [...fieldsOf(open.document)].find((n) => n.element === 'connection' && (linkTarget(n) as any)?.__NAME__ === entity)?.data.name;
  return link ? ((await loopar.db.getValue(open.document, link, open.name, { ifNotFound: null } as any)) as string) || null : null;
}
function* fieldsOf(entity: string): Generator<any> {
  const stack = [...(fileManage.getStructure(loopar.getRef(entity)) || [])];
  for (let n; (n = stack.shift());) { if (n?.data?.name) yield n; stack.unshift(...(n?.elements || [])); }
}

/** That record, if it is there and this person may see it. */
export async function openRecord(document: unknown, name: unknown): Promise<OpenRecord | null> {
  const ref = loopar.getRef(String(document ?? '')) as any;
  if (!name || !ref || ref.__TYPE__ !== 'Entity' || Number(ref.is_single)) return null;
  const scope = readScope(ref.__NAME__);
  if (!scope) return null;
  const [row] = await loopar.db.getAll(ref.__NAME__, ['name'], { name: String(name), ...(scope === SCOPE.OWN ? { [CREATED_BY_COLUMN]: loopar.auth.user() } : {}) }) as any[];
  return row ? { document: ref.__NAME__, name: row.name } : null;
}

/** A file given in the conversation (apps/loopar/modules/ai/attachments.ts), the latest first. */
export interface GivenFile { id: string; name: string; kind: 'image' | 'pdf' | 'sheet'; rows?: number; columns?: string[]; [key: string]: unknown }

export interface AssistantAction<Data = any> {
  /** snake_case: the model calls it as propose_<name>. */
  name: string;
  /** What it does, for who chooses what an agent may do. */
  title?: () => string;
  /** Whether this person can use it here. */
  available: () => boolean;
  /** What it offers in an empty conversation, as the person would ask for it. */
  example?: () => string;
  /** While it is checked. */
  working: () => string;
  /** For the model: what it is for, and its arguments (JSON Schema). */
  description: string;
  guide: string;
  properties: Record<string, unknown>;
  required: string[];
  /**
   * Shapes what the model said. `problems` go back to it: only about what it
   * said, never about a record. `before`: the last one prepared here; `over`:
   * what that one saved, when this changes it instead of making another.
   * `open`: the record on the screen, that the model calls OPEN and isn't told
   * which it is: what is taken from it goes in `choices`, never in `data`.
   */
  check: (args: any, before: { data: Data; done?: Done } | null, files: GivenFile[], open: OpenRecord | null) => Promise<{ data: Data; problems: string[]; over?: Done; choices?: Choices }>;
  /** What was chosen in the card before that still holds in the new one. */
  carry?: (before: { data: Data; choices: Choices }, data: Data) => Choices;
  view: (data: Data, choices: Choices, over?: Done) => Promise<ActionCard>;
  save: (data: Data, choices: Choices, over?: Done) => Promise<Omit<Done, 'steps'>>;
  steps?: Record<string, { run: (done: Done, data: Data, choices: Choices) => Promise<void>; /** What is said once done. */ said: () => string }>;
  /** The card of what was saved: the steps left, as it is now. */
  after?: (done: Done) => Promise<ActionButton[]>;
}

/** Something the app knows, and the actions that go with it. */
export interface AssistantTopic {
  /** snake_case: the model asks for it by this name. */
  name: string;
  title: () => string;
  /** For the model, one line: what it is about and when it needs it, in the words people use. It is always told. */
  when: string;
  /** For the model, what to know to answer well: how the app does it, what counts and what doesn't. Told when it is needed. */
  guide?: string | (() => string);
  /** Names of `actions` of this file: their tools come with it. */
  actions?: string[];
  /** Topics that always come with it, of any app: `reports` when what is asked about it are figures. */
  needs?: string[];
  /** On the screens of these it comes from the start. */
  entities?: string[];
  /** And with a file of this kind. */
  files?: GivenFile['kind'][];
  /** `build`: for who changes the site. */
  kind?: 'help' | 'build';
  available?: () => boolean;
}
/** Who answers. What it says never lets it do more than the person who asks. */
export interface AssistantAgent {
  name: string;
  title: () => string;
  /** What it is good for, for the person who chooses it. */
  description: () => string;
  kind?: 'help' | 'build';
  /** For the model: how it works, what it looks at first. */
  instructions?: string;
  /** What it may use: a topic, `topic/action`, or `topic/*` for all its actions. Without it, everything. */
  skills?: string[];
  available?: () => boolean;
}

// apps/<app>/assistant.ts or .js
const APP_FILE = 'assistant';
interface Shipped { actions: AssistantAction[]; topics: AssistantTopic[]; agents: AssistantAgent[] }
const NONE: Shipped = { actions: [], topics: [], agents: [] };
const NAME = /^[a-z][a-z_]{1,40}$/;
const loaded = new Map<string, Promise<Shipped>>();

function load(app: string) {
  // Production keeps the module; development re-imports so edits show up.
  const dev = !shouldServeProduction();
  if (loaded.has(app) && !dev) return loaded.get(app)!;
  const file = findSource(path.join(loopar.pathRoot, 'apps', app, APP_FILE));
  const promise = !file ? Promise.resolve(NONE) : import(`${pathToFileURL(file).href}${dev ? `?t=${Date.now()}` : ''}`)
    .then((mod) => ({
      actions: ((mod.actions ?? []) as AssistantAction[]).filter((a) => NAME.test(a?.name) && typeof a.view === 'function' && typeof a.save === 'function'),
      topics: ((mod.topics ?? []) as AssistantTopic[]).filter((t) => NAME.test(t?.name) && typeof t.title === 'function' && !!t.when),
      agents: ((mod.agents ?? []) as AssistantAgent[]).filter((a) => NAME.test(a?.name) && typeof a.title === 'function'),
    }))
    .catch((e) => {
      console.warn(`[assistant] ${app}/${APP_FILE}: ${e?.message || e}`);
      return NONE;
    });
  loaded.set(app, promise);
  return promise;
}

const apps = () => Object.keys(loopar.installedApps || {}).sort();

/** What this person can have prepared: of every installed app. */
export async function assistantActions(): Promise<AssistantAction[]> {
  const out = new Map<string, AssistantAction>();
  for (const app of apps()) {
    for (const action of (await load(app)).actions) if (!out.has(action.name) && action.available()) out.set(action.name, action);
  }
  return [...out.values()];
}

/** What the installed apps know, and whose it is. The first app with a name keeps it. */
export async function assistantTopics(): Promise<(AssistantTopic & { app: string })[]> {
  const out = new Map<string, AssistantTopic & { app: string }>();
  for (const app of apps()) for (const topic of (await load(app)).topics) if (!out.has(topic.name) && (topic.available?.() ?? true)) out.set(topic.name, { ...topic, app });
  return [...out.values()];
}

/** The agents of the installed apps. `key`: how the site knows it. */
export async function assistantAgents(): Promise<(AssistantAgent & { app: string; key: string })[]> {
  const out: (AssistantAgent & { app: string; key: string })[] = [];
  for (const app of apps()) for (const agent of (await load(app)).agents) if (agent.available?.() ?? true) out.push({ ...agent, app, key: `${app}/${agent.name}` });
  return out;
}

/* ------------------------------------------------------ finding by words */

/** Without accents, capitals or marks. */
const bare = (v: unknown) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}@.]+/gu, ' ').trim();
/** A word matches the start of another, and its plural. */
const stem = (w: string) => (w.length > 4 ? w.replace(/(es|s)$/, '') : w.length > 3 ? w.replace(/s$/, '') : w);

export interface Found { row: Record<string, any>; /** All the words of one of the phrases are in it. */ whole: boolean; /** It is that phrase, no more. */ exact: boolean; /** Some word is: false for the ones `fill` adds. */ near: boolean }

/**
 * Records of `entity` that the phrases may name, the likeliest first, among
 * those this person may list. `fields`: what is looked at, its name first.
 * `fill`: the others go after them, up to so many: a list to choose from is never empty.
 */
export async function findByText(entity: string, phrases: string[], { fields, more = [], where = {}, limit = 8, fill = 0 }: { fields: string[]; more?: string[]; where?: Record<string, any>; limit?: number; fill?: number }): Promise<Found[]> {
  const scope = loopar.getRef(entity) ? readScope(entity) : null;
  const asked = phrases.map(bare).filter(Boolean).map((phrase) => ({ phrase, words: phrase.split(' ').map(stem) }));
  if (!scope || (!asked.length && !fill)) return [];
  const rows = await loopar.db.getAll(entity, ['name', ...fields, ...more], { ...where, ...(scope === SCOPE.OWN ? { [CREATED_BY_COLUMN]: loopar.auth.user() } : {}) }) as Record<string, any>[];
  const found: (Found & { score: number })[] = [];
  for (const row of rows) {
    const texts = ['name', ...fields].map((f) => bare(row[f])).filter(Boolean);
    const words = texts.flatMap((t) => t.split(' '));
    let score = 0, whole = false, exact = false;
    for (const { phrase, words: wanted } of asked) {
      const hits = wanted.filter((w) => words.some((x) => x.startsWith(w))).length;
      score = Math.max(score, hits / wanted.length);
      whole ||= hits === wanted.length;
      exact ||= texts.includes(phrase);
    }
    if (score || fill) found.push({ row, whole, exact, near: score > 0, score: score + (exact ? 1 : 0) });
  }
  const sorted = found.sort((a, b) => b.score - a.score || String(a.row[fields[0]!]).localeCompare(String(b.row[fields[0]!])));
  return [...sorted.filter((f) => f.near).slice(0, limit), ...sorted.filter((f) => !f.near).slice(0, fill)].map(({ score: _score, ...f }) => f);
}

/** The one they mean, when there is no doubt. */
export function onlyOne(found: Found[]) {
  const exact = found.filter((f) => f.exact);
  const whole = found.filter((f) => f.whole);
  return exact.length === 1 ? exact[0]!.row : whole.length === 1 ? whole[0]!.row : null;
}
