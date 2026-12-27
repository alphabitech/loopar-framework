import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { loopar } from "loopar";
import { assistantActions, findByText, onlyOne } from "loopar/core/document/assistant-actions";
import { act, cardOf, noteOf, preparing } from "../../apps/loopar/modules/ai/prepared-actions.ts";
import { bootTestTenant } from "loopar/testing";

/*
 * What an app lets the assistant prepare (core/document/assistant-actions.ts):
 * the app's hook, finding records by words, and doing it once.
 */
const HOOK = `
let runs = 0;
export const actions = [
  { name: "order", available: () => true, example: () => "Order something", working: () => "Preparing", description: "d", guide: "- Use it.", properties: { what: { type: "string" } }, required: ["what"],
    check: async (a) => ({ data: { what: a.what }, problems: a.what ? [] : ["It says nothing."] }),
    carry: (before) => before.choices,
    view: async (data, choices) => ({ title: "Order", fields: [{ key: "n", label: "N", kind: "number", value: choices.n ?? "" }], rows: [], totals: [], missing: choices.n ? [] : ["No number."], buttons: [{ step: "go", label: "Go" }, { step: null, label: "Save" }] }),
    save: async () => ({ document: "Probe Thing", name: "saved-" + ++runs, title: "Saved" }),
    steps: { go: { said: () => "Gone", run: async (_d, data) => { if (data.what === "break") throw new Error("no way"); } } },
    after: async (done) => (done.steps.includes("go") ? [] : [{ step: "go", label: "Go" }]) },
  { name: "Bad Name", available: () => true, view: () => {}, save: () => {} },
  { name: "hidden", available: () => false, view: () => {}, save: () => {} },
];`;
let t;
before(async () => {
  t = await bootTestTenant({ entities: { "Probe Thing": { fields: [{ name: "title" }, { name: "code" }] } }, appFiles: { "assistant.ts": HOOK } });
  await t.run(async () => {
    loopar.auth.user = () => "Administrator";
    for (const [title, code] of [["Piso de Roble", "OAK"], ["Pisos de Pino", "PINE"], ["José Núñez", "JN"], ["José Núñez Hijo", "JNH"]]) await (await loopar.newDocument("Probe Thing", { name: code, title, code })).save();
  });
});
after(async () => { await t?.teardown(); });

test("records are found by words, whatever their accents and plurals; one is chosen only without doubt", () => t.run(async () => {
  const find = (...phrases: string[]) => findByText("Probe Thing", phrases, { fields: ["title", "code"] });
  const titles = async (...p: string[]) => (await find(...p)).map((f) => f.row.title);
  assert.deepEqual(await titles("pisos"), ["Piso de Roble", "Pisos de Pino"]);
  assert.equal(onlyOne(await find("pisos")), null);
  assert.equal(onlyOne(await find("jose nunez")).title, "José Núñez", "exactly that one, though another starts the same");
  assert.equal(onlyOne(await find("nothing like it", "oak")).title, "Piso de Roble");
  assert.equal(onlyOne(await find("roble rojo")), null, "a part of what was said isn't enough");
  assert.deepEqual(await titles("zzz"), []);
}));

test("only the well named actions this person can use are told to the model", () => t.run(async () => {
  const actions = await assistantActions();
  assert.deepEqual(actions.map((a) => a.name), ["import", "record", "order"], "the site's own, and the app's");
  const own = actions.filter((a) => a.name === "order");
  const { definitions, proposals, guide } = preparing(own, []);
  assert.equal((definitions[0] as any).function.name, "propose_order");
  assert.match(guide, /- Use it\./);
  assert.deepEqual((await proposals[0].check({})).problems, ["It says nothing."]);
  assert.equal(preparing([], []).guide, "");
}));

test("it is done once, only as it was seen, and what is saved isn't saved again", () => t.run(async () => {
  const kept: any[] = [];
  const keep = async (done) => { kept.push(done); };
  const base = { action: "order", summary: "", data: { what: "x" }, choices: {} as Record<string, string> };
  const empty = await cardOf(base);
  await assert.rejects(act(base, { step: null, seen: empty.seen }, keep), /No number/);
  const ready = { ...base, choices: { n: "1" } };
  await assert.rejects(act(ready, { step: null, seen: empty.seen }, keep), /Something changed/);
  const { seen } = await cardOf(ready);
  await assert.rejects(act(ready, { step: "other", seen }, keep), /can't be done now/);
  assert.equal(kept.length, 0);
  const { done } = await act(ready, { step: "go", seen }, keep);
  assert.deepEqual(kept.map((d) => d.steps), [[], ["go"]]);
  await assert.rejects(act({ ...ready, done }, { step: "go" }, keep), /can't be done now/);
  assert.match(noteOf({ ...ready, done }), /saved and then did: go/);
  assert.ok(!noteOf({ ...ready, done }).includes(done.name));

  const broken = { ...ready, data: { what: "break" } };
  const r = await act(broken, { step: "go", seen: (await cardOf(broken)).seen }, keep);
  assert.equal(r.issue, "no way");
  assert.deepEqual((await cardOf({ ...broken, done: r.done })).buttons!.map((b) => b.step), ["go"]);
}));
