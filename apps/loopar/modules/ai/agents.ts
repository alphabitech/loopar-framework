/**
 * Who answers. The installed apps bring agents (core/document/assistant-actions.ts):
 * the assistant's two, for help and to build, and others like an accountant.
 * Whoever manages the site makes others or adjusts one of those (AI Agent);
 * adjusting keeps what the app says of it, so it goes on improving with the app.
 *
 * An agent narrows: what it is told to do, what it knows, what it may prepare
 * and which model answers. It never adds permissions: each tool looks at those
 * of the person who asks, and what is written still needs their button.
 */
import { loopar, PermissionManager } from "loopar";
import { assistantAgents } from "loopar/core/document/assistant-actions";
import { SITE } from "./topics.ts";
import type { Kind } from "./ai-usage-count.ts";

export const AGENT = "AI Agent";
/** The ones used when nobody chooses. */
export const DEFAULTS: Record<Kind, string> = { help: "loopar/assistant", build: "loopar/builder" };

export interface Agent {
  /** `app/name` of an app's, adjusted or not; `site:name` of the site's own. */
  key: string;
  title: string;
  description: string;
  kind: Kind;
  /** What the app says of it, and what the site adds. */
  instructions: string;
  site: string;
  /** Null: everything (topics.ts). */
  skills: string[] | null;
  /** AI Model; null: the site's. */
  model: string | null;
}

export const namesIn = (json: unknown): string[] => {
  try { const v = JSON.parse(String(json || "[]")); return Array.isArray(v) ? v.map(String).filter(Boolean) : []; } catch { return []; }
};
const on = (v: unknown) => loopar.utils.trueValue(v) as boolean;

async function records() {
  if (!loopar.getRef(AGENT) || !await loopar.db.hasTable(AGENT)) return [];
  return await loopar.db.getAll(AGENT, ["name", "kind", "based_on", "description", "instructions", "ai_model", "all_skills", "skills", "roles", "disabled"]) as Record<string, any>[];
}

/** Of the user, with the ones those include. Null: any (the administrator). */
async function myRoles(): Promise<Set<string> | null> {
  const user = loopar.auth.user() as string;
  if (user === "Administrator") return null;
  const rows = await loopar.db.getAll("User Role", ["role"], { user }) as { role: string }[];
  return new Set(PermissionManager.expandRoles(rows.map((r) => r.role), await PermissionManager.roleGraph()) as string[]);
}

/** The apps' own, as they come. */
export const shippedAgents = async (): Promise<Agent[]> => (await assistantAgents()).map((a) => ({
  key: a.key, title: a.title(), description: a.description(), kind: a.kind ?? "help", instructions: String(a.instructions ?? "").trim(), site: "", // The app can't know what this site writes.
  skills: a.skills ? [...a.skills, SITE] : null, model: null,
}));

/** The ones this person can choose, the one used when they don't first. */
export async function agentsFor(kind: Kind): Promise<Agent[]> {
  const rows = await records();
  const roles = rows.some((r) => namesIn(r.roles).length) ? await myRoles() : null;
  const mine = (r: Record<string, any>) => { const wanted = namesIn(r.roles); return !wanted.length || !roles || wanted.some((role) => roles.has(role)); };
  const own = (r: Record<string, any>) => ({ site: String(r.instructions ?? "").trim(), model: r.ai_model || null });

  const agents: Agent[] = [];
  for (const a of await shippedAgents()) {
    if (a.kind !== kind) continue;
    const r = rows.find((x) => x.based_on === a.key);
    if (!r) { agents.push(a); continue; }
    // There is always somebody to answer.
    if (a.key !== DEFAULTS[kind] && (on(r.disabled) || !mine(r))) continue;
    agents.push({ ...a, ...own(r), title: r.name, description: r.description || a.description, skills: on(r.all_skills) ? a.skills : namesIn(r.skills) });
  }
  for (const r of rows) {
    if (r.based_on || (r.kind || "help") !== kind || on(r.disabled) || !mine(r)) continue;
    agents.push({ key: `site:${r.name}`, title: r.name, description: r.description || "", kind, instructions: "", ...own(r), skills: on(r.all_skills) ? null : namesIn(r.skills) });
  }
  return agents.sort((a, b) => Number(b.key === DEFAULTS[kind]) - Number(a.key === DEFAULTS[kind]));
}

/** That one, if this person still has it; else the one for everybody. */
export async function agentOf(kind: Kind, key: unknown): Promise<Agent | null> {
  const agents = await agentsFor(kind);
  return agents.find((a) => a.key === key) ?? agents[0] ?? null;
}

/** For the model: who it is here. */
export const roleOf = (agent: Agent | null | undefined) => (!agent || (!agent.instructions && !agent.site) ? "" : `

Who you are here: "${agent.title}".${agent.description ? ` ${agent.description}` : ""}${agent.instructions ? `\n${agent.instructions}` : ""}${agent.site ? `\nWhat those who manage this site ask of you. It completes the rest and never takes it away: what you can't do, or must check, stays so.\n${agent.site}` : ""}`);
