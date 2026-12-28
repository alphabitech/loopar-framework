/** A new app made from outside the desk: what the Builder's model is told, its plan checked, built and taken back (apps/loopar/modules/ai/build-kit.ts). */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { bootTestTenant } from "loopar/testing";
import { requestContext } from "loopar/core/server/router/request-context";
import { loopar } from "loopar";
import { buildOp } from "../../apps/loopar/modules/ai/build-kit.ts";

const APP = `loopar-test-new-${process.pid}`;
const DIR = path.join(process.cwd(), "apps", APP);
let t: Awaited<ReturnType<typeof bootTestTenant>>;
let undo = "";
before(async () => { t = await bootTestTenant({}); });
after(async () => { await t?.teardown(); for (const d of [DIR, path.join(process.cwd(), "backups/assistant", undo || "none")]) fs.rmSync(d, { recursive: true, force: true }); });

/** As the core runs it for the Builder: no one is signed in. */
const asked = <T,>(fn: () => Promise<T>) => requestContext.run({ tenant: { name: t.name }, req: { __authUserName__: "Administrator", headers: {} } } as any, fn);

test("it knows how apps are made here, and a plan without an app isn't one", () => asked(async () => {
  const kit: any = await buildOp("build-kit", {});
  assert.ok(kit.tools.some((x: any) => x.function.name === kit.proposes));
  assert.match(kit.system, /exactly one new app/);
  assert.ok(Array.isArray((await buildOp("build-tool", { name: "list_modules" }) as any).result));
  assert.match((await buildOp("build-tool", { name: "drop_table" }) as any).result.error, /no tool/);
  assert.match((await buildOp("build-check", { plan: { summary: "x" } }) as any).problems.join(), /new app/);
  await assert.rejects(buildOp("build-everything", {}), /unknown op/);
}));

test("what was approved is built with its entities, and taken back whole", () => asked(async () => {
  const entity = (name: string, fields: any[]) => ({ action: "create", name, module: APP, purpose: "p", data_kind: "master", fields });
  const { problems, plan, view }: any = await buildOp("build-check", { plan: { summary: "A gym", next: "Remind them", apps: [{ name: APP, description: "Gym" }], entities: [entity("Probe Pass", [{ name: "price", type: "currency" }]), entity("Probe Guest", [{ name: "pass", type: "link", entity: "Probe Pass" }])] } });
  assert.deepEqual(problems, []);
  assert.deepEqual([view.app, view.entities.map((e: any) => [e.name, e.fields])], [APP, [["Probe Pass", ["price currency"]], ["Probe Guest", ["pass link → Probe Pass"]]]]);
  assert.ok(!fs.existsSync(DIR), "nothing is made until it is approved");

  const made: any = await buildOp("build", { plan });
  undo = made.undo;
  assert.deepEqual([made.failed, made.made], [null, [`app ${APP}`, "entity Probe Pass", "entity Probe Guest"]]);
  assert.ok(fs.existsSync(path.join(DIR, "modules", APP, "entities/probe-pass/probe-pass.def.ts")));

  // What it lacks, once it is there: in its modules, and nobody else's.
  const kit: any = await buildOp("build-kit", { app: APP });
  assert.equal(kit.app, APP);
  assert.match(kit.system, /No new app/);
  const check = (plan: any) => buildOp("build-check", { app: APP, plan: { summary: "x", ...plan } }) as any;
  assert.match((await check({ apps: [{ name: "loopar-test-other" }] })).problems.join(), /no new app/);
  assert.match((await check({ entities: [{ ...entity("Probe Visit", [{ name: "day", type: "date" }]), module: "core" }] })).problems.join(), /has to be one of/);
  assert.match((await check({ entities: [{ action: "edit", name: "User", fields: [{ name: "badge", type: "text" }] }] })).problems.join(), /isn't of/);
  assert.match((await check({ code: [{ entity: "Probe Pass", file: "probe-pass.ts", content: "x" }] })).problems.join(), /No code/);
  await assert.rejects(buildOp("build-kit", { app: "loopar-test-nowhere" }), /isn't installed/);
  const more = await check({ entities: [entity("Probe Visit", [{ name: "guest", type: "link", entity: "Probe Guest" }]), { action: "edit", name: "Probe Guest", fields: [{ name: "last_visit", type: "date" }] }] });
  assert.deepEqual([more.problems, more.view.app, more.view.entities.map((e: any) => [e.name, e.new])], [[], APP, [["Probe Visit", true], ["Probe Guest", false]]]);
  const added: any = await buildOp("build", { plan: more.plan });
  assert.deepEqual([added.failed, [...added.made].sort()], [null, ["entity Probe Guest", "entity Probe Visit"]]);
  assert.ok(loopar.getRef("Probe Visit"));
  await buildOp("build-undo", { made: added.undo });
  fs.rmSync(path.join(process.cwd(), "backups/assistant", added.undo), { recursive: true, force: true });
  assert.ok(!loopar.getRef("Probe Visit") && loopar.getRef("Probe Guest"));

  const doc = await loopar.newDocument("Probe Pass", { name: "Monthly", price: 40 });
  await doc.save();
  await assert.rejects(buildOp("build-undo", { made: undo }), /record/);
  await (await loopar.getDocument("Probe Pass", "Monthly")).delete({ sofDelete: false });
  // Tests don't write the installers of other apps (loopar/testing): this one is needed to uninstall it.
  await (await loopar.getDocument("App", APP) as any).buildInstaller();
  await buildOp("build-undo", { made: undo });
  assert.ok(!fs.existsSync(DIR) && !loopar.getRef("Probe Pass"));
}));
