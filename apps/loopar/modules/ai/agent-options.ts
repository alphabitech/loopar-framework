/** What the forms of AI Agent and AI Topic let choose. */
import { loopar, __ } from "loopar";
import { DEFAULTS, shippedAgents } from "./agents.ts";
import { buildTopics } from "./assistant.ts";
import { helpTopics } from "./report-helper.ts";
import type { Topic } from "./topics.ts";

const shown = ({ name, title, when, from, site, named, parts, guide }: Topic) => ({
  name, title, when: site ? when : __(when), from, named: !!named, own: !!site, parts: parts.map((p) => ({ name: p.name, title: p.title })),
  /** Characters the model is told when it is needed. */
  size: guide().length + parts.reduce((sum, p) => sum + (p.guide?.length ?? 0) + JSON.stringify(p.definitions ?? []).length, 0),
});

/** `own`: written in this site (AI Topic). */
export const topicsOf = async () => ({ help: (await helpTopics()).map(shown), build: (await buildTopics()).map(shown) });

/** Those the apps bring, which one of the site can complete. */
export const topicsThere = async () => Object.entries(await topicsOf()).flatMap(([kind, list]) => list.filter((t) => !t.own && t.when).map((t) => ({ ...t, kind })));

export async function agentOptions() {
  const roles = await loopar.db.getAll("Role", ["name", "disabled"]) as { name: string; disabled: unknown }[];
  return {
    topics: await topicsOf(),
    agents: (await shippedAgents()).map(({ key, title, description, kind, instructions, skills }) => ({ key, title, description, kind, instructions, skills, always: Object.values(DEFAULTS).includes(key) })),
    roles: roles.filter((r) => !loopar.utils.trueValue(r.disabled)).map((r) => r.name).sort((a, b) => a.localeCompare(b)),
  };
}
