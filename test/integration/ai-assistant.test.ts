import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { loopar, fileManage } from "loopar";
import { bootTestTenant } from "loopar/testing";
import { assertPlan, assist } from "../../apps/loopar/modules/ai/assistant.ts";
import { buildPlan, undoPlan } from "../../apps/loopar/modules/ai/plan-build.ts";

/*
 * What the assistant proposes and builds (modules/ai: assistant.ts,
 * plan-spec.ts, plan-build.ts), against a provider that answers what each
 * test tells it: the model proposes, the user approves, Loopar writes.
 */
let t, server: http.Server;
/** The provider's next answers, and the requests it got. */
let answers: any[] = [];
let requests: any[] = [];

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
      res.setHeader("content-type", "text/event-stream");
      res.end(streamed(answers.shift() ?? {}));
    });
  });
  await new Promise<void>((r) => { server.listen(0, "127.0.0.1", r); });
  const { port } = server.address() as any;

  t = await bootTestTenant({ entities: { "Probe Client": { fields: [{ name: "email" }] } } });
  await t.run(async () => {
    await (await loopar.newDocument("AI Provider", { name: "Fake", base_url: `http://127.0.0.1:${port}/v1`, api_key: "k" })).save();
    await (await loopar.newDocument("AI Model", { name: "Fake Model", model_id: "fake", ai_provider: "Fake" })).save();
    const ai = await loopar.getDocument("AI");
    ai.ai_model = "Fake Model";
    await ai.save();
  });
});
const builds: string[] = [];
after(async () => {
  server?.close();
  await t?.teardown();
  for (const id of builds) fs.rmSync(path.join(process.cwd(), "backups/assistant", id), { recursive: true, force: true });
});
beforeEach(() => { answers = []; requests = []; });

const asAdmin = async <T,>(fn: () => Promise<T>): Promise<T> => {
  const { user } = loopar.auth;
  loopar.auth.user = () => "Administrator";
  try { return await fn(); } finally { loopar.auth.user = user; }
};
const STEPS = {
  assist: (body: any) => assist(body),
  applyPlan: (body: any) => buildPlan(body.plan),
  undoPlan: (body: any) => undoPlan(body.id),
};
/** One step of the assistant, as its conversation runs it: a plan is checked before anything starts. */
const run = (action: keyof typeof STEPS, body: any) => asAdmin(async () => {
  const given = action === "applyPlan" ? { plan: await assertPlan(body.plan) } : body;
  try {
    const result: any = await STEPS[action](given);
    if (action === "applyPlan" && result.undo) builds.push(result.undo);
    return { state: "completed", result, error: null };
  } catch (e) { return { state: "failed", result: null as any, error: e.message }; }
});
let calls = 0;
const uses = (name: string, args: any = {}) => ({ reasoning_content: "hm", tool_calls: [{ id: `c${++calls}`, type: "function", function: { name, arguments: JSON.stringify(args) } }] });
const ask = (content: string, more = {}) => run("assist", { messages: [{ role: "user", content }], ...more });
const moduleOfTest = () => loopar.getRef("Probe Client").__MODULE__;
const fieldsOf = (name: string) => Object.fromEntries(
  loopar.utils.fieldList(fileManage.getStructure(loopar.getRef(name))).filter((f) => f.data?.name).map((f) => [f.data.name, f]),
);

const orders = (): any => ({
  summary: "Pedidos con sus líneas",
  entities: [
    {
      action: "create", name: "Probe Order", module: moduleOfTest(), data_kind: "transaction", naming: "series", naming_series: "PO-.####", title_field: "client",
      fields: [
        { name: "client", type: "link", entity: "Probe Client", required: true, in_list: true },
        { name: "status", type: "select", options: ["Open", "Closed"], default: "Open", section: "State" },
        { name: "total", type: "currency", section: "State" },
        { name: "lines", type: "table", entity: "Probe Order Line" },
        { name: "notes", type: "long_text" },
      ],
    },
    { action: "create", name: "Probe Order Line", module: moduleOfTest(), is_child: true, fields: [{ name: "product", type: "text", in_list: true }, { name: "qty", type: "decimal" }] },
  ],
});

test("it explores, corrects what the check refuses and proposes; nothing is written", () => t.run(async () => {
  const wrong = orders();
  wrong.entities[0].fields[0].entity = "Nobody";
  answers = [uses("list_modules"), uses("read_entity", { name: "Probe Client" }), uses("propose_plan", wrong), uses("propose_plan", orders())];
  const { state, result, error } = await ask("Quiero pedidos", { entity: "Probe Client" });
  assert.equal(state, "completed", error);
  assert.equal(result.message, "Pedidos con sus líneas");
  assert.equal(result.plan.entities.length, 2);
  assert.equal(loopar.getRef("Probe Order"), null);

  assert.match(requests[0].messages[0].content, /"Probe Client" open/);
  const said = requests.at(-1).messages.filter((m) => m.role === "tool").map((m) => m.content);
  assert.match(said[0], /Probe Client/);
  assert.deepEqual(JSON.parse(said[1]).fields.find((f) => f.name === "email").type, "text");
  assert.match(said[2], /Nobody.*doesn't exist/);
  // DeepSeek refuses the next turn without the reasoning it sent.
  assert.equal(requests.at(-1).messages.find((m) => m.tool_calls).reasoning_content, "hm");
}));

test("a question comes back as a message, without a plan", () => t.run(async () => {
  answers = [{ content: "¿En qué módulo?" }];
  const { result } = await ask("Quiero pedidos");
  assert.deepEqual(result, { message: "¿En qué módulo?", topics: [] });
}));

test("a model that never gets to a plan stops", () => t.run(async () => {
  answers = Array.from({ length: 32 }, () => uses("list_modules"));
  const { state, error } = await ask("x");
  assert.equal(state, "failed");
  assert.match(error, /smaller request/);
}));

test("an approved plan is built, children first, and its records work", () => t.run(async () => {
  const { state, result, error } = await run("applyPlan", { plan: orders() });
  assert.equal(state, "completed", error);
  assert.equal(result.failed, null);
  assert.deepEqual(result.built.map((b) => b.name), ["Probe Order Line", "Probe Order"]);

  const f = fieldsOf("Probe Order");
  assert.equal(f.client.element, "connection");
  assert.equal(f.client.data.options, "Probe Client");
  assert.equal(f.total.data.format, "currency");
  assert.equal(f.name.data.hidden, 1, "a numbered record isn't asked its name");

  await (await loopar.newDocument("Probe Client", { name: "Ana" })).save();
  const doc = await loopar.newDocument("Probe Order", { client: "Ana", status: "Open", total: 12.5, lines: [{ product: "Oak", qty: 2 }] });
  await doc.save();
  assert.match(doc.name, /^PO-0001$/);
  const back = await loopar.getDocument("Probe Order", doc.name);
  assert.equal(Number(back.total), 12.5);
  assert.equal((await back.lines).length, 1);
}));

test("an existing entity gets fields next to the one named; the rest stays, data included", () => t.run(async () => {
  const before = fieldsOf("Probe Order");
  const plan = { summary: "", entities: [{ action: "edit", name: "probe order", fields: [
    { name: "due_date", type: "date", after: "total" },
    { name: "terms", type: "long_text", after: "total" },
    { name: "status", options: ["Open", "Closed", "Late"], label: "State" },
  ] }] };
  const { state, result, error } = await run("applyPlan", { plan });
  assert.equal(state, "completed", error);
  assert.equal(result.failed, null);
  const now = fieldsOf("Probe Order");
  assert.deepEqual(Object.keys(before).filter((n) => !now[n]), []);
  assert.equal(now.status.data.options, "Open\nClosed\nLate");
  assert.equal(now.status.data.default_value, "Open");
  assert.equal(now.due_date.element, "date");

  // The date in the total's column; the text, that doesn't fit there, after its row.
  const panel = fileManage.getStructure(loopar.getRef("Probe Order")).find((n) => n.element === "panel");
  assert.equal(panel.elements.at(-1).data.name, "terms");
  assert.ok(panel.elements[0].elements.some((c) => c.elements?.map((n) => n.data.name).join() === "total,due_date"));
  assert.equal(Number((await loopar.getDocument("Probe Order", "PO-0001")).total), 12.5);
}));

test("a plan can't remove, retype or reach what isn't its own", () => t.run(async () => {
  const refuse = async (entity: any, expected: RegExp) => {
    await assert.rejects(async () => run("applyPlan", { plan: { summary: "", entities: [entity] } }), (e: Error) => { assert.match(e.message, expected); return true; });
  };
  const fields = [{ name: "note", type: "text" }];
  await refuse({ action: "edit", name: "Probe Order", fields: [{ name: "total", type: "text" }] }, /type isn't changed/);
  await refuse({ action: "edit", name: "Probe Order", fields: [{ name: "status", options: ["Open"] }] }, /keep the options/);
  await refuse({ action: "create", name: "Probe Client", module: moduleOfTest(), fields }, /already exists/);
  await refuse({ action: "create", name: "Probe Thing", module: "../../etc", fields }, /doesn't exist/);
  await refuse({ action: "create", name: "../Thing", module: moduleOfTest(), fields }, /letters and digits/);
  await refuse({ action: "create", name: "Probe Thing", module: moduleOfTest(), fields: [{ name: "x;drop", type: "text" }] }, /snake_case/);
  await refuse({ action: "create", name: "Probe Thing", module: moduleOfTest(), fields: [{ name: "constructor", type: "constructor" }] }, /type is one of/);
  await refuse({ action: "delete", name: "Probe Order", fields }, /"create" or "edit"/);
}));

test("an entity that can't be saved stops the plan and says why; what was built stays", () => t.run(async () => {
  const Entity = (await loopar.newDocument("Entity", {})).constructor;
  const save = Entity.prototype.save;
  Entity.prototype.save = function (...args) { if (this.name === "Probe Second") throw new Error("no <b>room</b>"); return save.apply(this, args); };
  try {
    const one = (name: string) => ({ action: "create", name, module: moduleOfTest(), fields: [{ name: "note", type: "text" }] });
    const { result } = await run("applyPlan", { plan: { summary: "", entities: [one("Probe First"), one("Probe Second"), one("Probe Third")] } });
    assert.deepEqual(result.built.map((b) => b.name), ["Probe First"]);
    assert.deepEqual(result.failed, { name: "Probe Second", error: "no room" });
    assert.equal(loopar.getRef("Probe Third"), null);
  } finally { Entity.prototype.save = save; }
}));

const only = (part: any) => ({ summary: "x", ...part });
const build = async (plan: any) => {
  const { state, result, error } = await run("applyPlan", { plan });
  assert.equal(state, "completed", error);
  assert.equal(result.failed, null);
  return result;
};
const refused = (plan: any, expected: RegExp) => assert.rejects(async () => run("applyPlan", { plan }), (e: Error) => { assert.match(e.message, expected); return true; });

test("a field goes only when it is named, and undoing brings it back with its data", () => t.run(async () => {
  answers = [uses("propose_plan", only({ entities: [{ action: "edit", name: "Probe Order", remove: ["total"] }] }))];
  const { result: { plan } } = await ask("quita el total");
  assert.deepEqual(plan.entities[0].losses.map(({ field, records }) => ({ field, records })), [{ field: "total", records: 1 }]);
  await refused(only({ entities: [{ action: "edit", name: "Probe Order", remove: ["name"] }] }), /not one of its fields/);

  const { undo } = await build(plan);
  assert.equal(fieldsOf("Probe Order").total, undefined);
  const { state, error } = await run("undoPlan", { id: undo });
  assert.equal(state, "completed", error);
  assert.ok(fieldsOf("Probe Order").total);
  assert.equal(Number((await loopar.getDocument("Probe Order", "PO-0001")).total), 12.5);
}));

test("formulas: a name they don't know is refused; a right one computes", () => t.run(async () => {
  const plan = (formula: string) => only({ entities: [{ action: "create", name: "Probe Line", module: moduleOfTest(), naming: "auto", fields: [{ name: "qty", type: "decimal" }, { name: "price", type: "currency" }, { name: "amount", type: "currency", formula }] }] });
  await refused(plan("qty * cost"), /reads cost, not a field/);
  await refused(plan("qty * ("), /formula/);
  await build(plan("qty * price"));
  const doc = await loopar.newDocument("Probe Line", { qty: 3, price: 2 });
  await doc.save();
  assert.equal(Number(doc.amount), 6);
}));

test("undo: what was created goes, what was used or changed since stays", () => t.run(async () => {
  const one = (name: string, more = {}) => ({ action: "create", name, module: moduleOfTest(), fields: [{ name: "note", type: "text" }], ...more });
  const first = await build(only({ entities: [one("Probe Undo")] }));
  const folder = loopar.getRef("Probe Undo").__ROOT__;
  const { state } = await run("undoPlan", { id: first.undo });
  assert.equal(state, "completed");
  assert.equal(loopar.getRef("Probe Undo"), null);
  assert.equal(fs.existsSync(path.join(loopar.pathRoot, folder)), false);
  assert.equal(await loopar.db.hasTable("Probe Undo"), false);
  assert.ok(fs.existsSync(path.join(loopar.pathRoot, "backups/assistant", first.undo, folder)), "its files are set aside");
  assert.match((await run("undoPlan", { id: first.undo })).error, /nothing to undo/);

  // The name is free again.
  const again = await build(only({ entities: [one("Probe Undo")] }));
  await (await loopar.newDocument("Probe Undo", { name: "used" })).save();
  assert.match((await run("undoPlan", { id: again.undo })).error, /1 record/);
  assert.ok(loopar.getRef("Probe Undo"));
  for (const id of ["../../x", "", "no-such-build"]) assert.match((await run("undoPlan", { id })).error, /nothing to undo/);
}));

test("code: wrong types, a field that doesn't exist and code of something not built are refused before anything is written", () => t.run(async () => {
  const file = "probe-client.ts";
  const code = (body: any) => only({ code: [{ entity: "Probe Client", file, purpose: "x", ...body }] });
  const model = (line: string) => code({ edits: [{ old: "    super(props);\n  }\n", new: `    super(props);\n  }\n\n  async beforeSave() {\n    ${line}\n  }\n` }] });
  answers = [uses("read_topic", { names: ["code"] }), uses("read_code", { entity: "Probe Client", file }), uses("propose_plan", model("this.emial = 'x';")), uses("propose_plan", model("this.email = String(this.email || '').trim().toLowerCase();"))];
  const { state, result, error } = await ask("correos en minúsculas");
  assert.equal(state, "completed", error);
  const said = requests.at(-1).messages.filter((m) => m.role === "tool").map((m) => m.content);
  assert.match(said[2], /emial.*does not exist/);
  assert.equal(result.plan.code[0].server, true);
  assert.ok(result.plan.code[0].diff.some((l) => l.t === "+" && l.s.includes("toLowerCase")));

  await refused(only({ code: [{ entity: "Probe Client", file: "client/probe-client-form.tsx", content: "export default () => <div>" }] }), /line \d/);
  await refused(only({ code: [{ entity: "Probe Client", file: "../../../../x.ts", content: "" }] }), /its files are/);
  await refused(only({ code: [{ entity: "Probe Client", file: "probe-client.def.ts", content: "" }] }), /its files are/);
  await refused(model("await loopar.getDocument('Nobody Here', 'x');"), /"Nobody Here", not an entity of this site/);
  await refused(code({ edits: [{ old: "not there", new: "" }] }), /exactly once/);

  // Copied with the numbers it was read with, it is the same text.
  const at = said[1] && JSON.parse(said[1]).content.split("\n").findIndex((l: string) => /super\(props\)/.test(l));
  const numbered = JSON.parse(said[1]).content.split("\n").slice(at, at + 2).join("\n");
  assert.match(numbered, /^\d+\| /);
  answers = [uses("propose_plan", code({ edits: [{ old: numbered, new: "    super(props);\n    // same\n  }" }] }))];
  const same = await ask("igual");
  assert.ok(same.result.plan.code[0].diff.some((l) => l.t === "+" && l.s === "    // same"));
  assert.ok(!same.result.plan.code[0].content.includes("| "));

  const { undo, restart } = await build(result.plan);
  assert.ok(restart);
  const on = path.join(loopar.pathRoot, loopar.getRef("Probe Client").__ROOT__, file);
  assert.match(fs.readFileSync(on, "utf8"), /toLowerCase/);
  // Approved from a file that is another one now.
  await refused(result.plan, /changed since/);
  fs.appendFileSync(on, "// mine\n");
  assert.match((await run("undoPlan", { id: undo })).error, /changed since/);
  fs.writeFileSync(on, fs.readFileSync(on, "utf8").replace("// mine\n", ""));
  assert.equal((await run("undoPlan", { id: undo })).state, "completed");
  assert.doesNotMatch(fs.readFileSync(on, "utf8"), /toLowerCase/);
}));

const site = `assistant-test-${process.pid}`;
test("a whole app: its module, entities that link to another app, and its pages; and back", { timeout: 120_000 }, () => t.run(async () => {
  after(() => { fs.rmSync(path.join(process.cwd(), "apps", site), { recursive: true, force: true }); });
  const section = (elements: any[]) => [{ element: "section", data: {}, elements }];
  const plan = only({
    apps: [{ name: site, description: "Probe app", icon: "Truck", has_website: true }],
    modules: [{ name: "Probe Work", app: site }],
    entities: [{ action: "create", name: "Probe Job", module: "Probe Work", fields: [{ name: "client", type: "link", entity: "Probe Client" }] }],
    pages: [{ action: "create", name: "Probe Home", module: site, menu: "Inicio", elements: section([{ element: "heading", data: { text: "Hola", level: "h1", onclick: "x" } }]) }],
  });
  await refused(only({ ...plan, apps: [{ name: "../evil" }] }), /lowercase/);
  await refused(only({ ...plan, apps: [{ name: "loopar" }] }), /there is one with that name/);
  await refused(only({ pages: [{ action: "create", name: "Bad Page", module: moduleOfTest(), elements: [{ element: "script", data: {} }] }] }), /no element "script"/);

  const { built, undo } = await build(plan);
  assert.deepEqual(built.map((b) => b.kind), ["app", "module", "entity", "page"]);
  assert.equal(loopar.getRef("Probe Job").__APP__, site);
  const app = await loopar.getDocument("App", site);
  assert.match(String(app.requires), new RegExp(t.app));
  assert.equal((await app.menu_items)[0].page, "Probe Home");
  const page = fileManage.getStructure(loopar.getRef("Probe Home"));
  assert.deepEqual(page[0].elements[0].data, { text: "Hola", level: "h1" });

  // A page changed keeps the style of what stays.
  page[0].elements[0].data.color = "red";
  const doc = await loopar.getDocument("Page Builder", "Probe Home");
  doc.doc_structure = page;
  await doc.save();
  const edited = await build(only({ pages: [{ action: "edit", name: "Probe Home", elements: [{ element: "section", node: page[0].node, data: {}, elements: [{ element: "heading", node: page[0].elements[0].node, data: { text: "Adiós" } }] }] }] }));
  assert.deepEqual(fileManage.getStructure(loopar.getRef("Probe Home"))[0].elements[0].data, { text: "Adiós", level: "h1", color: "red" });
  assert.equal((await run("undoPlan", { id: edited.undo })).state, "completed");

  // Tests don't write the installers of other apps (loopar/testing): this one is needed to uninstall it.
  await (await loopar.getDocument("App", site)).buildInstaller();
  const back = await run("undoPlan", { id: undo });
  assert.equal(back.state, "completed", back.error);
  assert.equal(fs.existsSync(path.join(process.cwd(), "apps", site)), false);
  for (const name of ["Probe Job", "Probe Home"]) assert.equal(loopar.getRef(name), null, name);
  assert.equal(await loopar.db.count("App", site), 0);
  assert.equal(await loopar.db.count("Module", "Probe Work"), 0);
}));

test("an app that comes to use another's entities requires it; the framework never does", () => t.run(async () => {
  const link = (module: string, name: string) => only({ entities: [{ action: "create", name, module, fields: [{ name: "client", type: "link", entity: "Probe Client" }] }] });
  await refused(link("AI", "Probe Bad"), /framework.*can't use entities/);
  assert.deepEqual((await asAdmin(() => assertPlan(link(moduleOfTest(), "Probe Same")))).requires, []);

  const other = `assistant-other-${process.pid}`;
  after(() => { fs.rmSync(path.join(process.cwd(), "apps", other), { recursive: true, force: true }); });
  await build(only({ apps: [{ name: other, description: "x" }] }));
  const { undo } = await build(link(other, "Probe Away"));
  const requires = async () => (await loopar.getDocument("App", other)).requires;
  assert.equal(await requires(), t.app);
  // And the other way round would be a circle.
  await refused(only({ entities: [{ action: "edit", name: "Probe Client", fields: [{ name: "away", type: "link", entity: "Probe Away" }] }] }), /already requires/);
  assert.equal((await run("undoPlan", { id: undo })).state, "completed");
  assert.equal((await requires()) || "", "");
}));

test("it reads long files in parts, shared files and what is searched; nothing outside the code", () => t.run(async () => {
  const results = async (...steps: any[]) => {
    answers = [...steps, { content: "Done." }];
    requests = [];
    assert.equal((await ask("Review it")).error, null);
    return requests.at(-1).messages.filter((m) => m.role === "tool").map((m) => JSON.parse(m.content));
  };
  const root = path.join(process.cwd(), "apps/loopar/modules/ai");

  const [list, shared, found, folder] = await results(
    uses("read_code", { entity: "AI" }), uses("read_file", { path: "apps/loopar/modules/ai/open-code.ts" }),
    uses("search_code", { text: "export function OPENCODE", folder: "apps/loopar" }), uses("read_file", { path: "apps/loopar/modules/ai" }),
  );
  assert.ok(list.shared_by_its_module.includes("apps/loopar/modules/ai/open-code.ts"));
  assert.match(shared.content, /^1\| /);
  assert.equal(found.found.length, 1);
  assert.match(found.found[0], /^apps\/loopar\/modules\/ai\/open-code\.ts:\d+: export/);
  assert.ok(folder.folder.includes("entities/"));

  // A long one says it isn't whole, and its parts add up to the file.
  const long = path.join(root, "zz-long-probe.ts");
  const source = Array.from({ length: 1500 }, (_, i) => `// "quoted" line ${i} ${"x".repeat(40)}`).join("\n");
  fs.writeFileSync(long, `${source}\n`);
  try {
    let from: number | undefined = 1;
    const read: string[] = [];
    while (from) {
      const [part] = await results(uses("read_file", { path: "apps/loopar/modules/ai/zz-long-probe.ts", from }));
      assert.equal(part.lines, 1500);
      read.push(part.content);
      from = part.next_from;
    }
    assert.ok(read.length > 1);
    assert.equal(read.join("\n").replace(/^\d+\| /gm, ""), source);
  } finally { fs.rmSync(long); }

  // A link that leads out isn't followed.
  const link = path.join(root, "zz-link-probe.ts");
  fs.symlinkSync(path.join(process.cwd(), "vite.config.ts"), link);
  try {
    for (const p of ["package.json", "sites/dev/config/db.config.json", "apps/../.env", "apps/loopar/installer.json", "../x.ts", "packages/loopar/node_modules/x.js", "apps/loopar/modules/ai/zz-link-probe.ts"]) {
      const [r] = await results(uses("read_file", { path: p }));
      assert.ok(r.error, p);
      assert.equal(r.content, undefined, p);
    }
  } finally { fs.unlinkSync(link); }
}));

test("past what it may read in one request it is told to answer, not cut short", () => t.run(async () => {
  answers = [...Array.from({ length: 28 }, () => uses("list_modules")), { content: "This is what I saw." }];
  const { result, error } = await ask("Review everything");
  assert.equal(error, null);
  assert.equal(result.message, "This is what I saw.");
  assert.match(requests.at(-1).messages.at(-1).content, /No more can be read/);
}));
