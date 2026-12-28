/**
 * Building from outside the desk: the Loopar Builder makes a new app, or
 * what one that exists lacks (entities, modules, pages), with its own model, and everything that model needs to know of this
 * version of Loopar comes from here: what it is told, the tools it looks
 * with, the check of its plan and the building. The same as the desk's
 * assistant (assistant.ts), whose pieces these are.
 */
import { loopar } from "loopar";
import type { Built, Checked, Kit, PlanView } from "loopar/bin/agent/contract";
import { SYSTEM, TOOL_DEFINITIONS, assertPlan, buildTopics, toolsFor } from "./assistant.ts";
import { READ_TOPIC } from "./chat-loop.ts";
import { buildPlan, undoPlan } from "./plan-build.ts";
import { key } from "./entity-spec.ts";
import { checkPlan, modules } from "./plan-spec.ts";
import type { Plan } from "./plan-spec.ts";
import { topicKit } from "./topics.ts";

const NEW_APP = `

The user is in the terminal, making a NEW app, and sees your plan there. So:
- The plan has exactly one new app, with what it needs to be useful from the first day: its entities, and pages only if they ask for a website.
- Reuse what the site has: link to the entities of other apps instead of repeating them.
- They read plain text: no Markdown.
- What waits for later (code of its new entities) goes in \`next\`.`;

/** For an app that is there: only what isn't made by writing files. */
const INTO = (app: string, own: string[]) => `

The user is in the terminal, working on the app "${app}", and sees your plan there. So:
- The plan has only what has to be made in that app for what they ask: new entities, a module when none of its own fits (it has ${own.join(", ") || "none yet"}), a page if they ask for one, and the fields its entities need because of them. No new app, nothing in other apps.
- As few as it takes. A field in an entity it has is better than an entity for one value.
- Reuse what the site has: link to the entities of other apps instead of repeating them.
- They read plain text: no Markdown.
- No code in this plan: it is written right after it is made. \`next\` says in one line what is left to write (rules, actions, buttons), and is empty when the entities are all they asked for.`;

/** The app as this site has it, and its modules. */
async function appHere(app: string) {
  const found = (await loopar.db.getAll("App", ["name"]) as { name: string }[]).find((a) => key(a.name) === key(app));
  if (!found) throw new Error(`${app} isn't installed in this site, and what it needs is made where it is: install it first (Developer › App Manager).`);
  return { name: found.name, modules: (await modules()).filter((m) => key(m.app_name) === key(found.name)).map((m) => m.name) };
}

/** What a plan for `app` has that isn't of it. */
function outside(raw: any, plan: Plan, app: string, own: string[]): string[] {
  const mine = new Set([...own, ...plan.modules.map((m) => m.name)].map(key));
  const appOf = (name: string) => (loopar.getRef(name) as any)?.__APP__;
  const alien = (d: { action: string; name: string; module?: string }) => (d.action === "create" ? !mine.has(key(d.module)) : key(appOf(d.name)) !== key(app));
  return [
    ...(raw?.apps?.length ? [`This is for the app ${app}: the plan has no new app.`] : []),
    ...(raw?.code?.length ? ["No code in this plan: say in `next` what is left to write."] : []),
    ...plan.modules.filter((m) => key(m.app) !== key(app)).map((m) => `module ${m.name}: it has to be of ${app}.`),
    ...[...plan.entities, ...plan.pages].filter(alien).map((d) => `${d.name}: ${d.action === "create" ? `its module has to be one of ${app} (${[...own, ...plan.modules.map((m) => m.name)].join(", ")})` : `it isn't of ${app}, so it isn't changed here. Link to it, or extend it with an entity of ${app}`}.`),
  ];
}

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** The plan in the few words a terminal has room for. */
const viewOf = (plan: Plan, app = ""): PlanView => ({
  summary: plan.summary, next: plan.next ?? "", app: app || plan.apps[0]?.name || "",
  apps: plan.apps.map((a) => `${a.name}${a.description ? ` — ${a.description}` : ""}`),
  modules: plan.modules.map((m) => m.name),
  entities: plan.entities.map((e) => ({ name: e.name, new: e.action === "create", purpose: e.purpose ?? "", fields: (e.fields ?? []).map((f) => `${f.name}${f.type ? ` ${f.type}` : ""}${f.entity ? ` → ${f.entity}` : ""}`) })),
  pages: plan.pages.map((p) => `${p.name} (${count(p.elements?.length ?? 0, "element")})`),
  needs: plan.requires.flatMap((r) => r.needs),
  removes: plan.entities.flatMap((e) => (e.losses ?? []).map((l) => `${e.name}: ${l.field}${l.records ? `, with what ${count(l.records, "record")} ha${l.records === 1 ? "s" : "ve"} in it` : ""}`)),
});

const OPS: Record<string, (a: any) => Promise<object>> = {
  async "build-kit"({ app }): Promise<Omit<Kit, "site">> {
    const into = app ? await appHere(app) : null;
    const topics = await buildTopics();
    // All of them from the start: it is one plan, not a long conversation.
    const kit = topicKit(topics, topics.map((t) => t.name));
    return { ...(into ? { app: into.name } : {}), system: SYSTEM + (into ? INTO(into.name, into.modules) : NEW_APP) + kit.text, tools: [...TOOL_DEFINITIONS, ...kit.definitions.filter((d: any) => d.function.name !== READ_TOPIC)], proposes: "propose_plan" };
  },
  async "build-tool"({ name, args }) {
    const topics = await buildTopics();
    const tools = { ...toolsFor(null), ...topicKit(topics, topics.map((t) => t.name)).tools };
    if (name === READ_TOPIC) return { result: { already_read: args?.names } };
    if (!Object.hasOwn(tools, name)) return { result: { error: `There is no tool "${name}".` } };
    return { result: await tools[name]!.run(args ?? {}) };
  },
  async "build-check"({ plan: raw, app }): Promise<Checked> {
    const { plan, problems } = await checkPlan(raw);
    const into = app ? await appHere(app) : null;
    if (into) problems.push(...outside(raw, plan, into.name, into.modules));
    else if (!raw?.apps?.length) problems.push("This makes a new app: the plan needs it in `apps`.");
    return { problems, plan, view: problems.length ? null : viewOf(plan, into?.name) };
  },
  async build({ plan }): Promise<Omit<Built, "site">> {
    const { built, failed, undo } = await buildPlan(await assertPlan(plan));
    return { made: built.map((b) => `${b.kind} ${b.name}`), failed, undo: undo ?? null };
  },
  async "build-undo"({ made }) { return { undone: (await undoPlan(String(made))).undone }; },
};

export async function buildOp(op: string, data: any) {
  if (!Object.hasOwn(OPS, op)) throw new Error(`unknown op "${op}"`);
  if (!loopar.__installed__) throw new Error("The site isn't installed yet: open it in the browser and finish its setup first.");
  return await OPS[op]!(data);
}
