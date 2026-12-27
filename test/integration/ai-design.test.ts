import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { loopar, fileManage, PermissionManager } from "loopar";
import { getJob } from "loopar/core/jobs/jobs";
import { bootTestTenant } from "loopar/testing";

/* The design on the screen (modules/ai/open-design.ts) and what a conversation is about (conversations.ts). */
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
  t = await bootTestTenant({ entities: { "Design Client": { fields: [{ name: "email" }, { name: "phone" }] } } });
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
const plan = (name: string, more = {}) => uses("propose_plan", { summary: `Creo ${name}`, entities: [{ action: "create", name, module: loopar.getRef("Design Client").__MODULE__, fields: [{ name: "note", type: "text" }], ...more }] });

const NAME = "Design Client";
const canvas = () => structuredClone(fileManage.getStructure(loopar.getRef(NAME)) || []) as any[];
const names = (nodes: any[]): string[] => nodes.flatMap((n) => [...(n.data?.name ? [n.data.name] : []), ...names(n.elements ?? [])]);
const edit = (more: any) => uses("propose_plan", { summary: "Cambio", entities: [{ action: "edit", name: NAME, ...more }] });
const field = (name: string) => ({ node: `n_${name}`, element: "input", data: { name, label: name } });
const setModel = async () => { const ai = await loopar.getDocument("AI") as any; ai.ai_model = "Fake Model"; await ai.save(); };

test("what isn't saved in the designer is read, and the plan is put over it", () => t.run(async () => {
  await setModel();
  const open = [...canvas(), field("nickname")];
  answers = [uses("read_entity", { name: NAME }), edit({ fields: [{ name: "city", type: "text", after: "nickname" }, { name: "email", required: true }], remove: ["phone"] })];
  const { name } = await call("say", { content: "ponle ciudad", open: NAME, designing: true, design: { elements: open, unsaved: true } });
  assert.match(JSON.stringify(requests[1].messages), /nickname/);
  const [, m] = await messages(name);
  assert.equal(m.plan.unsaved, true);
  await assert.rejects(call("build", { name, message: m.id }), (e: any) => e.code === 409);

  const r = await call("design", { name, message: m.id, elements: open });
  const all = names(r.elements);
  assert.equal(all[all.indexOf("nickname") + 1], "city");
  assert.ok(!all.includes("phone"));
  assert.deepEqual([r.added.length, r.changed.length, r.removed], [1, 1, 1]);
  assert.ok(!names(canvas()).includes("city"), "nothing is saved");
  assert.equal((await messages(name))[1].designed, true);
  assert.deepEqual(await call("design", { name, message: m.id, elements: r.elements }), { same: true });

  answers = [{ content: "ok" }];
  await call("say", { name, content: "gracias", open: NAME, design: { elements: open, unsaved: true } });
  assert.match(JSON.stringify(requests.at(-1).messages), /put in the designer/);
}));

test("over changes not saved, a plan is only of that entity", () => t.run(async () => {
  const both = uses("propose_plan", { summary: "x", entities: [{ action: "edit", name: NAME, fields: [{ name: "a1", type: "text" }] }, { action: "create", name: "Design Other", module: loopar.getRef(NAME).__MODULE__, fields: [{ name: "b1", type: "text" }] }] });
  answers = [both, { content: "guárdalo primero" }];
  const { name } = await call("say", { content: "x", open: NAME, design: { elements: canvas(), unsaved: true } });
  assert.match(JSON.stringify(requests[1].messages), /aren't saved/);
  assert.equal((await messages(name))[1].plan, undefined);
}));

test("fields side by side, in a panel, and the row left empty is gone", () => t.run(async () => {
  const col = (...elements: any[]) => ({ node: `c${++n}`, element: "col", data: {}, elements });
  const open = [{ node: "r1", element: "row", data: { layout: "[50,50]" }, elements: [col(field("email")), col(field("phone"))] }, field("street"), field("zip")];
  answers = [edit({ arrange: [{ title: "Address", rows: [["street", "zip"], ["email", "phone", "city"]] }], fields: [{ name: "city", type: "text" }] })];
  const { name } = await call("say", { content: "ordena", open: NAME, design: { elements: open, unsaved: true } });
  const m = (await messages(name))[1];
  const { elements } = await call("design", { name, message: m.id, elements: open });
  assert.equal(elements.length, 1);
  assert.equal(elements[0].element, "panel");
  assert.deepEqual(elements[0].elements.map((r: any) => [r.element, r.data.layout, names([r]).join()]), [["row", "[50,50]", "street,zip"], ["row", "[34,33,33]", "email,phone,city"]]);

  answers = [edit({ arrange: [{ rows: [["email", "ghost"]] }] }), { content: "no" }];
  await call("say", { content: "ordena", open: NAME, design: { elements: open, unsaved: true } });
  assert.match(JSON.stringify(requests.at(-1).messages), /ghost.*is not one of its fields/);
}));

test("a page is put whole: not over one that changed since", () => t.run(async () => {
  await (await loopar.newDocument("Page Builder", { name: "Design Page", module: loopar.getRef(NAME).__MODULE__, doc_structure: JSON.stringify([{ node: "t1", element: "heading", data: { text: "Hola" } }]) })).save();
  const before = structuredClone(fileManage.getStructure(loopar.getRef("Design Page")) || []) as any[];
  // As the designer completes it.
  const open = before.map((e) => ({ ...e, data: { ...e.data, id: e.node } }));
  answers = [uses("propose_plan", { summary: "p", pages: [{ action: "edit", name: "Design Page", elements: [...before, { element: "markdown", data: { value: "Nuevo" } }] }] }), { content: "?" }];
  const { name } = await call("say", { content: "un texto", open: "Design Page", design: { elements: open, unsaved: false } });
  const m = (await messages(name))[1];
  assert.ok(m.plan, JSON.stringify(requests.at(-1).messages.at(-1)));
  assert.equal(m.plan.unsaved, undefined);
  assert.deepEqual(await call("design", { name, message: m.id, elements: [...open, { node: "z", element: "heading", data: { text: "Otro" } }] }), { stale: true });
  const r = await call("design", { name, message: m.id, elements: open });
  assert.deepEqual([r.elements.length, r.added.length, r.removed], [2, 1, 0]);
  assert.equal((await call("open", { name })).conversation.about.type, "Page Builder");
}));

test("each conversation is about what was on the screen, and they are found by it", () => t.run(async () => {
  const ask = async (data: any) => { answers = [{ content: "ok" }]; return (await call("say", { content: "hola", designing: false, ...data })).name; };
  const about = async (name: string) => (await call("open", { name })).conversation.about;
  const onList = await ask({ open: NAME });
  assert.deepEqual(await about(onList), { type: "Entity", name: NAME });
  assert.deepEqual(await about(await ask({ open: "Module", record: "AI" })), { type: "Module", name: "AI" });
  assert.equal(await about(await ask({ open: "Entity" })), null);
  assert.equal(await about(await ask({})), null);

  const mine = (await call("mine", { document: "design client", type: "Entity" })).conversations;
  assert.equal(mine[0].name, onList);
  assert.ok(mine.every((c: any) => c.about?.name === NAME || c.use));

  answers = [{ content: "ok" }];
  const { name: helped } = await call("ask", { do: "say", content: "cuántos", open: NAME, record: "nobody" });
  const found = (await call("ask", { do: "mine", document: NAME, type: "Entity" })).conversations;
  assert.deepEqual(found.map((c: any) => [c.name, c.about.name]), [[helped, NAME]]);
}));

test("one that makes something ends up about it; the entity's own is another", () => t.run(async () => {
  answers = [uses("propose_plan", { summary: "x", entities: [{ action: "create", name: "Design Thing", module: loopar.getRef(NAME).__MODULE__, fields: [{ name: "b1", type: "text" }] }] })];
  const { name } = await call("say", { content: "crea", designing: false });
  const m = (await messages(name))[1];
  await call("build", { name, message: m.id });
  const all = await messages(name);
  if (all.at(-1).undo) undos.push(all.at(-1).undo);
  assert.deepEqual((await call("open", { name })).conversation.about, { type: "Entity", name: "Design Thing" });
  assert.equal((await call("mine", { document: "Design Thing", type: "Entity" })).conversations[0].use, "created");
}));

test("one being created: a page and an entity go to the canvas and the form, and are changed there", () => t.run(async () => {
  const module = loopar.getRef(NAME).__MODULE__;
  const say = (content: string, creating: string, elements: any[], called = "", more = {}) => call("say", { content, open: creating, designing: false, design: { elements, unsaved: false, creating, name: called }, ...more });
  const page = (elements: any[], action = "create") => uses("propose_plan", { summary: "p", pages: [{ action, name: "Design Sky", module, elements }] });

  answers = [page([{ element: "heading", data: { text: "Cielo" } }])];
  const { name } = await say("una página", "Page Builder", []);
  assert.match(JSON.stringify(requests[0].messages[0]), /creating a new page.*It is empty/);
  let m = (await messages(name)).at(-1);
  const r = await call("design", { name, message: m.id, elements: [] });
  assert.deepEqual([r.fields, r.added.length], [{ name: "Design Sky", module }, 1]);
  assert.ok(!loopar.getRef("Design Sky"), "nothing is saved");
  assert.equal((await call("open", { name })).conversation.about.name, "Design Sky");

  answers = [uses("read_page", { name: "Design Sky" }), page([...r.elements, { element: "markdown", data: { value: "Más" } }], "edit")];
  await say("más texto", "Page Builder", r.elements, "Design Sky", { name });
  assert.match(JSON.stringify(requests.at(-1).messages.at(-1)), /Cielo/);
  m = (await messages(name)).at(-1);
  assert.equal(m.plan.pages[0].action, "create");
  const more = await call("design", { name, message: m.id, elements: r.elements });
  assert.deepEqual([more.elements[0].node, more.added.length, more.removed], [r.elements[0].node, 1, 0]);

  answers = [uses("propose_plan", { summary: "e", entities: [{ action: "create", name: "Design Star", module, is_single: true, fields: [{ name: "mass", type: "decimal" }] }] })];
  const { name: other } = await say("una entidad", "Entity", []);
  const e = await call("design", { name: other, message: (await messages(other)).at(-1).id, elements: [] });
  assert.deepEqual([e.fields.name, e.fields.is_single, names(e.elements).includes("mass")], ["Design Star", 1, true]);

  answers = [uses("read_entity", { name: "New Entity" }), uses("propose_plan", { summary: "e", entities: [{ action: "edit", name: "New Entity", fields: [{ name: "age", type: "integer" }], remove: ["mass"] }] })];
  await say("edad", "Entity", e.elements, "", { name: other });
  m = (await messages(other)).at(-1);
  assert.deepEqual([m.plan?.fresh, m.plan?.unsaved], [true, true], JSON.stringify(requests.at(-1).messages.at(-1)));
  const aged = names((await call("design", { name: other, message: m.id, elements: e.elements })).elements);
  assert.ok(aged.includes("age") && !aged.includes("mass"));
}));
