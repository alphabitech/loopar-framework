/*
 * One server zone (TZ) and one Company zone (argv[2]): what is stored, read and
 * worked out must be the Company's. test/integration/business-clock.test.ts
 * runs it for each combination, on the engine of LOOPAR_TEST_DIALECT.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { loopar, Op, invalidateRegional, loadRegional, serverTimeZone, wallToInstant, instantToWall } from "loopar";
import { bootTestTenant } from "loopar/testing";
import { businessToday } from "loopar/core/global/date-utils";
import { lastSlot } from "../../packages/loopar/core/backup/schedule.ts";

const zone = process.argv[2];
assert.equal(serverTimeZone(), process.env.TZ);

const PROBE = "Clock Probe", SETTINGS = "Clock Settings", WALL = "2026-12-31 06:05:00";
const AT = wallToInstant(WALL, zone)!;
const t = await bootTestTenant({ entities: { [SETTINGS]: { is_single: 1, fields: [{ name: "at", element: "date_time" }, { name: "day", element: "date" }] }, [PROBE]: { fields: [{ name: "at", element: "date_time" }, { name: "day", element: "date" }, { name: "note" }] } } });
try {
  await t.run(async () => {
    const company: any = await loopar.getDocument("Company");
    company.time_zone = zone;
    await company.save();
    invalidateRegional();
    await loadRegional();

    const stored = async (name: string) => (await loopar.db.getAll(PROBE, ["at", "day"], { name }))[0];
    const expected = { at: WALL, day: "2026-12-31" };

    // However the moment is written, it is the Company's hour that is kept.
    for (const [name, at] of Object.entries({ typed: WALL, iso: AT.toISOString(), date: AT })) {
      await (await loopar.newDocument(PROBE, { name, at, day: "2026-12-31" })).save();
      assert.deepEqual({ ...await stored(name) }, expected, name);
    }
    await loopar.db.insertRow(PROBE, { name: "row", at: AT.toISOString(), day: "2026-12-31" });
    assert.deepEqual({ ...await stored("row") }, expected, "row");
    await loopar.db.updateRow(PROBE, "row", { at: AT });
    assert.deepEqual({ ...await stored("row") }, expected, "row updated");

    // Opening and saving a record moves nothing, however many times.
    for (let i = 0; i < 3; i++) await (await loopar.getDocument(PROBE, "typed")).save();
    assert.deepEqual({ ...await stored("typed") }, expected, "saved again");
    assert.equal(await loopar.db.getValue(PROBE, "at", "typed"), WALL);
    assert.equal((await loopar.db.qx()(PROBE).where("at", "<=", WALL).where("at", ">", "2026-12-31 06:04:59")).length, 4, "compared as it reads");

    // When a record was created is an instant: the same moment for everybody.
    const [{ __created_at__: created }] = await loopar.db.getAll(PROBE, ["__created_at__"], { name: "typed" });
    assert.ok(Math.abs(new Date(created).getTime() - Date.now()) < 120_000, `created ${created}`);
    assert.ok(created instanceof Date || /Z$/.test(created), "and says so");

    // ---- straight to the database: the ORM translates, whoever asks.
    const qx = () => loopar.db.qx()(PROBE);
    const iso = AT.toISOString(), before = new Date(+AT - 1000), after = new Date(+AT + 1000);
    await qx().insert([{ name: "qx-date", at: AT, day: AT, note: iso }, { name: "qx-iso", at: iso, day: iso, note: "x" }]);
    await qx().insert({ name: "qx-update" });
    await qx().where({ name: "qx-update" }).update({ at: AT, day: iso });
    for (const name of ["qx-date", "qx-iso", "qx-update"]) assert.deepEqual({ ...await stored(name) }, expected, name);
    assert.equal(await loopar.db.getValue(PROBE, "note", "qx-date"), iso, "a text that is an ISO stays as it is");
    await loopar.db.withTransaction(async () => {
      await qx().insert({ name: "trx", at: AT, day: AT });
      assert.equal(await loopar.db.getValue(PROBE, "at", "trx"), WALL);
    });
    await loopar.db.setValue(PROBE, "at", after, "trx");
    assert.equal(await loopar.db.getValue(PROBE, "at", "trx"), "2026-12-31 06:05:01");
    await loopar.db.setValue(PROBE, "at", iso, "trx");

    const ALL = 8, count = async (q: any) => (await q).length;
    for (const [how, from, to] of [["Date", before, after], ["ISO", before.toISOString(), after.toISOString()], ["text", "2026-12-31 06:04:59", "2026-12-31 06:05:01"]] as any[]) {
      assert.equal(await count(qx().where("at", ">", from).where("at", "<", to)), ALL, `where ${how}`);
      assert.equal(await count(qx().whereBetween("at", [from, to])), ALL, `between ${how}`);
      assert.equal(await count(qx().where((q: any) => q.where("at", ">", from).orWhere("note", "none")).andWhere(`${PROBE}.at`, "<", to)), ALL, `nested ${how}`);
      assert.equal(await count(loopar.db.getAll(PROBE, ["name"], { at: { [Op.gt]: from, [Op.lt]: to } })), ALL, `getAll ${how}`);
      assert.equal(await count(loopar.db.qx()({ p: PROBE }).join(`${PROBE} as o`, "o.id", "p.id").where("o.at", ">", from).where("p.at", "<", to).select("p.id")), ALL, `joined ${how}`);
    }
    assert.equal(await count(qx().whereIn("at", [AT])), ALL, "in");
    assert.equal(await count(qx().where({ at: AT })), ALL, "equal");
    assert.equal(await count(qx().whereRaw("?? > ? and ?? < ?", ["at", before, "at", after])), ALL, "raw condition");
    assert.equal((await loopar.db.rawQuery(`SELECT name FROM ${loopar.db.tableName(PROBE)} WHERE ${loopar.db.escapeId("at")} > ? AND ${loopar.db.escapeId("at")} < ?`, [before, after])).length, ALL, "raw query");

    // When it was created, asked with a Date, an ISO or the Company's hour.
    const hour = 3_600_000, ago = new Date(Date.now() - hour), ahead = new Date(Date.now() + hour);
    for (const [how, from, to] of [["Date", ago, ahead], ["ISO", ago.toISOString(), ahead.toISOString()], ["wall", instantToWall(ago, zone), instantToWall(ahead, zone)]] as any[]) {
      assert.equal(await count(qx().whereIn("name", ["typed", "iso", "date", "row"]).where("__created_at__", ">", from).where("__created_at__", "<", to)), 4, `created ${how}`);
    }
    // A row copied as it was read keeps when it was created.
    const [{ id: _id, ...read }] = await loopar.db.getAll(PROBE, ["*"], { name: "typed" });
    await qx().insert({ ...read, name: "copy", __created_at__: new Date("2026-01-02T03:04:05Z") });
    const copy = await qx().where({ name: "copy" }).first();
    assert.equal(new Date(copy.__created_at__).toISOString(), "2026-01-02T03:04:05.000Z");
    assert.equal(copy.at, WALL);

    // The values of a single, which are no columns.
    const single = async () => ({ at: await loopar.db.getValue(SETTINGS, "at"), day: await loopar.db.getValue(SETTINGS, "day") });
    await loopar.db.writeSingle(SETTINGS, { at: AT, day: iso });
    assert.deepEqual(await single(), expected, "single");
    await loopar.db.setValue(SETTINGS, "at", iso);
    await (await loopar.getDocument(SETTINGS)).save();
    assert.deepEqual(await single(), expected, "single saved");

    // From another process that only opens the site.
    const script = spawnSync(process.execPath, ["test/support/business-clock-script.ts", t.name, PROBE, iso], { encoding: "utf8", timeout: 30_000 });
    assert.equal(script.status, 0, `script: ${script.error ?? script.stderr.slice(-400)}`);
    assert.deepEqual({ ...await stored("script") }, expected, "script");

    const today = instantToWall(new Date(), zone)!.slice(0, 10);
    assert.equal(businessToday(), today);

    // "Every day at 02:30" is the Company's 02:30.
    const slot = lastSlot({ frequency: "daily", at: "02:30" }, AT);
    assert.equal(instantToWall(slot, zone), "2026-12-31 02:30:00");
    assert.equal(instantToWall(lastSlot({ frequency: "daily", at: "02:30", time_zone: zone }, AT), zone), "2026-12-31 02:30:00");
  });
  console.log("CLOCK OK");
} finally {
  await t.teardown();
}
process.exit(0);
