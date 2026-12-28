import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import path from "node:path";
import { loopar, fileManage, PermissionManager } from "loopar";
import { getJob } from "loopar/core/jobs/jobs";
import { bootTestTenant } from "loopar/testing";

/*
 * Reports and help with the assistant (modules/ai/report-helper.ts), for a
 * person with the role "Assistant User" and access to some of the data.
 */
let t, Controller, server: http.Server;
let answers: any[] = [];
let requests: any[] = [];
let user = "ana";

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
  const usage = `data: ${JSON.stringify({ id: "x", object: "chat.completion.chunk", choices: [], usage: { prompt_tokens: 100, completion_tokens: 7 } })}\n\n`;
  return `${deltas.map((delta) => `data: ${JSON.stringify({ id: "x", object: "chat.completion.chunk", choices: [{ index: 0, delta, finish_reason: null }] })}\n\n`).join("")}${usage}data: [DONE]\n\n`;
};

/** The tool is of a topic it hadn't read: it was given now, and the model calls it once more. */
const again = (asked: any) => /that you hadn't read/.test(String(asked.messages.at(-1).content));
let lastAnswer: any = null;
before(async () => {
  server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => { body += c; });
    req.on("end", () => {
      const asked = JSON.parse(body);
      requests.push(asked);
      if (asked.model === "strict" && asked.stream_options) { res.statusCode = 400; return res.end(JSON.stringify({ error: { message: "Unknown parameter: stream_options" } })); }
      res.setHeader("content-type", "text/event-stream");
      lastAnswer = again(asked) ? lastAnswer : answers.shift() ?? { content: "Listo." };
      return res.end(streamed(lastAnswer));
    });
  });
  await new Promise<void>((r) => { server.listen(0, "127.0.0.1", r); });
  const { port } = server.address() as any;
  t = await bootTestTenant({
    entities: {
      "Probe Client": { title_fields: "title", fields: [{ name: "title" }, { name: "city" }] },
      "Probe Secret": { fields: [{ name: "salary", format: "currency" }] },
      "Probe Order Line": { is_child: 1, fields: [{ name: "article" }, { name: "amount", format: "currency" }] },
      "Probe Order": {
        fields: [
          { name: "client", element: "connection", options: "Probe Client" }, { name: "order_date", element: "date", description: "The day it was asked for" },
          { name: "status", element: "select", options: "Open\nPaid" }, { name: "secret", element: "connection", options: "Probe Secret" },
          { name: "lines", element: "form_table", options: "Probe Order Line" },
        ],
        files: { "client/probe-order-form.tsx": `import { __ } from "loopar";\nconst API = "/internal/secret-path";\nexport default function F() { return <button title={__("Cancel this order")}>{__("Cancel")}</button>; }\n` },
      },
    },
  });
  await t.run(async () => {
    loopar.auth.user = () => user;
    user = "Administrator";
    Controller = await fileManage.importClass(path.join(loopar.getRef("AI Conversation").__ROOT__, "ai-conversation-controller"));
    await (await loopar.newDocument("AI Provider", { name: "Fake", base_url: `http://127.0.0.1:${port}/v1`, api_key: "k" })).save();
    await (await loopar.newDocument("AI Model", { name: "Fake Model", model_id: "fake", ai_provider: "Fake" })).save();
    await (await loopar.newDocument("AI Model", { name: "Cheap", model_id: "strict", ai_provider: "Fake" })).save();
    const ai = await loopar.getDocument("AI");
    Object.assign(ai, { ai_model: "Fake Model", daily_questions: 0 });
    await ai.save();
    for (const name of ["ana", "leo"]) {
      await (await loopar.newDocument("User", { name, email: `${name}@example.com`, first_name: name })).save();
      await loopar.db.insertRow("User Role", { name: `ur-${name}`, user: name, role: "Assistant User" });
      for (const document of ["Probe Client", "Probe Order"]) await loopar.db.insertRow("Permission", { name: `p-${name}-${document}`, relation: "User", relation_name: name, document, action: "list", deny: 0, scope: "all" });
      await PermissionManager.ensureLoaded(name);
    }
    await (await loopar.newDocument("Probe Client", { name: "c1", title: "Ana Confidential", city: "Cuzco" })).save();
    await (await loopar.newDocument("Probe Order", { name: "o1", client: "c1", order_date: "2026-01-10", status: "Paid", lines: [{ article: "Oak", amount: 4321 }] })).save();
  });
});
after(async () => { server?.close(); await t?.teardown(); });
beforeEach(() => { answers = []; requests = []; user = "ana"; });

const ask = async (what: string, data: any = {}) => {
  const body = { do: what, ...data };
  const c = new Controller({ document: "AI Conversation", action: "ask", method: "POST", query: {}, body, data: body });
  const r = await c.actionAsk();
  if (r.job && what !== "open") while (["queued", "running"].includes(getJob(r.job.id).state)) await new Promise((ok) => { setTimeout(ok, 10); });
  return r;
};
const last = async (name: string) => (await ask("open", { name })).conversation.messages.at(-1);
let n = 0;
const uses = (name: string, args: any = {}) => ({ tool_calls: [{ id: `call${++n}`, type: "function", function: { name, arguments: JSON.stringify(args) } }] });
const told = () => requests.at(-1).messages.filter((m) => m.role === "tool").map((m) => JSON.parse(m.content)).filter((r) => !r.topics);
const sales = { title: "Ventas por artículo", entity: "Probe Order Line", of: "Probe Order", groups: [{ field: "article" }], values: [{ key: "sales", label: "Ventas", fn: "sum", field: "amount" }] };
const propose = (more = {}, report = {}) => uses("propose_reports", { summary: "Lo vendido por artículo.", reports: [{ ...sales, ...report }], ...more });

test("the role gives the assistant of help, and nothing of what builds", () => t.run(async () => {
  const can = (document, action) => PermissionManager.can(document, action, "ana");
  assert.ok(can("AI Conversation", "ask"));
  for (const action of ["say", "build", "source", "mine", "list"]) assert.ok(!can("AI Conversation", action), action);
  assert.deepEqual([can("Data Report", "create"), PermissionManager.scope("Data Report", "update", "ana"), can("Dashboard", "create"), can("Entity", "list")], [true, "own", true, false]);
}));

test("it is only told of what the person can see, never a record or a figure", () => t.run(async () => {
  answers = [uses("list_data"), uses("read_data", { entity: "Probe Order" }), uses("read_data", { entity: "Probe Secret" }), uses("try_report", { ...sales, groups: [{ field: "parent.client" }] }), uses("read_code", { entity: "Probe Order" }), { content: "Hay pedidos." }];
  await ask("say", { content: "¿qué hay?" });
  const [data, order, secret, tried, code] = told();
  const names = Object.values(data.modules).flat().map((e: any) => e.entity).sort();
  assert.deepEqual(names.filter((x) => x.startsWith("Probe")), ["Probe Client", "Probe Order", "Probe Order Line"]);
  assert.ok(!names.includes("User"));
  assert.deepEqual(order.fields.find((f) => f.field === "status").values, { Open: "Open", Paid: "Paid" });
  assert.deepEqual(order.its_rows_are_in, ["Probe Order Line"]);
  assert.match(secret.error, /can see/);
  assert.deepEqual([tried.ok, tried.rows], [true, 1]);
  assert.match(code.error, /no tool/);
  const everything = JSON.stringify(requests);
  assert.equal(everything.match(/.{60}(4321|Confidential|"c1"|Cuzco).{40}/)?.[0], undefined);
}));

test("how something is done: the texts of its screens, not their code", () => t.run(async () => {
  answers = [uses("how_it_works", { name: "Probe Order" }), uses("how_it_works", { name: "User" })];
  await ask("say", { content: "¿cómo cancelo un pedido?", open: "Probe Order" });
  const [order, users] = told();
  assert.deepEqual(order.texts_of_its_screens, ["Cancel this order", "Cancel"]);
  assert.equal(order.fields.find((f) => f.help)?.help, "The day it was asked for");
  assert.deepEqual([order.link, order.the_user_can], ["/desk/Probe Order/list", []]);
  assert.match(users.error, /can open/);
  assert.ok(!JSON.stringify(requests).includes("secret-path"));
  assert.match(requests[0].messages[0].content, /has "Probe Order" open/);
}));

let conversation: string;
let saved: any;
test("a report is seen first, saved after, and read as each one may", () => t.run(async () => {
  answers = [propose({}, { groups: [{ field: "nope" }] }), propose({}, { entity: "Probe Order", of: undefined, groups: [{ field: "secret.salary" }], values: [{ key: "n", fn: "count" }] }), propose()];
  ({ name: conversation } = await ask("say", { content: "ventas por artículo" }));
  const [wrong, hidden] = told();
  assert.match(wrong.problems[0], /no field "nope"/);
  assert.match(hidden.problems[0], /can't see Probe Secret/);
  const m = await last(conversation);
  assert.equal(m.content, "Lo vendido por artículo.");
  assert.equal(m.proposal.reports[0].title, "Ventas por artículo");
  const figures = await ask("preview", { name: conversation, message: m.id, index: 0 });
  assert.deepEqual([figures.rows[0].keys, figures.rows[0].values], [["Oak"], { sales: 4321 }]);
  assert.equal((await loopar.db.getAll("Data Report", ["name"])).length, 0);

  ({ saved } = await ask("save", { name: conversation, message: m.id }));
  const report = await loopar.getDocument("Data Report", saved.reports[0].name) as any;
  assert.deepEqual([report.title, report.entity], ["Ventas por artículo", "Probe Order"]);
  await assert.rejects(async () => ask("save", { name: conversation, message: m.id }), /already/);

  const data = await fileManage.importClass(path.join(loopar.getRef("Data Report").__ROOT__, "data-report-controller"));
  const read = (query) => new data({ document: "Data Report", action: "data", query, data: query }).actionData();
  assert.equal((await read({ name: report.name })).rows[0].values.sales, 4321);
  user = "nobody";
  assert.deepEqual((await read({ name: report.name })).denied, ["Probe Order"]);
}));

test("a saved report is changed by who made it; another gets a new one", () => t.run(async () => {
  const { name } = saved.reports[0];
  user = "leo";
  answers = [uses("read_report", { name }), propose({}, { update: name })];
  await ask("say", { content: "cámbialo", report: name });
  const [read, mine] = told();
  assert.deepEqual([read.title, read.the_user_can_change_it], ["Ventas por artículo", false]);
  assert.match(mine.problems[0], /somebody else/);

  user = "ana";
  answers = [propose({}, { update: name, title: "Ventas", chart: "donut" })];
  const r = await ask("say", { name: conversation, content: "en dona" });
  await ask("save", { name: r.name, message: (await last(r.name)).id });
  const report = await loopar.getDocument("Data Report", name) as any;
  assert.deepEqual([report.title, JSON.parse(report.definition).chart], ["Ventas", "donut"]);
  assert.equal((await loopar.db.getAll("Data Report", ["name"])).length, 1);
}));

test("a dashboard of reports, and one more added to it; what is discarded isn't saved", () => t.run(async () => {
  const module = loopar.getRef("Probe Order").__MODULE__;
  const dashboard = { name: "Ventas de prueba", action: "create", module };
  answers = [uses("propose_reports", { summary: "x", dashboard: { ...dashboard, module: "nope" }, reports: [sales] }), uses("propose_reports", { summary: "x", dashboard, reports: [{ ...sales, width: "full" }, { ...sales, title: "B", width: "half" }, { ...sales, title: "C", groups: [], width: "half" }] })];
  const a = await ask("say", { content: "un tablero" });
  assert.match(told()[0].problems[0], /module "nope"/);
  await ask("save", { name: a.name, message: (await last(a.name)).id });
  const design = async () => { const d = (await loopar.db.getAll("Dashboard", ["doc_structure"], { name: "Ventas de prueba" }))[0].doc_structure; return typeof d === "string" ? JSON.parse(d) : d; };
  const cards = (rows) => rows.map((r) => r.elements.flatMap((c) => c.elements.map((e) => [e.element, e.data.label, e.data.show])));
  assert.deepEqual(cards(await design()), [[["report_card", "Ventas por artículo", "chart"]], [["report_card", "B", "chart"], ["report_card", "C", "figures"]]]);

  answers = [propose({ dashboard: { name: "Ventas de prueba", action: "add" } }, { title: "D" })];
  const b = await ask("say", { content: "añade otro" });
  await ask("save", { name: b.name, message: (await last(b.name)).id });
  assert.equal((await design()).length, 3);

  const before = (await loopar.db.getAll("Data Report", ["name"])).length;
  answers = [propose(), { content: "Vale." }];
  const c = await ask("say", { content: "otro" });
  const { id } = await last(c.name);
  await ask("discard", { name: c.name, message: id });
  await assert.rejects(async () => ask("save", { name: c.name, message: id }), /discarded/);
  assert.equal((await loopar.db.getAll("Data Report", ["name"])).length, before);
  await ask("say", { name: c.name, content: "gracias" });
  assert.match(requests.at(-1).messages.at(-1).content, /didn't want/);
}));

test("the two kinds don't mix, nor two people", () => t.run(async () => {
  assert.ok((await ask("mine")).conversations.some((c) => c.name === conversation));
  user = "leo";
  await assert.rejects(async () => ask("open", { name: conversation }), /doesn't exist/);
  user = "ana";
  const build = new Controller({ document: "AI Conversation", action: "open", query: { name: conversation }, data: {} });
  await assert.rejects(async () => build.actionOpen(), /doesn't exist/);
  await assert.rejects(async () => ask("constructor"), /doesn't do that/);
}));

test("a proposal written as text is asked for again, and never read as its own words", () => t.run(async () => {
  const as = { content: 'Lo cambié.\n\n[What I proposed: {"reports":[{"title":"x"}]}]' };
  answers = [propose(), as, propose({}, { chart: "donut" })];
  const { name } = await ask("say", { content: "ventas" });
  await ask("say", { name, content: "en dona" });
  assert.equal((await last(name)).proposal.reports[0].definition.chart, "donut");
  assert.match(requests.at(-1).messages.at(-1).content, /Call propose_reports/);
  const [, , said, asked] = requests.at(-1).messages;
  assert.ok(!said.content.includes("propose"));
  assert.match(asked.content, /Note of the application[\s\S]*en dona$/);

  // It insists: what is shown is only its words.
  answers = [as, as, as];
  await ask("say", { name, content: "otra vez" });
  assert.equal((await last(name)).content, "Lo cambié.");
}));

test("what is being looked at is kept in the report, by who may change it", () => t.run(async () => {
  const data = await fileManage.importClass(path.join(loopar.getRef("Data Report").__ROOT__, "data-report-controller"));
  const keep = (body) => new data({ document: "Data Report", action: "keep", method: "POST", query: {}, body, data: body }).actionKeep();
  const name = saved.reports[0].name;
  await keep({ name, chart: "line" });
  assert.equal(JSON.parse((await loopar.getDocument("Data Report", name) as any).definition).chart, "line");
  user = "leo";
  await assert.rejects(async () => keep({ name, chart: "bar" }), /can't change/);
  user = "ana";
  await assert.rejects(async () => keep({ name, chart: "pie3d" }), /chart is one of/);
}));

test("who sets the AI up chooses the model here too; who only asks doesn't", () => t.run(async () => {
  assert.deepEqual((await ask("mine")).models, []);
  await ask("say", { content: "hola", model: "Cheap" });
  assert.equal(requests.at(-1).model, "fake");

  user = "Administrator";
  assert.deepEqual((await ask("mine")).models.map((m) => m.name).sort(), ["Cheap", "Fake Model"]);
  const { name } = await ask("say", { content: "hola", model: "Cheap" });
  assert.equal(requests.at(-1).model, "strict");
  // It is the conversation's from then on.
  await ask("say", { name, content: "otra", model: "Fake Model" });
  assert.equal(requests.at(-1).model, "strict");
  await assert.rejects(async () => ask("say", { content: "hola", model: "Nobody" }), /can't be used/);
}));

test("each day has its questions; the cheaper model answers, and what is used is counted", () => t.run(async () => {
  const ai = await loopar.getDocument("AI") as any;
  user = "Administrator";
  Object.assign(ai, { help_model: "Cheap", daily_questions: 2 });
  await ai.save();
  user = "leo2";
  await loopar.db.insertRow("User", { name: "leo2", email: "leo2@example.com" }).catch(() => {});
  assert.deepEqual((await ask("mine")).left, { limit: 2, left: 2 });
  const { name } = await ask("say", { content: "uno" });
  // A provider that can't count is asked again without it.
  assert.deepEqual(requests.map((r) => [r.model, !!r.stream_options]), [["strict", true], ["strict", false]]);
  await ask("say", { name, content: "dos" });
  await ask("remove", { name });
  await assert.rejects(async () => ask("say", { content: "tres" }), /used your 2 questions/);
  const [used] = await loopar.db.getAll("AI Usage", ["questions", "input_tokens", "output_tokens", "kind"], { owner_user: "leo2" });
  assert.deepEqual([Number(used.questions), Number(used.input_tokens), Number(used.output_tokens), used.kind], [2, 200, 14, "help"]);
}));

test("when nothing matches, what it means was said beforehand, and the model isn't told of it later", () => t.run(async () => {
  const ai = await loopar.getDocument("AI") as any; ai.daily_questions = 0; await ai.save();
  answers = [propose({}, { if_none: "No vendiste nada.", filters: { "article": "no such thing" } })];
  const { name } = await ask("say", { content: "¿qué vendí?" });
  const m = (await ask("open", { name })).conversation.messages.at(-1);
  assert.deepEqual([m.proposal.reports[0].if_none, m.proposal.reports[0].none], ["No vendiste nada.", true]);
  requests.length = 0;
  answers = [propose({}, { if_none: "No vendiste nada." })];
  await ask("say", { name, content: "todo" });
  assert.ok(!/"none":true/.test(JSON.stringify(requests[0].messages).replaceAll("\\", "")));
  assert.equal((await ask("open", { name })).conversation.messages.at(-1).proposal.reports[0].none, undefined);
}));
