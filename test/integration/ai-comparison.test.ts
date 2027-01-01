import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { loopar, tenant, requestContext, PermissionManager } from "loopar";
import { getJob } from "loopar/core/jobs/jobs";
import { bootTestTenant } from "loopar/testing";

/* The same questions to several AI models, graded by their figures (modules/ai/model-comparison.ts). */
let t, compare, server: http.Server;
/** What each model answers, by its id: a function of the last thing said, or the status of an error. */
let models: Record<string, any> = {};

const chunk = (delta: any, usage?: any) => `data: ${JSON.stringify({ id: "x", object: "chat.completion.chunk", choices: usage ? [] : [{ index: 0, delta, finish_reason: null }], ...(usage ? { usage } : {}) })}\n\n`;
const RIGHT = { entity: "Probe Bill", filters: { status: "Paid" }, period: { field: "bill_date", range: "this_year" }, values: [{ key: "sales", fn: "sum", field: "total" }], groups: [{ field: "client" }] };
const propose = (report: any) => ({ tool_calls: [{ index: 0, id: "c1", type: "function", function: { name: "propose_reports", arguments: JSON.stringify({ summary: "Ahí está.", reports: [{ title: "R", ...report }] }) } }] });

const QUESTIONS = `import { __ } from "loopar";
export default () => [
  { id: "by-client", ask: "Paid by client this year", report: ${JSON.stringify(RIGHT)} },
  { id: "donut", ask: ["Paid by client this year", "as a donut"], chart: true, report: ${JSON.stringify({ ...RIGHT, chart: "donut" })} },
  { id: "words", ask: __("How do I return it?"), mentions: [__("return"), __("reason|why")] },
  { id: "nothing", ask: "Drafts?", report: ${JSON.stringify({ ...RIGHT, filters: { status: "Draft" } })} },
  { id: "broken", ask: "x", report: { entity: "Nothing" } },
];\n`;

before(async () => {
  server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => { body += c; });
    req.on("end", () => {
      const asked = JSON.parse(body);
      const how = models[asked.model];
      if (typeof how === "number") { res.statusCode = how; return res.end(JSON.stringify({ error: { message: "Invalid key" } })); }
      const said = asked.messages.filter((m) => m.role === "user").at(-1).content;
      res.setHeader("content-type", "text/event-stream");
      return res.end(`${chunk({ role: "assistant", ...how(said) })}${chunk(null, { prompt_tokens: 1000, completion_tokens: 10, prompt_tokens_details: { cached_tokens: 400 } })}data: [DONE]\n\n`);
    });
  });
  await new Promise<void>((r) => { server.listen(0, "127.0.0.1", r); });
  const { port } = server.address() as any;
  t = await bootTestTenant({
    entities: {
      "Probe Bill": { fields: [
        { name: "client" }, { name: "bill_date", element: "date" }, { name: "total", format: "decimal" },
        { name: "status", element: "select", options: "Draft\nPaid\nCancelled" }, { name: "returned", element: "switch" },
      ] },
    },
    appFiles: { "ai-questions.ts": QUESTIONS, "translations/es.json": JSON.stringify({ "How do I return it?": "¿Cómo lo devuelvo?", return: "devolver|devuelv", "reason|why": "motivo" }) },
  });
  await t.run(async () => {
    loopar.auth.user = () => "Administrator";
    compare = await import("../../apps/loopar/modules/ai/model-comparison.ts");
    await (await loopar.newDocument("AI Provider", { name: "Fake", base_url: `http://127.0.0.1:${port}/v1`, api_key: "k" })).save();
    await (await loopar.newDocument("AI Model", { name: "Good", model_id: "good", ai_provider: "Fake", input_price: 1, output_price: 2 })).save();
    await (await loopar.newDocument("AI Model", { name: "Bad", model_id: "bad", ai_provider: "Fake" })).save();
    await (await loopar.newDocument("AI Provider", { name: "No key", api_key: "x" })).save();
    await loopar.db.qx()("AI Provider").where({ name: "No key" }).update({ api_key: "" });
    await (await loopar.newDocument("AI Model", { name: "Keyless", ai_provider: "No key" })).save();
    // Not UTC: on the evening of a December 31 it is already next year there.
    const day = loopar.dateUtils.getDateTime(new Date(), "DB").slice(0, 10);
    // By chance, what was cancelled this year doesn't show: only the filter tells.
    for (const [client, bill_date, total, status] of [["Ana", day, 100, "Paid"], ["Leo", day, 50, "Paid"], ["Ana", "2020-05-05", 70, "Cancelled"], ["Ana", "2020-05-06", 30, "Paid"]]) await (await loopar.newDocument("Probe Bill", { name: `${client} ${bill_date}`, client, bill_date, total, status })).save();
  });
});
after(async () => { server?.close(); await t?.teardown(); });
beforeEach(() => { models = {}; });

const grade = (report: any, question: any = { report: RIGHT }) => compare.gradeReport(question, { chart: "bar", groups: [], ...report });

test("an answer is right by its figures, not by how it is written", () => t.run(async () => {
  assert.equal(await grade(RIGHT), null);
  // Other keys, other operators, more columns, another order, up to the end of the year.
  const year = new Date().getFullYear();
  assert.equal(await grade({
    ...RIGHT, filters: { "status.nin": ["Draft", "Cancelled"] }, period: { field: "bill_date", range: "custom", from: `${year}-01-01`, to: `${year}-12-31` },
    values: [{ key: "n", fn: "count" }, { key: "monto", fn: "sum", field: "total" }], sort: { by: "client", dir: "asc" },
  }), null);
}));

test("it says why an answer is wrong", () => t.run(async () => {
  assert.match((await grade({ ...RIGHT, filters: undefined }))!, /By status, it also counts: Draft, Cancelled/i);
  assert.match((await grade({ ...RIGHT, filters: { status: "Paid", returned: true } }))!, /By returned, it leaves out/i);
  assert.match((await grade({ ...RIGHT, period: { field: "bill_date", range: "last_year" } }))!, /other days/);
  assert.match((await grade({ ...RIGHT, period: { field: "bill_date", range: "all" } }))!, /other days/);
  assert.match((await grade({ ...RIGHT, values: [{ key: "n", fn: "count" }] }))!, /figures are others/);
  assert.match((await grade({ ...RIGHT, limit: 1 }))!, /figures are others/);
  assert.match((await grade(RIGHT, { report: { ...RIGHT, period: { ...RIGHT.period, compare: "previous" } } }))!, /compare/);
  assert.match((await grade(RIGHT, { report: { ...RIGHT, chart: "donut" }, chart: true }))!, /chart/);
}));

test("without records, what it asks for is compared", () => t.run(async () => {
  const empty = { ...RIGHT, filters: { status: "Draft" } };
  assert.equal(await grade(empty, { report: empty }), null);
  assert.match((await grade({ ...empty, values: [{ key: "n", fn: "count" }] }, { report: empty }))!, /something else/);
}));

const run = async (chosen: string[]) => {
  const { name, job } = await compare.start({ models: chosen });
  while (["queued", "running"].includes(getJob(job.id).state)) await new Promise((ok) => { setTimeout(ok, 10); });
  return compare.show(name);
};

test("each model answers the same, and the grades are kept", () => t.run(async () => {
  const { models: usable, questions } = await compare.options();
  assert.deepEqual(usable.map((m) => m.name).sort(), ["Bad", "Good"]);
  assert.deepEqual(questions.map((q) => q.id.split("/")[1]), ["by-client", "donut", "words", "nothing"]);

  models.good = (said: string) => (/return/.test(said) ? { content: "Press **Return** and write the reason." } : propose(/donut/.test(said) ? { ...RIGHT, chart: "donut" } : RIGHT));
  models.bad = () => ({ content: "No sé." });
  const { state, results } = await run(["Good", "Bad"]);
  assert.equal(state, "completed");
  const [good, bad] = ["Good", "Bad"].map((n) => results.models.find((m) => m.model === n));
  assert.deepEqual(good.graded.map((g) => g.ok), [true, true, true]);
  assert.deepEqual(bad.graded.map((g) => g.ok), [false, false, false]);
  assert.deepEqual(good.price, { input: 1, output: 2, cached: 1 });
  assert.deepEqual(results.skipped, ["Drafts?"]);
  // Two things said: both are paid.
  assert.deepEqual([good.graded[1].input, good.graded[1].cached], [3000, 1200]);
  const [row] = await loopar.db.getAll("AI Comparison", ["summary", "state"], {});
  assert.match(row.summary, /Good 3\/3/);
}));

test("a model that can't be asked isn't insisted on, and doesn't count as wrong", () => t.run(async () => {
  models.good = 401;
  const { results: { models: [m] } } = await run(["Good"]);
  assert.equal(m.graded.length, 2);
  assert.ok(m.graded.every((g) => g.failed));
  assert.match(m.stopped, /Invalid key/);
  await assert.rejects(async () => compare.start({ models: ["Keyless"] }), /at least one model/);
}));

test("the questions are asked, and their words looked for, in the language chosen", () => t.run(async () => {
  const words = (o) => o.questions.find((q) => q.words).ask;
  const [english, spanish, regional, other] = [await compare.options("en"), await compare.options("es"), await compare.options("es-HN"), await compare.options("fr")];
  // Only those with questions of their own.
  assert.deepEqual(english.languages, ["en", "es"]);
  assert.deepEqual([words(english), words(spanish)], ["How do I return it?", "¿Cómo lo devuelvo?"]);
  assert.deepEqual([regional.language, other.language], ["es", "en"]);

  const heard: string[] = [];
  models.good = (said: string) => { heard.push(said); return { content: "Para devolverlo, escribe el motivo." }; };
  const ids = [spanish.questions.find((q) => q.words).id];
  const ask = async (language: string) => {
    const { name, job } = await compare.start({ models: ["Good"], questions: ids, language });
    while (["queued", "running"].includes(getJob(job.id).state)) await new Promise((ok) => { setTimeout(ok, 10); });
    return compare.show(name);
  };
  const [es, en] = [await ask("es"), await ask("en")];
  assert.deepEqual(heard, ["¿Cómo lo devuelvo?", "How do I return it?"]);
  assert.deepEqual([es, en].map((c) => [c.results.language, c.results.models[0].graded[0].ok]), [["es", true], ["en", false]]);
  assert.match(es.title, /Good \(Español\)/);
}));

test("a word is found however its apostrophe and accents are written", () => {
  assert.equal(compare.gradeWords(["I can't|unable to", "devolución"], "I can\u2019t. Devolucion"), null);
  assert.equal(compare.gradeWords(["I can't|unable to"], "I'm unable to do it"), null);
  assert.match(compare.gradeWords(["refund|reimburs"], "Done")!, /refund\./);
});

test("in a workspace run for a customer nobody sees or opens it, the Administrator included", async () => {
  const { default: Controller } = await import("../../apps/loopar/modules/ai/entities/ai-comparison/ai-comparison-controller.ts");
  const { default: Workspace } = await import("../../packages/loopar/core/controller/workspace-controller.ts");
  const NAME = "AI Comparison";
  const open = (action: string) => t.run(async () => new Controller({ document: NAME, action, method: "GET", req: {} } as any).isAuthorized({ name: "Administrator" } as any));
  const shown = () => t.run(async () => ({
    menu: (await Workspace.sidebarData("Administrator", new Set())).some((app) => app.modules.some((m) => m.docs.some((d) => d.name === NAME))),
    search: Workspace.deskSearchIndex("Administrator").some((i) => i.entity === NAME),
    denied: PermissionManager.getPermissions("Administrator").denied.includes("aicomparison:list"),
    others: Workspace.deskSearchIndex("Administrator").some((i) => i.entity === "AI Model"),
  }));
  const actions = ["list", "view", "create", "update", "options", "start", "show", "stop", "job"];

  assert.deepEqual(await shown(), { menu: true, search: true, denied: false, others: true });
  for (const action of actions) assert.equal(await open(action), true, action);

  await tenant.saveTenant({ name: t.name, managedBy: { name: "Acme Cloud" } });
  assert.deepEqual(await shown(), { menu: false, search: false, denied: true, others: true });
  for (const action of actions) await assert.rejects(open(action), /not available in this workspace/, action);
  // The control plane, acting in it, does.
  assert.equal(await requestContext.run({ tenant: { name: t.name }, operator: { tenant: "cp", user: "ana" } } as any, async () => PermissionManager.can(NAME, "start", "Administrator")), true);
});
