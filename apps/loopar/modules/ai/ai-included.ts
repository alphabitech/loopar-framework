/**
 * AI included in a workspace's plan. Whoever operates the server (a control
 * plane) answers its reports and help with its own model and key, up to an
 * amount of money: `limits.ai_cents` a month, or `limits.ai_trial_cents` once
 * for a plan that doesn't include it. The grant is `ai: { tenant }` in the
 * workspace's config.json.
 *
 * The key never reaches the workspace, and what it spent is written down in
 * the control plane (AI Allowance), out of its hands. The cost is the tokens
 * the provider counted at the prices of the AI Model: without prices, or
 * without a key, nothing is lent. The workspace knows its share, never the
 * money. A model of its own always comes first, and has no limit here.
 */
import { loopar, tenant, getOrCreateTenantInstance, __ } from "loopar";
import { requestContext } from "loopar/core/server/router/request-context";
import { requestLanguage } from "loopar/core/server/i18n";
import type { Usage } from "./chat-loop.ts";

/** As a model: the one of the plan. */
export const INCLUDED = "@included";
const ALLOWANCE = "AI Allowance";
/** Questions it takes to know what one costs here. */
const ENOUGH = 5;
/** What the answers being written may take over the limit, at least (millionths of a dollar). */
const BEYOND = 50_000;

export interface Price { input: number; output: number; cached: number }
/** What the workspace may know. */
export interface IncludedAI {
  provider: string;
  /** 0 to 100, of what the plan includes. */
  percent: number;
  /** Nothing is left. */
  spent: boolean;
  trial: boolean;
  /** The day it starts again; a trial never does. */
  renews: string | null;
  /** About how many more questions, as this workspace asks. */
  more: number | null;
}

const pad = (n: number) => String(n).padStart(2, "0");
const monthOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
const nextMonth = () => { const now = new Date(); return `${monthOf(new Date(now.getFullYear(), now.getMonth() + 1, 1))}-01`; };
/** A day in words, in the language of who asks. */
const dayOf = (iso: string) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y!, m! - 1, d).toLocaleDateString(requestLanguage() || undefined, { day: "numeric", month: "long" }); };
const cents = (v: unknown) => Math.max(0, Math.floor(Number(v)) || 0);

/** What a workspace has: money (in millionths of a dollar) for a period. */
function allowanceOf(name: string) {
  const config = tenant.readTenant(name);
  const from = config?.ai?.tenant;
  if (!from || from === name || !tenant.isControlPlane(from)) return null;
  const month = cents(config.limits?.ai_cents);
  const amount = month || cents(config.limits?.ai_trial_cents);
  return amount ? { from, limit: amount * 10_000, trial: !month, period: month ? monthOf(new Date()) : "trial" } : null;
}

/** Runs in the control plane that lends it. */
async function inside<T>(from: string, run: () => Promise<T>): Promise<T> {
  if (loopar.tenantId === from) return run();
  await getOrCreateTenantInstance(from);
  return await requestContext.run({ tenant: { name: from } as any }, run);
}

const number = (v: unknown) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
export function priceOf(row: any): Price | null {
  const [input, output] = [number(row?.input_price), number(row?.output_price)];
  return input === null || output === null ? null : { input, output, cached: number(row.cached_price) ?? input };
}
/** Dollars per million tokens are millionths of a dollar per token. */
export const microsOf = ({ input, output, cached = 0 }: Usage, price: Price) =>
  Math.ceil(Math.max(0, input - cached) * price.input + cached * price.cached + output * price.output);

/** The model this control plane lends: the one of its own reports and help. Null when it can't: no key, or no prices. */
export async function lentModel() {
  const ai = await loopar.getDocument("AI") as any;
  const name = ai.help_model || ai.ai_model;
  const [row] = name ? await loopar.db.getAll("AI Model", ["name", "ai_provider", "input_price", "output_price", "cached_price"], { name }) : [];
  const price = priceOf(row);
  if (!price || !(price.input + price.output)) return null;
  const [provider] = await loopar.db.getAll("AI Provider", ["name", "api_key"], { name: row.ai_provider });
  return provider?.api_key ? { name: row.name as string, provider: provider.name as string, price } : null;
}

const recordOf = (name: string, period: string) => `${name} ${period}`;
const read = async (record: string) => (await loopar.db.hasTable(ALLOWANCE) ? await loopar.db.qx()(ALLOWANCE).where({ name: record }).first() : null);

/** Adds to the workspace's record of the period, in the control plane. The database adds: answers end at once. */
async function add(name: string, { period, limit }: { period: string; limit: number }, more: { questions?: number; micros?: number } & Partial<Usage>) {
  const record = recordOf(name, period);
  const table = () => loopar.db.qx()(ALLOWANCE).where({ name: record });
  const plus = (column: string, n = 0) => loopar.db.knex.raw("coalesce(??, 0) + ?", [column, Math.round(n)]);
  const update = () => table().update({
    questions: plus("questions", more.questions), input_tokens: plus("input_tokens", more.input), cached_tokens: plus("cached_tokens", more.cached),
    output_tokens: plus("output_tokens", more.output), spent_micros: plus("spent_micros", more.micros),
  });
  if (!await update()) {
    try {
      await (await loopar.newDocument(ALLOWANCE, { name: record, workspace: name, period, questions: 0, input_tokens: 0, cached_tokens: 0, output_tokens: 0, spent_micros: 0 })).save();
    } catch (e) {
      // Another answer made it first.
      if (!await read(record)) throw e;
    }
    await update();
  }
  // What people read, from what was added.
  const { spent_micros } = await table().first("spent_micros");
  await table().update({ spent: Number(spent_micros) / 1e6, included: limit / 1e6, percent: Math.min(100, Math.round((Number(spent_micros) / limit) * 100)) });
}

/** The share of a workspace, wherever it is asked from. Null: its plan has none, or nobody lends it. */
export async function includedAI(name = loopar.tenantId as string): Promise<IncludedAI | null> {
  const has = allowanceOf(name);
  if (!has) return null;
  try {
    return await inside(has.from, async () => {
      const model = await lentModel();
      if (!model) {
        console.warn(`[ai-included] ${name}: its plan includes AI, but the model for reports and help here has no key or no prices.`);
        return null;
      }
      const row = await read(recordOf(name, has.period));
      const used = Number(row?.spent_micros) || 0;
      const asked = Number(row?.questions) || 0;
      return {
        provider: model.provider,
        // Something used is never 0, nor is something left 100.
        percent: used >= has.limit ? 100 : used ? Math.min(99, Math.max(1, Math.round((used / has.limit) * 100))) : 0,
        spent: used >= has.limit,
        trial: has.trial,
        renews: has.trial ? null : nextMonth(),
        more: asked >= ENOUGH && used ? Math.max(0, Math.floor((has.limit - used) / (used / asked))) : null,
      };
    });
  } catch (e) {
    console.warn(`[ai-included] ${name}:`, e?.message || e);
    return null;
  }
}

/** Refuses a new question when nothing is left. The one being answered always ends. */
export function assertIncluded(ai: Pick<IncludedAI, "spent" | "trial" | "renews">) {
  if (!ai.spent) return;
  loopar.throw({
    code: 429,
    message: ai.trial
      ? __("You have used the AI you could try. A plan that includes it lets you go on; what you saved keeps working.")
      : __("You have used the AI your plan includes this month. It starts again on {0}, or with a bigger plan; what you saved keeps working.", [dayOf(ai.renews!)]),
  });
}

/** One question more of this workspace. */
export async function countIncluded(name = loopar.tenantId as string) {
  const has = allowanceOf(name);
  if (has) await inside(has.from, () => add(name, has, { questions: 1 }));
}

/** How AI.chat reaches the model of the plan, and what it does with what each turn used. */
export async function includedSettings(name = loopar.tenantId as string) {
  const has = allowanceOf(name);
  const lent = has && await inside(has.from, async () => {
    const model = await lentModel();
    // An answer that began goes on past the end, but many at once can't go far.
    const used = Number((await read(recordOf(name, has.period)))?.spent_micros) || 0;
    if (used >= has.limit + Math.max(has.limit / 5, BEYOND)) assertIncluded({ spent: true, trial: has.trial, renews: has.trial ? null : nextMonth() });
    return model && { ...await (await loopar.getDocument("AI") as any).getSettings(model.name), price: model.price };
  });
  if (!has || !lent) return loopar.throw({ code: 409, message: __("The AI of your plan isn't available right now.") });
  const { price, ...settings } = lent;
  return { ...settings, included: true, spend: (used: Usage) => inside(has.from, () => add(name, has, { ...used, micros: microsOf(used, price) })) };
}
