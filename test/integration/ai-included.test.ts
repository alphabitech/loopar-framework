import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import path from "node:path";
import { loopar, fileManage, tenant } from "loopar";
import { getJob } from "loopar/core/jobs/jobs";
import { bootTestTenant } from "loopar/testing";
import { includedAI, microsOf } from "../../apps/loopar/modules/ai/ai-included.ts";

/*
 * The AI of the plan (modules/ai/ai-included.ts): a control plane answers the
 * reports and help of a workspace with its own model, up to an amount.
 */
let owner, shop, Controller, server: http.Server;
let requests: { asked: any; key?: string }[] = [];
let usage: any = null;
let broken = false;
const KEY = "sk-of-the-owner";

before(async () => {
  server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => { body += c; });
    req.on("end", () => {
      requests.push({ asked: JSON.parse(body), key: req.headers.authorization });
      if (broken) { res.statusCode = 401; return res.end(JSON.stringify({ error: { message: `Incorrect API key provided: ${KEY}` } })); }
      res.setHeader("content-type", "text/event-stream");
      const chunk = (more: any) => `data: ${JSON.stringify({ id: "x", object: "chat.completion.chunk", choices: [], ...more })}\n\n`;
      return res.end(`${chunk({ choices: [{ index: 0, delta: { role: "assistant", content: "Listo." }, finish_reason: null }] })}${chunk({ usage })}data: [DONE]\n\n`);
    });
  });
  await new Promise<void>((r) => { server.listen(0, "127.0.0.1", r); });
  const base_url = `http://127.0.0.1:${(server.address() as any).port}/v1`;
  owner = await bootTestTenant();
  shop = await bootTestTenant({ name: `__loopar_test_${process.pid}_shop__` });
  await tenant.saveTenant({ name: owner.name, controlPlane: true });
  await owner.run(async () => {
    await (await loopar.newDocument("AI Provider", { name: "Fake", base_url, api_key: KEY })).save();
    await (await loopar.newDocument("AI Model", { name: "Quick", model_id: "quick", ai_provider: "Fake" })).save();
    const ai = await loopar.getDocument("AI");
    Object.assign(ai, { help_model: "Quick" });
    await ai.save();
  });
  await shop.run(async () => {
    loopar.auth.user = () => "Administrator";
    Controller = await fileManage.importClass(path.join(loopar.getRef("AI Conversation").__ROOT__, "ai-conversation-controller"));
  });
});
after(async () => { server?.close(); await shop?.teardown(); await owner?.teardown(); });
beforeEach(() => { requests = []; broken = false; usage = { prompt_tokens: 100_000, completion_tokens: 1000, prompt_tokens_details: { cached_tokens: 60_000 } }; });

const ask = (what: string, data: any = {}) => shop.run(async () => {
  const body = { do: what, ...data };
  const r = await new Controller({ document: "AI Conversation", action: "ask", method: "POST", query: {}, body, data: body }).actionAsk();
  if (r.job && what !== "open") while (["queued", "running"].includes(getJob(r.job.id).state)) await new Promise((ok) => { setTimeout(ok, 10); });
  return r;
});
const lend = (limits: any) => tenant.saveTenant({ name: shop.name, ai: { tenant: owner.name }, limits });
const prices = (values: any) => owner.run(async () => { const m = await loopar.getDocument("AI Model", "Quick"); Object.assign(m, values); await m.save(); });
const allowances = () => owner.run(() => loopar.db.getAll("AI Allowance", ["name", "workspace", "period", "questions", "input_tokens", "cached_tokens", "output_tokens", "spent_micros", "spent", "included", "percent"]));
const forget = () => owner.run(() => loopar.db.qx()("AI Allowance").del());

test("the cost is what each kind of token costs", () => {
  assert.equal(microsOf({ input: 1_000_000, output: 0 }, { input: 0.25, output: 2, cached: 0.025 }), 250_000);
  assert.equal(microsOf({ input: 100_000, cached: 60_000, output: 1000 }, { input: 1, output: 5, cached: 0.1 }), 40_000 + 6_000 + 5_000);
});

test("nothing is lent without an amount, without prices, or by who isn't a control plane", async () => {
  assert.equal((await ask("mine")).model, null);
  await lend({ ai_cents: 100 });
  assert.equal((await ask("mine")).included, null, "a model without prices can't be measured");
  await prices({ input_price: 1, output_price: 5, cached_price: 0.1 });
  assert.equal((await ask("mine")).included.percent, 0);
  await tenant.saveTenant({ name: owner.name, controlPlane: false });
  assert.equal((await ask("mine")).included, null);
  await tenant.saveTenant({ name: owner.name, controlPlane: true });
  await assert.rejects(shop.run(async () => { const { assist } = await import("../../apps/loopar/modules/ai/assistant.ts"); return assist({ messages: [{ role: "user", content: "x" }] } as any); }), /select an AI Model/, "building isn't included");
});

test("it answers with the owner's key, and what it spent is written down where the workspace can't reach", async () => {
  await lend({ ai_cents: 100 });
  const before = await ask("mine");
  assert.deepEqual(before.model, { name: "", provider: "Fake", included: true });
  const { name } = await ask("say", { content: "Hola" });
  assert.equal(requests[0].asked.model, "quick");
  assert.equal(requests[0].key, `Bearer ${KEY}`);
  const [row] = await allowances();
  assert.equal(row.workspace, shop.name);
  assert.deepEqual([row.questions, Number(row.spent_micros), Number(row.spent), Number(row.included), row.percent].map(Number), [1, 51_000, 0.051, 1, 5]);
  assert.deepEqual([row.input_tokens, row.cached_tokens, row.output_tokens].map(Number), [100_000, 60_000, 1000]);

  const open = await ask("open", { name });
  assert.equal(open.included.percent, 5);
  assert.equal(open.conversation.messages.at(-1).content, "Listo.");
  const told = JSON.stringify([before, open, await ask("mine")]);
  for (const secret of [KEY, "Quick", "quick", "51000", owner.name]) assert.ok(!told.includes(secret), `the workspace isn't told ${secret}`);
  await shop.run(async () => {
    assert.equal((await loopar.db.getAll("AI Provider", ["name"])).length, 0);
    assert.equal((await loopar.db.getAll("AI Allowance", ["name"])).length, 0);
  });
});

test("after a few questions it says how many more, and at the end no other one starts", async () => {
  await forget();
  await lend({ ai_cents: 30 });
  for (let i = 0; i < 5; i++) await ask("say", { content: `Pregunta ${i}` });
  const near = (await ask("mine")).included;
  assert.equal(near.percent, 85);
  assert.equal(near.more, 0);
  assert.match(near.renews, /^\d{4}-\d\d-01$/);
  // The one that crosses the limit is answered.
  const { name } = await ask("say", { content: "Otra" });
  const { conversation, included } = await ask("open", { name });
  assert.equal(conversation.messages.at(-1).content, "Listo.");
  assert.deepEqual([included.percent, included.spent], [100, true]);
  requests = [];
  await assert.rejects(ask("say", { content: "Y otra" }), (e: any) => e.code === 429 && /this month/.test(e.message));
  await assert.rejects(ask("say", { name, content: "Y otra" }), /this month/);
  assert.equal(requests.length, 0);
  // A bigger plan is enough to go on.
  await lend({ ai_cents: 100 });
  await ask("say", { name, content: "Y otra" });
  assert.equal(requests.length, 1);
});

test("many answers at once can't go far beyond the limit", async () => {
  await forget();
  await lend({ ai_cents: 1 });
  const all = await Promise.allSettled(Array.from({ length: 3 }, (_, i) => ask("say", { content: `A la vez ${i}` })));
  assert.ok(all.some((r) => r.status === "fulfilled"));
  const [row] = await allowances();
  assert.equal(Number(row.spent_micros) % 51_000, 0, "each one is added once");
  requests = [];
  const { INCLUDED } = await import("../../apps/loopar/modules/ai/ai-included.ts");
  if (Number(row.spent_micros) < 60_000) await owner.run(() => loopar.db.qx()("AI Allowance").update({ spent_micros: 60_000 }));
  await assert.rejects(shop.run(async () => (await loopar.getDocument("AI") as any).chat({ messages: [], tools: [], model: INCLUDED })), /this month/);
  assert.equal(requests.length, 0);
});

test("a trial is given once, and the plan comes before it", async () => {
  await forget();
  await lend({ ai_trial_cents: 10 });
  assert.deepEqual(await includedAI(shop.name), { provider: "Fake", percent: 0, spent: false, trial: true, renews: null, more: null });
  await ask("say", { content: "Uno" });
  await ask("say", { content: "Dos" });
  await assert.rejects(ask("say", { content: "Tres" }), /could try/);
  await lend({ ai_trial_cents: 10, ai_cents: 500 });
  assert.deepEqual([(await includedAI(shop.name)).trial, (await includedAI(shop.name)).percent], [false, 0]);
  await lend({ ai_trial_cents: 10 });
  assert.equal((await includedAI(shop.name)).spent, true, "leaving the plan doesn't give it again");
});

test("what the provider says of the key stays with its owner", async () => {
  await lend({ ai_cents: 500 });
  broken = true;
  const { name } = await ask("say", { content: "Hola" });
  const said = (await ask("open", { name })).conversation.messages.at(-1);
  assert.equal(said.error, true);
  assert.match(said.content, /can't answer right now/);
});

test("a model of its own comes first, without this limit", async () => {
  await lend({ ai_cents: 500 });
  const before = JSON.stringify(await allowances());
  const base_url = `http://127.0.0.1:${(server.address() as any).port}/v1`;
  await shop.run(async () => {
    await (await loopar.newDocument("AI Provider", { name: "Mine", base_url, api_key: "own" })).save();
    await (await loopar.newDocument("AI Model", { name: "My Model", model_id: "mine", ai_provider: "Mine" })).save();
    const ai = await loopar.getDocument("AI");
    Object.assign(ai, { ai_model: "My Model" });
    await ai.save();
  });
  const mine = await ask("mine");
  assert.deepEqual([mine.model.name, mine.included], ["My Model", null]);
  await ask("say", { content: "Hola" });
  assert.equal(requests[0].key, "Bearer own");
  assert.equal(JSON.stringify(await allowances()), before);
});
