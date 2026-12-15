import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { loopar, requestContext } from "loopar";
import { bootTestTenant } from "loopar/testing";

/*
 * Linked records (core/document/linked-records.ts): a record that works on
 * behalf of another one borrows, from its own form, that record's workflow
 * (`workflowSource()`) and its print (`printSource()`). And an entity may
 * declare that it `generates` another one (ref `__GENERATES__`).
 * (An app's use of them: apps/flooring/test/quote-flow.test.ts.)
 */

const MODEL = `
import { BaseDocument } from "loopar";

export default class ProbeDraft extends BaseDocument {
  async workflowSource() { return this.request ? { entity: "Probe Request", name: this.request } : null; }
  async printSource() { return this.request ? { entity: "Probe Request", name: this.request } : null; }
}
`;

let t, linked;
const as = (fn?) => t.run(() => requestContext.run({ ...requestContext.getStore(), req: ({ __authUserName__: "Administrator", headers: {}, cookies: {} } as any) }, fn));

before(async () => {
  t = await bootTestTenant({
    entities: {
      "Probe Request": {
        data_kind: "transaction",
        fields: [{ name: "state", element: "select", options: "Open\nDone" }],
      },
      "Probe Draft": {
        data_kind: "transaction",
        generates: "Probe Request",
        fields: [{ name: "request", element: "connection", options: "Probe Request" }],
        files: { "probe-draft.js": MODEL },
      },
    },
  });
  linked = await import(path.join(process.cwd(), "packages", "loopar", "core", "document", "linked-records.ts"));
  await t.run(async () => {
    await (await loopar.newDocument("Workflow", {
      document: "Probe Request",
      state_field: "state",
      active: 1,
      states: [{ state: "Open", is_initial: 1 }, { state: "Done" }],
      transitions: [{ action: "Close", from_state: "Open", to_state: "Done" }],
    })).save();
    await (await loopar.newDocument("Probe Request", { name: "REQ-1" })).save();
    await (await loopar.newDocument("Probe Draft", { name: "DRAFT-1", request: "REQ-1" })).save();
    await (await loopar.newDocument("Probe Draft", { name: "DRAFT-2" })).save();
  });
});
after(async () => { await t?.teardown(); });

test("an entity declares what it generates", async () => {
  await t.run(async () => {
    assert.equal(loopar.getRef("Probe Draft").__GENERATES__, "Probe Request");
    assert.equal(loopar.getRef("Probe Request").__GENERATES__ ?? null, null);
  });
});

test("a record shows the workflow of the record it works for, run on that record", async () => {
  await as(async () => {
    const doc = await loopar.getDocument("Probe Draft", "DRAFT-1");
    const meta = await doc.__meta__();
    assert.deepEqual([meta.workflow.entity, meta.workflow.name], ["Probe Request", "REQ-1"]);
    assert.deepEqual(meta.workflow.transitions.map((tr) => tr.action), ["Close"]);
    assert.ok(meta.workflow.doc_structure, "with the other record's fields, for the transition's inputs");

    assert.equal((await (await loopar.getDocument("Probe Draft", "DRAFT-2")).__meta__()).workflow, undefined, "nothing to borrow");
  });
});

test("Print shows the record it names, else the record itself", async () => {
  await as(async () => {
    const printed = await linked.printDocumentOf(await loopar.getDocument("Probe Draft", "DRAFT-1"));
    assert.deepEqual([printed.__ENTITY__.name, printed.name], ["Probe Request", "REQ-1"]);
    const self = await linked.printDocumentOf(await loopar.getDocument("Probe Draft", "DRAFT-2"));
    assert.equal(self.__ENTITY__.name, "Probe Draft");

    // The print page keeps the record it was printed for: its URL, trail and "back".
    const { default: BaseController } = await import(path.join(process.cwd(), "packages", "loopar", "core", "controller", "base-controller.ts"));
    const print = async (name?) => {
      const c = Object.assign(new BaseController({}), { document: "Probe Draft", action: "print", name, query: { name }, data: {}, getInstance: () => "test" });
      c.render = async (doc, options) => ({ entity: doc.__ENTITY__.name, ...options });
      return await c.actionPrint();
    };
    const borrowed = await print("DRAFT-1");
    assert.deepEqual([borrowed.entity, borrowed.printedFor], ["Probe Request", { entity: "Probe Draft", name: "DRAFT-1" }]);
    assert.equal((await print("DRAFT-2")).printedFor, undefined);
  });
});
