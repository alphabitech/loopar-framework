import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { deflateRawSync } from "node:zlib";
import { loopar, fileManage } from "loopar";
import { getJob } from "loopar/core/jobs/jobs";
import { bootTestTenant } from "loopar/testing";
import { readXlsx } from "loopar/core/files/xlsx";
import { greyPng, readPdf } from "loopar/core/files/pdf";

/*
 * Files given to the assistant (modules/ai/attachments.ts): what of them
 * reaches the model, importing a spreadsheet and adding a record.
 */
let t, Controller, server: http.Server;
let answers: any[] = [];
let requests: any[] = [];
let user = "Administrator";
let blind = false;

/** The tool is of a topic it hadn't read: it was given now, and the model calls it once more. */
const again = (asked: any) => /that you hadn't read/.test(String(asked.messages.at(-1).content));
let lastAnswer: any = null;
before(async () => {
  server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => { body += c; });
    req.on("end", () => {
      requests.push(JSON.parse(body));
      if (blind) { res.statusCode = 400; return res.end(JSON.stringify({ error: { message: "Failed to deserialize: unknown variant `image_url`, expected `text`" } })); }
      const args = again(requests.at(-1)) ? lastAnswer : answers.shift();
      lastAnswer = args;
      const delta = args ? { tool_calls: [{ index: 0, id: `c${requests.length}`, type: "function", function: { name: args.tool, arguments: JSON.stringify({ summary: "Mira la tarjeta.", ...args }) } }] } : { content: "Listo." };
      const chunk = (more: any) => `data: ${JSON.stringify({ id: "x", object: "chat.completion.chunk", choices: [], ...more })}\n\n`;
      res.setHeader("content-type", "text/event-stream");
      return res.end(`${chunk({ choices: [{ index: 0, delta: { role: "assistant", ...delta }, finish_reason: null }] })}${chunk({ usage: { prompt_tokens: 10, completion_tokens: 1 } })}data: [DONE]\n\n`);
    });
  });
  await new Promise<void>((r) => { server.listen(0, "127.0.0.1", r); });
  t = await bootTestTenant({ entities: {
    "Probe Town": { title_fields: "title", fields: [{ name: "title" }] },
    "Probe Person": { title_fields: "full_name", naming_series: "PP-.###", fields: [{ name: "full_name", required: 1 }, { name: "email" }, { name: "level", element: "select", options: "Low\nHigh" }, { name: "since", element: "date" }, { name: "town", element: "connection", options: "Probe Town" }] },
  } });
  await t.run(async () => {
    loopar.auth.user = () => user;
    await (await loopar.newDocument("AI Provider", { name: "Fake", base_url: `http://127.0.0.1:${(server.address() as any).port}/v1`, api_key: "k" })).save();
    await (await loopar.newDocument("AI Model", { name: "Fake Model", model_id: "fake", ai_provider: "Fake" })).save();
    const ai = await loopar.getDocument("AI");
    Object.assign(ai, { ai_model: "Fake Model", daily_questions: 0 });
    await ai.save();
    for (const title of ["Lynn", "Boston"]) await (await loopar.newDocument("Probe Town", { name: title.toUpperCase(), title })).save();
    Controller = await fileManage.importClass(path.join(loopar.getRef("AI Conversation").__ROOT__, "ai-conversation-controller"));
  });
});
after(async () => { server?.close(); await t?.teardown(); });
beforeEach(() => { answers = []; requests = []; user = "Administrator"; blind = false; });

const ask = (what: string, data: any = {}, files: any[] = []) => t.run(async () => {
  const body = { do: what, ...data };
  const c = new Controller({ document: "AI Conversation", action: "ask", method: "POST", query: {}, body, data: body });
  c.__REQ_FILES__ = files;
  const r = await c.actionAsk();
  if (r.job && what !== "open") while (["queued", "running"].includes(getJob(r.job.id).state)) await new Promise((ok) => { setTimeout(ok, 5); });
  return r;
});
const give = async (name: string, data: Buffer | string) => (await ask("attach", {}, [{ originalname: name, buffer: Buffer.from(data as any) }])).files[0];
async function say(content: string, more: any = {}) {
  const { name } = await ask("say", { content, ...more });
  const { conversation } = await ask("open", { name });
  return { name, last: conversation.messages.at(-1), all: conversation.messages };
}
const people = () => t.run(() => loopar.db.getAll("Probe Person", ["name", "full_name", "email", "level", "since", "town"]));

/** A zip of deflated texts: what an .xlsx is. */
function zip(files: Record<string, string>) {
  const parts: Buffer[] = [], central: Buffer[] = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = deflateRawSync(Buffer.from(text));
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(Buffer.byteLength(text), 22); local.writeUInt16LE(name.length, 26);
    const dir = Buffer.alloc(46); dir.writeUInt32LE(0x02014b50, 0); dir.writeUInt16LE(8, 10); dir.writeUInt32LE(data.length, 20); dir.writeUInt32LE(Buffer.byteLength(text), 24); dir.writeUInt16LE(name.length, 28); dir.writeUInt32LE(at, 42);
    parts.push(local, Buffer.from(name), data); central.push(dir, Buffer.from(name));
    at += 30 + name.length + data.length;
  }
  const c = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(c.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, c, end]);
}
const BOOK = zip({
  "xl/workbook.xml": `<workbook><sheets><sheet name="Hidden" state="hidden" r:id="r1"/><sheet name="People" r:id="r2"/></sheets></workbook>`,
  "xl/_rels/workbook.xml.rels": `<Relationships><Relationship Id="r1" Target="worksheets/sheet1.xml"/><Relationship Id="r2" Target="worksheets/sheet2.xml"/></Relationships>`,
  "xl/styles.xml": `<styleSheet><numFmts><numFmt numFmtId="170" formatCode="dd/mm/yyyy"/><numFmt numFmtId="171" formatCode="&quot;day&quot; 0.00"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="170"/><xf numFmtId="171"/></cellXfs></styleSheet>`,
  "xl/sharedStrings.xml": `<sst><si><t>Name &amp; more</t></si><si><r><t>Ju</t></r><r><t xml:space="preserve">an </t></r></si></sst>`,
  "xl/worksheets/sheet1.xml": `<worksheet><sheetData><row r="1"><c r="A1"><v>9</v></c></row></sheetData></worksheet>`,
  "xl/worksheets/sheet2.xml": `<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="inlineStr"><is><t>Since</t></is></c></row><row r="2"/><row r="3"><c r="A3" t="s"><v>1</v></c><c r="B3" s="2"><v>0.30000000000000004</v></c><c r="C3" s="1"><v>46085</v></c></row></sheetData></worksheet>`,
});

test("a workbook is read as it looks: its visible sheet, its texts and its dates", () => {
  assert.deepEqual(readXlsx(BOOK), [["Name & more", "", "Since"], ["Juan ", "0.3", "2026-03-04"]]);
  assert.throws(() => readXlsx(Buffer.from("PK nothing")), /not an .xlsx/);
});

test("a page is made a small grey picture; what isn't a PDF says so", async () => {
  const png = greyPng({ data: new Uint8Array(3200 * 2000 * 4).fill(255), width: 3200, height: 2000 });
  assert.equal(png.readUInt32BE(16), 1600);
  assert.equal(png.readUInt32BE(20), 1000);
  await assert.rejects(readPdf(Buffer.from("%PDF-1.4 broken")), /could not be read/);
});

const CSV = "Nombre;Correo;Nivel;Desde;Pueblo;Otro\nJosé Núñez;jose@secret.test;High;2026-01-02;Lynn;x\nAna Dos;;Low;;Boston;\nMalo;;Altísimo;;;\n";

test("of a spreadsheet the model only sees its columns; its rows are tried, and imported with the button", async () => {
  const file = await give("clientes.csv", CSV);
  assert.deepEqual([file.kind, file.rows, file.columns.length], ["sheet", 3, 6]);
  answers = [{ tool: "propose_import", entity: "Probe Person", columns: [{ column: "Nombre", field: "full_name" }, { column: "Correo", field: "email" }, { column: "Nivel", field: "level" }, { column: "Desde", field: "since" }, { column: "Pueblo", field: "town" }] }];
  const { name, last } = await say("Importa mis clientes", { files: [file.id] });
  const told = JSON.stringify(requests);
  assert.match(told, /Correo/);
  for (const secret of ["José", "jose@secret.test", "Lynn"]) assert.ok(!told.includes(secret), `the model isn't told ${secret}`);

  const on = { name, message: last.id };
  const { card, seen } = await ask("card", on);
  assert.deepEqual(card.missing, []);
  assert.equal(card.totals[0].value, "2");
  assert.match(card.notes.join("\n"), /Row 4: .*Altísimo/);
  assert.equal((await people()).length, 0);
  const { done } = await ask("act", { ...on, step: null, seen });
  assert.match(done.title, /2 imported, 1 left out/);
  assert.equal(done.link, "/desk/Probe Person/list");
  const all = await people();
  assert.deepEqual(all.map((p) => [p.full_name, p.level, p.town]).sort(), [["Ana Dos", "Low", "BOSTON"], ["José Núñez", "High", "LYNN"]]);

  // The same file again: who is there stays as it is.
  answers = [{ tool: "propose_import", entity: "Probe Person", columns: [{ column: "Nombre", field: "full_name" }] }];
  const again = await say("Otra vez", { name });
  const second = await ask("card", { name, message: again.last.id });
  assert.equal(second.card.totals[0].value, "1");
  assert.ok(second.card.fields.some((f) => f.key === "repeated"));
});

test("a record is added with what was said, once what is required is there", async () => {
  answers = [{ tool: "propose_record", entity: "Probe Person", values: { email: "x@y.test", town: "lynn", level: "high" } }];
  const { name, last } = await say("Agrega a alguien de Lynn");
  const on = { name, message: last.id };
  const first = await ask("card", on);
  assert.ok(first.card.missing.length, "it has no name");
  const now = await ask("card", { ...on, choices: { full_name: "Rosa Lima" } });
  assert.deepEqual(now.card.missing, []);
  const { done } = await ask("act", { ...on, step: null, seen: now.seen });
  const [saved] = (await people()).filter((p) => p.name === done.name);
  assert.deepEqual([saved.full_name, saved.town, saved.level], ["Rosa Lima", "LYNN", "High"]);

  // The site's own records aren't made from here.
  answers = [{ tool: "propose_record", entity: "User", values: { name: "x" } }];
  requests = [];
  await say("Crea un usuario");
  assert.match(JSON.stringify(requests.at(-1).messages), /can't be made from here/);
});

test("a photo is shown to the model with its message, and only while it is the last one", async () => {
  const png = greyPng({ data: new Uint8Array(400).fill(9), width: 20, height: 20 });
  const file = await give("recibo.png", png);
  const { name } = await say("", { files: [file.id] });
  const parts = requests[0].messages.at(-1).content;
  assert.equal(parts[1].image_url.url, `data:image/png;base64,${png.toString("base64")}`);
  assert.match(parts[0].text, /recibo\.png/);
  await say("¿Y el total?", { name });
  assert.ok(JSON.stringify(requests.at(-1)).includes("image_url"), "still the last file");
  const csv = await give("a.csv", "a,b\n1,2\n");
  await say("Mira esto", { name, files: [csv.id] });
  assert.ok(!JSON.stringify(requests.at(-1)).includes("image_url"));

  blind = true;
  const other = await give("foto.png", png);
  const { last } = await say("¿Qué es?", { files: [other.id] });
  assert.equal(last.error, true);
  assert.match(last.content, /can't look at pictures/);
});

test("files are of who gave them, are what they say, and go with the conversation", async () => {
  await assert.rejects(give("a.exe", "MZ"), /can't be read/);
  await assert.rejects(give("a.png", "not a picture"), /can't be read/);
  await assert.rejects(ask("say", { content: "x", files: ["../../../config.json"] }), /attach it again/);
  const file = await give("a.csv", "a,b\n1,2\n");
  user = "someone";
  await assert.rejects(t.run(async () => { const { attachedBy } = await import("../../apps/loopar/modules/ai/attachments.ts"); return attachedBy([file.id]); }), /attach it again/);
  user = "Administrator";
  const { name } = await say("Toma", { files: [file.id] });
  const kept = () => t.run(async () => (fs.readdirSync(path.join(loopar.tenantPath, "assistant-files"), { recursive: true }) as string[]).filter((f) => f.includes(file.id)).length);
  assert.equal(await kept(), 2);
  await ask("remove", { name });
  assert.equal(await kept(), 0);
});

test("the code in the editor goes with what is asked, only for who may read it", async () => {
  const path = "apps/loopar/modules/ai/open-code.ts";
  await say("¿Qué hace este archivo?", { code: [{ path, content: "a lie", unsaved: false, exists: true }, { path: "apps/x/client/new-form.tsx", content: "export default 1;", exists: false }, { path: "../../etc/passwd.ts", content: "x", unsaved: true }], beside: ["model.ts"] });
  const last = requests[0].messages.at(-1).content;
  assert.match(last, /export function openCode/, "what is saved is read here");
  assert.ok(!last.includes("a lie"));
  assert.match(last, /new-form\.tsx \(not created yet/);
  assert.match(last, /Beside it: model\.ts/);
  assert.ok(!last.includes("passwd"));
  const { openCode } = await import("../../apps/loopar/modules/ai/open-code.ts");
  user = "someone";
  assert.deepEqual(await t.run(async () => openCode([{ path, content: "x", unsaved: true }])), []);
});
