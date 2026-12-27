/**
 * What each person uses of the AI, by day (AI Usage), and how many questions
 * they have left. Deleting a conversation doesn't give its questions back.
 */
import { loopar, __ } from "loopar";
import type { Usage } from "./chat-loop.ts";

export type Kind = "build" | "help";
const USAGE = "AI Usage";
const DEFAULT_LIMIT = 30;

const pad = (n: number) => String(n).padStart(2, "0");
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const nameOf = (user: string, kind: Kind) => `${today()} ${kind} ${user}`;
const ready = async () => !!loopar.getRef(USAGE) && await loopar.db.hasTable(USAGE);

/** Adds to today's record of the user. Several answers may end at once: the database adds. */
export async function count(kind: Kind, more: { questions?: number } & Partial<Usage>, user = loopar.auth.user() as string) {
  if (!await ready()) return;
  const name = nameOf(user, kind);
  const add = () => loopar.db.qx()(USAGE).where({ name }).update({
    questions: loopar.db.knex.raw("coalesce(questions, 0) + ?", [more.questions ?? 0]),
    input_tokens: loopar.db.knex.raw("coalesce(input_tokens, 0) + ?", [more.input ?? 0]),
    output_tokens: loopar.db.knex.raw("coalesce(output_tokens, 0) + ?", [more.output ?? 0]),
  });
  if (await add()) return;
  try {
    await (await loopar.newDocument(USAGE, { name, owner_user: user, day: today(), kind, questions: more.questions ?? 0, input_tokens: more.input ?? 0, output_tokens: more.output ?? 0 })).save();
  } catch (e) {
    // Another request made it first.
    if (!await add()) throw e;
  }
}

/** Questions of help a person has today: `{ limit, left }`; no limit, null. */
export async function helpLeft(user = loopar.auth.user() as string): Promise<{ limit: number; left: number } | null> {
  const set = (await loopar.getDocument("AI") as any).daily_questions;
  const limit = set === null || set === undefined || set === "" ? DEFAULT_LIMIT : Math.max(0, Math.floor(Number(set)) || 0);
  if (!limit || !await ready()) return null;
  const row = await loopar.db.qx()(USAGE).where({ name: nameOf(user, "help") }).first("questions");
  return { limit, left: Math.max(0, limit - (Number(row?.questions) || 0)) };
}

export async function assertHelpLeft() {
  const has = await helpLeft();
  if (has && !has.left) loopar.throw({ code: 429, message: __("You have used your {0} questions of today. Tomorrow you can ask again; what you saved keeps working.", [has.limit]) });
}
