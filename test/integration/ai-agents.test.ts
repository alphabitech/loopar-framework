import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { loopar, fileManage, PermissionManager } from "loopar";
import { getJob } from "loopar/core/jobs/jobs";
import { bootTestTenant } from "loopar/testing";

/* Who answers (modules/ai/agents.ts) and what it is told (topics.ts). */
const HOOK = `
const action = (name) => ({ name, title: () => "Do " + name, example: () => "Try " + name, available: () => true, working: () => "w", description: "Does " + name, guide: "- How to " + name + ".", properties: {}, required: [],
  check: async () => ({ data: {}, problems: [] }), view: async () => ({ title: name, fields: [], rows: [], totals: [], missing: [], buttons: [] }), save: async () => ({ document: "x", name: "x", title: "x" }) });
export const actions = [action("ship"), action("weigh"), action("loose")];
export const topics = [
  { name: "parcels", title: () => "Parcels", when: "sending things", guide: "- Parcels are weighed first.", actions: ["ship", "weigh"], entities: ["Agent Client"] },
  { name: "figures", title: () => "Figures", when: "how many were sent", guide: "- Count them.", needs: ["reports", "nope"] },
  { name: "secret", title: () => "Secret", when: "never", guide: "x", available: () => false },
  { name: "wiring", kind: "build", title: () => "Wiring", when: "how this app is made", guide: "- It has wires." },
  { name: "Bad Name", title: () => "x", when: "x" },
];
export const agents = [{ name: "porter", title: () => "Porter", description: () => "Sends parcels", skills: ["parcels", "parcels/ship"], instructions: "- Be quick." }];
`;
let t, Controller, server: http.Server;
let answers: any[] = [];
let requests: any[] = [];
let user = "Administrator";
const undos: string[] = [];

/** The answer as providers stream it: in pieces, or whole. */
const streamed = (message: any) => {
  const { tool_calls, content, reasoning_content } = message;
  const half = Math.ceil((content ?? "").length / 2);
  const deltas = [
    { role: "assistant", content: null, ...(reasoning_content ? { reasoning_content } : {}) },
    ...(content ? [{ content: content.slice(0, half) }, { content: content.slice(half) }] : []),
    ...(tool_calls ?? []).flatMap(({ function: f, ...c }: any, index: number) => [
      { tool_calls: [{ ...c, index, function: { name: f.name, arguments: "" } }] }, { tool_calls: [{ index, function: { arguments: f.arguments.slice(0, 9) } }] }, { tool_calls: [{ index, function: { arguments: f.arguments.slice(9) } }] },
    ]),
  ];
  return `${deltas.map((delta) => `data: ${JSON.stringify({ id: "x", object: "chat.completion.chunk", choices: [{ index: 0, delta, finish_reason: null }] })}\n\n`).join("")}data: [DONE]\n\n`;
};

before(async () => {
  server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => { body += c; });
    req.on("end", () => {
      requests.push(JSON.parse(body));
      const next = answers.shift();
      if (!next) { res.statusCode = 400; return res.end(JSON.stringify({ error: { message: "no more answers" } })); }
      res.setHeader("content-type", "text/event-stream");
      if (next.wait) { res.flushHeaders(); return next.wait(res); }
      return res.end(streamed(next));
    });
  });
  await new Promise<void>((r) => { server.listen(0, "127.0.0.1", r); });
  const { port } = server.address() as any;
  t = await bootTestTenant({
    entities: { "Agent Client": { fields: [{ name: "email" }] } },
    appFiles: { "assistant.ts": HOOK },
  });
  await t.run(async () => {
    Controller = await fileManage.importClass(path.join(loopar.getRef("AI Conversation").__ROOT__, "ai-conversation-controller"));
    await (await loopar.newDocument("AI Provider", { name: "Fake", base_url: `http://127.0.0.1:${port}/v1`, api_key: "k" })).save();
    await (await loopar.newDocument("AI Model", { name: "Fake Model", model_id: "fake", ai_provider: "Fake" })).save();
    await (await loopar.newDocument("User", { name: "ana", email: "ana@example.com", first_name: "Ana" })).save();
    loopar.auth.user = () => user;
  });
});
after(async () => {
  server?.close();
  await t?.teardown();
  for (const id of undos) fs.rmSync(path.join(process.cwd(), "backups/assistant", id), { recursive: true, force: true });
});
beforeEach(() => { answers = []; requests = []; user = "Administrator"; });

const call = async (action: string, data: any = {}, { wait = true } = {}) => {
  const c = new Controller({ document: "AI Conversation", action, method: "POST", query: {}, body: data, data });
  const r = await c[`action${action[0].toUpperCase()}${action.slice(1)}`]();
  if (wait && r.job && action !== "open") while (["queued", "running"].includes(getJob(r.job.id).state)) await new Promise((ok) => { setTimeout(ok, 15); });
  return r;
};
const messages = async (name: string) => (await call("open", { name })).conversation.messages;
let n = 0;
const uses = (name: string, args: any = {}) => ({ tool_calls: [{ id: `c${++n}`, type: "function", function: { name, arguments: JSON.stringify(args) } }] });


const system = (i = 0) => String(requests[i].messages[0].content);
const tools = (i = 0) => requests[i].tools.map((x: any) => x.function.name) as string[];
const ask = (data: any = {}) => { requests = []; answers = [{ content: "ok" }]; return call("ask", { do: "say", content: "hola", ...data }); };
const mine = async (action = "ask") => (await call(action, action === "ask" ? { do: "mine" } : {})).agents;
const agent = async (data: any) => { await (await loopar.newDocument("AI Agent", data)).save(); return await loopar.getDocument("AI Agent", data.name) as any; };
const topic = async (data: any) => (await loopar.newDocument("AI Topic", data)).save();
const setModel = async () => { const ai = await loopar.getDocument("AI") as any; ai.ai_model = "Fake Model"; await ai.save(); };

test("one line of each topic, and the rest when it asks, with its tools; the conversation keeps it", () => t.run(async () => {
  await setModel();
  requests = []; answers = [uses("read_topic", { names: ["Parcels", "nope"] }), uses("propose_ship", { summary: "Listo" })];
  const { name } = await call("ask", { do: "say", content: "manda esto" });
  assert.match(system(), /- parcels: sending things/);
  assert.match(system(), /- loose: Does loose/, "an action of no topic is one");
  assert.ok(!/weighed first|secret|wiring|Bad Name/.test(system()));
  assert.ok(!tools().includes("propose_ship"));
  const got = JSON.parse(requests[1].messages.at(-1).content);
  assert.match(got.topics[0].what_to_know, /weighed first[^]*How to ship[^]*never say it is done/);
  assert.deepEqual(got.you_now_have_the_tools, ["propose_ship", "propose_weigh"]);
  assert.match(got.error, /no topic "nope"/);
  assert.deepEqual(tools(1).slice(0, tools().length), tools(), "what it had read stays where it was");
  assert.ok(tools(1).includes("propose_ship"));
  assert.equal(system(1), system());
  const all = (await call("ask", { do: "open", name })).conversation.messages;
  assert.deepEqual([all[1].topics, all[1].prepared.action, all[1].by], [["parcels"], "ship", undefined]);

  await ask({ name });
  assert.match(system(), /You have already read these:[^]*weighed first/);
  assert.ok(tools().includes("propose_weigh"));
}));

test("what is on the screen comes with its topics; a tool of one it hadn't read brings it", () => t.run(async () => {
  await ask({ open: "Agent Client" });
  assert.match(system(), /weighed first/);
  requests = []; answers = [uses("propose_loose", { summary: "x" }), { content: "ok" }];
  await call("ask", { do: "say", content: "suelta" });
  assert.match(requests[1].messages.at(-1).content, /of the topic \\"loose\\", that you hadn't read/);
  assert.ok(tools(1).includes("propose_loose"));
}));

test("an agent of an app has only what it says, and is adjusted without losing it", () => t.run(async () => {
  assert.deepEqual((await mine()).map((a: any) => a.key), ["loopar/assistant", (await mine())[1].key]);
  const { key } = (await mine())[1];
  assert.match(key, /\/porter$/);
  const { name } = await ask({ agent: key, open: "Agent Client" });
  assert.match(system(), /Who you are here: "Porter"\. Sends parcels\n- Be quick\./);
  assert.ok(tools().includes("propose_ship") && !tools().includes("propose_weigh") && !tools().includes("propose_reports"));
  assert.ok(!/- reports:|- loose:/.test(system()));
  const read = async () => (await call("ask", { do: "open", name })).conversation;
  assert.deepEqual([(await read()).agent, (await read()).messages.at(-1).by], [key, "Porter"]);

  await assert.rejects(agent({ name: "X", based_on: "nope/none" }), /No installed app/);
  const doc = await agent({ name: "Repartidor", based_on: key, instructions: "Habla de usted.", kind: "build", all_skills: 1 });
  assert.equal(doc.kind, "help", "where it works is the app's");
  await assert.rejects(agent({ name: "Otro", based_on: key }), /"Repartidor" adjusts that agent already/);
  assert.deepEqual((await mine()).map((a: any) => a.title), ["Assistant", "Repartidor"]);
  await ask({ name });
  assert.match(system(), /"Repartidor"[^]*Be quick[^]*never takes it away[^]*Habla de usted/);
  assert.equal((await read()).messages.at(-1).by, "Repartidor");

  doc.disabled = 1; await doc.save();
  assert.equal((await mine()).length, 1);
  await ask({ name });
  assert.ok(!system().includes("Who you are here"), "without it, the one for everybody answers");
  await doc.delete({ sofDelete: false });
  assert.equal((await mine())[1].title, "Porter");
}));

test("the site's own agents: what is chosen, for whom and with which model; the one for everybody stays", () => t.run(async () => {
  await (await loopar.newDocument("AI Model", { name: "Other Model", model_id: "other", ai_provider: "Fake" })).save();
  const doc = await agent({ name: "Solo ayuda", description: "Explica", kind: "help", all_skills: 0, skills: JSON.stringify(["desk"]), ai_model: "Other Model", roles: JSON.stringify(["Agent Role"]) });
  const own = async () => (await mine()).find((a: any) => a.key === "site:Solo ayuda");
  assert.deepEqual([(await own()).reports, (await own()).examples, (await own()).model.name], [false, [], "Other Model"]);
  const { name } = await ask({ agent: "site:Solo ayuda" });
  assert.equal(requests[0].model, "other");
  assert.deepEqual(tools(), ["list_data", "read_data", "how_it_works", "read_topic"]);
  assert.deepEqual([...system().matchAll(/^- ([\w ]+): /gm)].map((m) => m[1]).filter((n) => ["desk", "reports", "records", "parcels", "administration"].includes(n)), ["desk"]);

  // Another agent later: whose model was told what was said goes on answering.
  await ask({ name, agent: "loopar/assistant" });
  assert.equal(requests[0].model, "other");
  assert.match(system(), /- reports:/);

  await (await loopar.newDocument("Role", { name: "Agent Role", app: "loopar" })).save();
  user = "ana";
  try {
    assert.ok(!await own(), "only for who has the role");
    await ask({ agent: "site:Solo ayuda" });
    assert.match(system(), /- desk:/);
    assert.equal(requests[0].model, "fake");
  } finally { user = "Administrator"; }
  doc.skills = JSON.stringify([]); await doc.save();

  await assert.rejects(agent({ name: "Nadie", based_on: "loopar/assistant", disabled: 1 }), /always offered/);
  await assert.rejects(agent({ name: "Pocos", based_on: "loopar/assistant", roles: JSON.stringify(["Agent Role"]) }), /always offered/);
}));

test("what the site writes: by itself, with an app's topic, or only for who names it", () => t.run(async () => {
  await assert.rejects(topic({ name: "Sin cuando", content: "x" }), /Say when it is needed/);
  await assert.rejects(topic({ name: "parcels", description: "x", content: "x" }), /already/);
  await topic({ name: "Política de crédito", description: "días de crédito", content: "Son 15 días.", used_in: "help" });
  await topic({ name: "Nuestros envíos", content: "Solo los martes.", adds_to: "parcels" });
  await topic({ name: "Comisiones", description: "comisiones", content: "Secreto.", only_named: 1 });
  await topic({ name: "Apagado", description: "x", content: "x", disabled: 1 });
  requests = []; answers = [uses("read_topic", { names: ["politica de credito", "parcels"] }), { content: "ok" }];
  await call("ask", { do: "say", content: "¿cuántos días?" });
  assert.match(system(), /- Política de crédito: días de crédito/);
  assert.ok(!/Comisiones|Apagado|Nuestros envíos|15 días/.test(system()));
  assert.match(requests[1].messages.at(-1).content, /15 días[^]*weighed first[^]*How this site does it \(Nuestros envíos\)[^]*martes/);

  const porter = (await mine()).find((a: any) => /porter$/.test(a.key)).key;
  await ask({ agent: porter });
  assert.match(system(), /Política de crédito/, "an app's agent has what the site writes");
  await agent({ name: "Ventas", kind: "help", all_skills: 0, skills: JSON.stringify(["Comisiones"]) });
  await ask({ agent: "site:Ventas" });
  assert.match(system(), /- Comisiones:/);
  assert.ok(!/Política de crédito/.test(system()));
}));

test("building: what an agent can't plan isn't offered nor accepted; the guides come when they are needed", () => t.run(async () => {
  requests = []; answers = [uses("read_topic", { names: ["code", "wiring"] }), { content: "ok" }];
  await call("say", { content: "hola", designing: false });
  assert.ok(!/CONTROLLER|holds elements/.test(system()));
  assert.match(requests[1].messages.at(-1).content, /CONTROLLER[^]*It has wires/);

  await agent({ name: "Diseñador", kind: "build", all_skills: 0, skills: JSON.stringify(["pages"]) });
  assert.deepEqual((await mine("mine")).map((a: any) => a.key), ["loopar/builder", "site:Diseñador"]);
  requests = []; answers = [uses("propose_plan", { summary: "x", entities: [{ action: "create", name: "Agent Thing", module: "AI", fields: [{ name: "a", type: "text" }] }] }), { content: "no puedo" }];
  await call("say", { content: "crea", designing: false, agent: "site:Diseñador" });
  const plan = requests[0].tools.find((x: any) => x.function.name === "propose_plan").function.parameters.properties;
  assert.deepEqual(Object.keys(plan).sort(), ["next", "pages", "summary"]);
  assert.match(requests[1].messages.at(-1).content, /can't plan entities here/);
}));

test("the forms let choose what there is", () => t.run(async () => {
  const { topicsOf, agentOptions } = await import("../../apps/loopar/modules/ai/agent-options.ts");
  const { help, build } = await topicsOf();
  assert.deepEqual(help.find((x) => x.name === "parcels")!.parts, [{ name: "ship", title: "Do ship" }, { name: "weigh", title: "Do weigh" }]);
  assert.ok(help.find((x) => x.name === "Comisiones")!.own);
  assert.ok(build.some((x) => x.name === "wiring"));
  const { agents, roles } = await agentOptions();
  assert.deepEqual(agents.filter((a) => a.always).map((a) => a.key), ["loopar/assistant", "loopar/builder"]);
  assert.ok(roles.includes("Agent Role"));
}));

test("a topic brings the ones it needs, if the agent has them; a module's page is a subject", () => t.run(async () => {
  requests = []; answers = [uses("read_topic", { names: ["figures"] }), { content: "ok" }];
  const { name } = await call("ask", { do: "say", content: "¿cuántos?", open: "ai" });
  const got = JSON.parse(requests[1].messages.at(-1).content);
  assert.deepEqual(got.topics.map((x: any) => x.topic), ["figures", "reports"]);
  assert.ok(tools(1).includes("propose_reports"));

  await agent({ name: "Sin reportes", kind: "help", all_skills: 0, skills: JSON.stringify(["figures"]) });
  requests = []; answers = [uses("read_topic", { names: ["figures"] }), { content: "ok" }];
  await call("ask", { do: "say", content: "¿cuántos?", agent: "site:Sin reportes" });
  assert.ok(!tools(1).includes("propose_reports"));

  await ask({ open: "Analytics" });
  assert.match(system(), /on the page of the module "analytics"/);
  const mineOf = (await call("ask", { do: "mine", document: "analytics", type: "Entity" })).conversations;
  assert.deepEqual(mineOf.map((c: any) => c.about), [{ type: "Module", name: "analytics" }]);
  assert.ok(name);
}));
