import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { loopar, fileManage, PermissionManager } from "loopar";
import { getJob } from "loopar/core/jobs/jobs";
import { isSourceLockedAction } from "loopar/core/auth/source-lock";
import { bootTestTenant } from "loopar/testing";

/* The conversations with the assistant (modules/ai/conversations.ts), over their controller. */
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
  t = await bootTestTenant({ entities: { "Probe Client": { fields: [{ name: "email" }] } } });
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
const plan = (name: string, more = {}) => uses("propose_plan", { summary: `Creo ${name}`, entities: [{ action: "create", name, module: loopar.getRef("Probe Client").__MODULE__, fields: [{ name: "note", type: "text" }], ...more }] });

test("nobody answers yet: said before anything is kept", () => t.run(async () => {
  assert.equal((await call("mine")).model, null);
  await assert.rejects(async () => call("say", { content: "hola" }), /AI Model/);
  assert.deepEqual((await call("mine")).conversations, []);
  const ai = await loopar.getDocument("AI");
  ai.ai_model = "Fake Model";
  await ai.save();
  assert.deepEqual((await call("mine")).model, { name: "Fake Model", provider: "Fake" });
}));

let first: string;
test("a conversation is kept, goes on where it was, and knows what it read", () => t.run(async () => {
  answers = [uses("read_entity", { name: "Probe Client" }), { content: "Tiene un correo." }];
  ({ name: first } = await call("say", { content: "¿Qué tiene   Probe Client?" }));
  answers = [{ content: "De nada." }];
  await call("say", { name: first, content: "gracias" });
  assert.deepEqual((await messages(first)).map((m) => [m.role, m.content]), [
    ["user", "¿Qué tiene   Probe Client?"], ["assistant", "Tiene un correo."], ["user", "gracias"], ["assistant", "De nada."],
  ]);
  assert.deepEqual(requests.at(-1).messages.slice(1).map((m) => m.content), ["¿Qué tiene   Probe Client?", "Tiene un correo.", "gracias"]);

  const [about] = (await call("mine", { document: "Probe Client" })).conversations;
  assert.deepEqual([about.name, about.title, about.use], [first, "¿Qué tiene Probe Client?", "read"]);
  assert.ok(Math.abs(Date.now() - new Date(about.at).getTime()) < 60_000, about.at);
  assert.deepEqual((await call("mine", { document: "User" })).conversations, []);
}));

let second: string;
test("the plan built is the one kept, once; what it made says so, and it can be taken back later", () => t.run(async () => {
  answers = [plan("Probe Made")];
  ({ name: second } = await call("say", { content: "créala", open: "Probe Client" }));
  const proposal = (await messages(second)).at(-1);
  // What the browser sends along is not listened to.
  await call("build", { name: second, message: proposal.id, plan: { entities: [{ action: "create", name: "Probe Evil" }] } });
  assert.ok(loopar.getRef("Probe Made"));
  assert.equal(loopar.getRef("Probe Evil"), null);

  const done = (await messages(second)).at(-1);
  undos.push(done.undo);
  assert.deepEqual(done.built, [{ kind: "entity", name: "Probe Made", action: "create" }]);
  await assert.rejects(async () => call("build", { name: second, message: proposal.id }), /built already/);
  assert.equal((await call("mine", { document: "Probe Made" })).conversations[0].use, "created");
  assert.equal((await call("mine", { document: "Probe Client" })).conversations.find((c) => c.name === second).use, "open");

  await call("undo", { name: second, message: done.id });
  assert.equal(loopar.getRef("Probe Made"), null);
  assert.match((await messages(second)).at(-1).content, /Probe Made/);
  await assert.rejects(async () => call("undo", { name: second, message: done.id }), /nothing to undo/);
}));

test("what can't be saved goes back to the model, and its answer waits like any other", () => t.run(async () => {
  const Entity = (await loopar.newDocument("Entity", {})).constructor;
  const { save } = Entity.prototype;
  Entity.prototype.save = function (...args) { if (this.name === "Probe Broken") throw new Error("no room"); return save.apply(this, args); };
  try {
    answers = [plan("Probe Broken"), plan("Probe Other")];
    const { name } = await call("say", { content: "créala" });
    await call("build", { name, message: (await messages(name)).at(-1).id });
    const all = await messages(name);
    assert.deepEqual(all.slice(-3).map((m) => [m.role, !!m.error, !!m.auto, !!m.plan]), [["assistant", true, false, false], ["user", false, true, false], ["assistant", false, false, true]]);
    assert.equal(all.at(-1).closed, undefined);
    assert.equal(loopar.getRef("Probe Other"), null);
  } finally { Entity.prototype.save = save; }
}));

test("an error is an answer; the message can be answered again", () => t.run(async () => {
  const { name } = await call("say", { content: "hola" });
  assert.ok((await messages(name)).at(-1).error);
  answers = [{ content: "Hola." }];
  await call("say", { name, retry: true });
  assert.equal((await messages(name)).at(-1).content, "Hola.");
  // The error wasn't told to the model.
  assert.deepEqual(requests.at(-1).messages.slice(1).map((m) => m.content), ["hola"]);
}));

test("one request at a time in a conversation", () => t.run(async () => {
  // It answers when it is told to: the job is still at work below.
  let answer!: () => void;
  const asked = new Promise<void>((ok) => { answers = [{ wait: (res: http.ServerResponse) => { answer = () => res.end(streamed({ content: "uno" })); ok(); } }]; });
  const { name, job } = await call("say", { content: "a" }, { wait: false });
  await asked;
  assert.equal((await call("open", { name })).job.id, job.id);
  await assert.rejects(async () => call("say", { name, content: "b" }), /still working/);
  await assert.rejects(async () => call("remove", { name }), /still working/);
  answer();
  while (["queued", "running"].includes(getJob(job.id).state)) await new Promise((ok) => { setTimeout(ok, 15); });
}));

test("another user's conversation is as if it didn't exist", () => t.run(async () => {
  user = "ana";
  assert.deepEqual((await call("mine")).conversations, []);
  assert.deepEqual((await call("mine", { document: "Probe Client" })).conversations, []);
  for (const action of ["open", "say", "build", "undo", "remove"]) {
    await assert.rejects(async () => call(action, { name: first, content: "x", message: "x" }), /doesn't exist/, action);
  }
  user = "Administrator";
  await call("remove", { name: first });
  await assert.rejects(async () => call("open", { name: first }), /doesn't exist/);
  assert.equal(await loopar.db.qx()("AI Conversation Document").where({ document: "Probe Client", use: "read" }).first(), undefined, "its documents go with it");
}));

test("its actions are restricted, and refused where the source is locked", () => t.run(async () => {
  for (const action of ["mine", "open", "say", "build", "undo", "remove"]) assert.ok(PermissionManager.isRestricted("AI Conversation", action), action);
  const before = process.env.LOOPAR_SOURCE_LOCK;
  assert.equal(isSourceLockedAction("AI Conversation", "say"), false);
  process.env.LOOPAR_SOURCE_LOCK = "1";
  try { for (const action of ["say", "build", "undo"]) assert.equal(isSourceLockedAction("AI Conversation", action), true, action); }
  finally { if (before === undefined) delete process.env.LOOPAR_SOURCE_LOCK; else process.env.LOOPAR_SOURCE_LOCK = before; }
}));

test("an answer can be stopped while the model thinks; it can be asked again", () => t.run(async () => {
  let hung: http.ServerResponse;
  const waiting = new Promise<void>((ok) => { answers = [uses("list_modules"), { wait: (res) => { hung = res; ok(); } }]; });
  const { name, job } = await call("say", { content: "revisa todo" }, { wait: false });
  await waiting;
  assert.equal(getJob(job.id).stoppable, true);
  assert.deepEqual(await call("stop", { name }), { stopped: true });
  while (getJob(job.id).state === "running") await new Promise((ok) => { setTimeout(ok, 10); });
  hung!.end();
  const last = (await messages(name)).at(-1);
  assert.deepEqual([last.stopped, !!last.error, last.activity.steps.length], [true, false, 2]);
  assert.deepEqual(await call("stop", { name }), { stopped: false });

  // What the model reads doesn't have it.
  answers = [{ content: "Listo." }];
  await call("say", { name, retry: true });
  assert.deepEqual(requests.at(-1).messages.slice(1).map((m) => m.content), ["revisa todo"]);
  user = "ana";
  await assert.rejects(async () => call("stop", { name }), /doesn't exist/);
}));

test("a dropped connection is asked again; an answer says how it came", () => t.run(async () => {
  const drop = { wait: (res) => { res.write(streamed({ content: "Voy" }).split("\n\n")[0]); setTimeout(() => res.destroy(), 20); } };
  answers = [{ content: "Miro la entidad.", ...uses("read_code", { entity: "Probe Client", file: "probe-client.ts" }) }, drop, { content: "Está en probe-client.ts:3." }];
  const { name } = await call("say", { content: "¿dónde?" });
  const last = (await messages(name)).at(-1);
  assert.equal(last.content, "Está en probe-client.ts:3.");
  assert.equal(last.files.length, 1);
  assert.match(last.files[0], /^apps\/.*\/probe-client\.ts$/);
  assert.deepEqual(last.activity.steps.filter((s) => s.said).map((s) => s.text), ["Miro la entidad."]);
  assert.deepEqual(last.activity.steps.map((s) => !!s.aside), [true, false, false], "that it reads what was asked is not something it looked at");
  const file = await call("source", { path: last.files[0] });
  assert.match(file.content, /class ProbeClient/);
  await assert.rejects(async () => call("source", { path: "package.json" }), /no code file/);
}));

test("who answers is chosen once per conversation", () => t.run(async () => {
  const { port } = server.address() as any;
  await (await loopar.newDocument("AI Provider", { name: "Keyless", base_url: `http://127.0.0.1:${port}/v1`, api_key: "k" })).save();
  await loopar.db.qx()("AI Provider").where({ name: "Keyless" }).update({ api_key: "" });
  await (await loopar.newDocument("AI Model", { name: "Other Model", model_id: "other", ai_provider: "Fake" })).save();
  await (await loopar.newDocument("AI Model", { name: "No Key", model_id: "nokey", ai_provider: "Keyless" })).save();
  const { models, model } = await call("mine");
  assert.deepEqual(models.map((m) => m.name).sort(), ["Fake Model", "Other Model"]);
  assert.equal(model.name, "Fake Model");
  assert.ok(!JSON.stringify(models).includes("key"));
  await assert.rejects(async () => call("say", { content: "hola", model: "No Key" }), /can't be used/);

  answers = [{ content: "Hola." }, { content: "Sí." }];
  const { name } = await call("say", { content: "hola", model: "Other Model" });
  await call("say", { name, content: "¿sigues?", model: "Fake Model" });
  assert.deepEqual(requests.map((r) => r.model), ["other", "other"]);
  assert.equal((await call("open", { name })).conversation.model.name, "Other Model");
}));

test("a plan isn't built over what changed after it was made, whatever it changes", () => t.run(async () => {
  const root = path.join(loopar.pathRoot, loopar.getRef("Probe Client").__ROOT__);
  const cases = {
    "probe-client.def.ts": uses("propose_plan", { summary: "x", entities: [{ action: "edit", name: "Probe Client", fields: [{ name: "note", label: "Note", type: "text" }] }] }),
    "probe-client.ts": uses("propose_plan", { summary: "x", code: [{ entity: "Probe Client", file: "probe-client.ts", purpose: "x", edits: [{ old: "    super(props);", new: "    super(props);\n    // plan" }] }] }),
  };
  for (const [file, proposal] of Object.entries(cases)) {
    answers = [proposal];
    const { name } = await call("say", { content: "cámbialo" });
    assert.deepEqual((await messages(name)).at(-1).changed, []);
    const on = path.join(root, file);
    const before = fs.readFileSync(on, "utf8");
    fs.writeFileSync(on, `${before}// mine\n`);
    try {
      const last = (await messages(name)).at(-1);
      assert.equal(last.changed.length, 1, file);
      await assert.rejects(async () => call("build", { name, message: last.id }), /changed since/);
      assert.equal(fs.readFileSync(on, "utf8"), `${before}// mine\n`);
    } finally { fs.writeFileSync(on, before); }
    // As it was again, it can be built again.
    assert.deepEqual((await messages(name)).at(-1).changed, []);
  }
}));

test("a discarded plan can't be built, and the model knows", () => t.run(async () => {
  answers = [uses("propose_plan", { summary: "x", entities: [{ action: "edit", name: "Probe Client", fields: [{ name: "note", label: "Note", type: "text" }] }] }), { content: "¿Qué prefieres?" }];
  const { name } = await call("say", { content: "añade una nota" });
  const { id } = (await messages(name)).at(-1);
  user = "ana";
  await assert.rejects(async () => call("discard", { name, message: id }), /doesn't exist/);
  user = "Administrator";
  await call("discard", { name, message: id });
  assert.equal((await messages(name)).at(-1).discarded, true);
  await assert.rejects(async () => call("build", { name, message: id }), /built already/);
  await assert.rejects(async () => call("discard", { name, message: id }), /built already/);
  await call("say", { name, content: "otra cosa" });
  assert.match(requests.at(-1).messages.at(-1).content, /the user discarded/);
}));
