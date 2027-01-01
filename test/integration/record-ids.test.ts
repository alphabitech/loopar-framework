/*
 * The id of a record is taken once, whoever writes: several processes serve
 * one site (config/core.json `instances`, a reload that overlaps, a script).
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { loopar } from "loopar";
import { bootTestTenant } from "loopar/testing";

let t: Awaited<ReturnType<typeof bootTestTenant>>;
before(async () => {
  t = await bootTestTenant({
    entities: {
      "Id Line": { is_child: 1, fields: [{ name: "note" }] },
      "Id Probe": { fields: [{ name: "lines", element: "form_table", options: "Id Line" }] },
    },
  });
});
after(() => t?.teardown());

const save = (name: string) => loopar.newDocument("Id Probe", { name, lines: [{ note: "a" }, { note: "b" }] }).then((d: any) => d.save());
const ids = async (entity: string) => (await loopar.db.qx()(entity).select("id")).map((r: any) => Number(r.id));

// Two processes writing in one SQLite file wait for each other by its own rules: this is about servers.
test("two processes save at the same time and no record is lost", { timeout: 120_000, skip: (process.env.LOOPAR_TEST_DIALECT || "sqlite").startsWith("sqlite") }, async () => {
  const COUNT = 60, child = spawn(process.execPath, ["test/support/record-writer.ts", t.name, "Id Probe", "other", String(COUNT)], { stdio: ["pipe", "pipe", "inherit"] });
  let out = "";
  child.stdout.on("data", (d) => { out += d; });
  const ended = once(child, "exit");
  while (!/^ready$/m.test(out) && child.exitCode === null && child.signalCode === null) await new Promise((r) => setTimeout(r, 50));
  child.stdin.write("go\n");

  await t.run(async () => {
    const failed: string[] = [];
    for (let i = 0; i < COUNT; i++) await save(`here-${i}`).catch((e: Error) => failed.push(e.message));
    await ended;
    const other = JSON.parse(out.trim().split("\n").pop()!);
    assert.deepEqual({ here: failed, other: other.failed }, { here: [], other: [] });
    assert.equal((await ids("Id Probe")).length, COUNT * 2);
    assert.equal((await ids("Id Line")).length, COUNT * 4);
    const logged = await loopar.db.qx()("Document History").where({ document: "Id Probe", action: "Created" }).select("document_name");
    assert.equal(new Set(logged.map((r: any) => r.document_name)).size, COUNT * 2, "each one is in the history");
  });
});

test("rows written past the framework don't take the id of the next record", async () => {
  await t.run(async () => {
    await save("before-raw");
    const row = await loopar.db.qx()("Id Probe").orderBy("id", "desc").first(), top = Number(row.id);
    await loopar.db.qx()("Id Probe").insert([1, 2, 3].map((n) => ({ ...row, id: top + n, name: `raw-${n}` })));
    await save("after-raw");
    const all = await ids("Id Probe");
    assert.equal(new Set(all).size, all.length);
    assert.equal(Number((await loopar.db.qx()("Id Probe").where({ name: "after-raw" }).first()).id), Math.max(...all));
  });
});

test("an id taken in between is changed for another, inside a transaction too", async () => {
  await t.run(async () => {
    const row = await loopar.db.qx()("Id Probe").orderBy("id", "desc").first();
    await loopar.db.withTransaction(async () => {
      const next = await loopar.db.nextId("Id Probe");
      // What nextId() is about to answer next is taken by somebody else.
      await loopar.db.qx()("Id Probe").insert({ ...row, id: next + 1, name: "first" });
      const original = loopar.db.nextId;
      loopar.db.nextId = async (entity: string) => { loopar.db.nextId = original; return entity === "Id Probe" ? next + 1 : original.call(loopar.db, entity); };
      await loopar.db.insertRow("Id Probe", { name: "second" }).finally(() => { loopar.db.nextId = original; });
    });
    const saved = await loopar.db.qx()("Id Probe").whereIn("name", ["first", "second"]).select("id");
    assert.equal(new Set(saved.map((r: any) => Number(r.id))).size, 2);
    // A name that is taken is still an error.
    await assert.rejects(() => loopar.db.insertRow("Id Probe", { name: "second" }));
  });
});

test("the id a record brings is kept when it is ahead, and the next ones follow it", async () => {
  await t.run(async () => {
    const top = Math.max(...await ids("Id Probe")) + 100;
    await loopar.db.insertRow("Id Probe", { name: "ahead", id: top });
    await save("behind");
    assert.equal(Number((await loopar.db.qx()("Id Probe").where({ name: "ahead" }).first()).id), top);
    assert.ok(Number((await loopar.db.qx()("Id Probe").where({ name: "behind" }).first()).id) > top);
  });
});
