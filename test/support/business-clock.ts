/*
 * One server zone (TZ) and one Company zone (argv[2]): what is stored, read and
 * worked out must be the Company's. test/integration/business-clock.test.ts
 * runs it for each combination, on the engine of LOOPAR_TEST_DIALECT.
 */
import assert from "node:assert/strict";
import { loopar, invalidateRegional, loadRegional, serverTimeZone, wallToInstant, instantToWall } from "loopar";
import { bootTestTenant } from "loopar/testing";
import { businessToday } from "loopar/core/global/date-utils";
import { lastSlot } from "../../packages/loopar/core/backup/schedule.ts";

const zone = process.argv[2];
assert.equal(serverTimeZone(), process.env.TZ);

const PROBE = "Clock Probe", WALL = "2026-12-31 06:05:00";
const AT = wallToInstant(WALL, zone)!;
const t = await bootTestTenant({ entities: { [PROBE]: { fields: [{ name: "at", element: "date_time" }, { name: "day", element: "date" }] } } });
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
