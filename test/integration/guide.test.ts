import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { loopar, requestContext, trustedInput } from "loopar";
import { bootTestTenant, testAppName } from "loopar/testing";

/*
 * packages/loopar/guide: what an app's writer is told. Its examples are put
 * together as the app they are, which is installed, used and checked: what it
 * says has to be so.
 */
const GUIDE = path.join(process.cwd(), "packages", "loopar", "guide");
const APP = testAppName();
const topics = fs.readdirSync(GUIDE).filter((f) => f.endsWith(".md") && f !== "README.md");
const text = (f: string) => fs.readFileSync(path.join(GUIDE, f), "utf8");

/** The blocks with a file name, by their place in the module's `entities/`. The app is called "night" there. */
const files = Object.fromEntries(topics.flatMap((f) => [...text(f).matchAll(/^```tsx? file=(\S+)\n([\s\S]*?)^```$/gm)]
  .map((m) => [m[1], m[2].replaceAll('module: "night"', `module: "${APP}"`).replaceAll("apps: ['night']", `apps: ['${APP}']`)] as const)));

const POST = { data_kind: "master", fields: [{ name: "phone", format: "phone" }, { name: "last_shift" }] };
const of = (folder: string) => ({ fields: [], files: Object.fromEntries(Object.entries(files).filter(([f]) => f.startsWith(`${folder}/`)).map(([f, c]) => [f.slice(folder.length + 1), c])) });
const appFiles = Object.fromEntries(Object.entries(files).filter(([f]) => !/^(night-shift|shift-round)\//.test(f))
  .map(([f, c]) => [f.startsWith("../../") ? f.slice(6) : `modules/${APP}/${f}`, c]));

let t: Awaited<ReturnType<typeof bootTestTenant>>;
before(async () => { t = await bootTestTenant({ entities: { "Guard Post": POST, "Night Shift": of("night-shift"), "Shift Round": { is_child: 1, ...of("shift-round") } }, appFiles }); });
after(async () => { await t?.teardown(); });

const folder = () => path.join(process.cwd(), "apps", APP, "modules", APP, "entities");
const shift = async (post: string, more = {}) => {
  if (!await loopar.db.count("Guard Post", { name: post })) await (await loopar.newDocument("Guard Post", { name: post, phone: "617-555-0100" })).save();
  const doc = await loopar.newDocument("Night Shift", { guard_post: post, starts_at: "2026-01-10 22:00:00", ...more });
  await doc.save();
  return doc.name as string;
};

/** A request, as the router hands it to the controller. */
async function ask(action: string, { user = "Administrator", method = "POST", query = {}, data = {} }: Record<string, any> = {}) {
  const { default: Controller } = await import(path.join(folder(), "night-shift", "night-shift-controller.ts"));
  const req: any = { method, headers: {}, __ROUTE_MODE__: "rpc", __WORKSPACE_NAME__: "desk" };
  const auth = { award: loopar.auth.award, user: loopar.auth.user };
  loopar.auth.award = async () => (user ? { name: user, user_type: "System User" } as any : null);
  loopar.auth.user = () => user;
  try {
    const c = new Controller({ req, res: {}, method, document: "Night Shift", query, data, body: data, ...query });
    c.validateCsrf = async () => true;
    c.action = action;
    return await requestContext.run({ tenant: { name: t.name }, req, res: {} } as any, () => c.sendAction(action));
  } finally { Object.assign(loopar.auth, auth); }
}

test("each topic says when to read it, and names only files there are", () => {
  assert.ok(topics.length >= 10);
  for (const f of topics) {
    const [title, when] = text(f).split("\n");
    assert.match(title, /^# \S/, f);
    assert.match(when, /^> \S.{20,140}$/, f);
    assert.ok(text(f).length < 8000, `${f} is too long to be read each time`);
    for (const m of text(f).matchAll(/\(see ([a-z-]+)\)|see ([a-z-]+)[.:]?$/gm)) { const to = m[1] || m[2]; assert.ok(topics.includes(`${to}.md`), `${f} sends to ${to}`); }
  }
});

test("definition: series, formulas, virtual fields and what a client can't write", () => t.run(async () => {
  const name = await shift("A", { rounds: [{ area: "Yard", minutes: 20 }, { area: "Roof", minutes: 50 }], total_minutes: 9999 });
  assert.match(name, /^NS-\d{4}$/);
  const doc = await loopar.getDocument("Night Shift", name);
  assert.equal(Number(doc.total_minutes), 70);
  assert.equal(doc.post_phone, "", "in code, until its values are asked for");
  const values = await doc.values();
  assert.deepEqual([Number(values.late_rounds), values.post_phone], [1, "617-555-0100"]);
  const { rows } = await (await loopar.newDocument("Night Shift")).getList({ fields: ["name", "late_rounds", "post_phone"], filters: { name } });
  assert.deepEqual([rows[0].late_rounds, rows[0].post_phone], [1, "617-555-0100"]);
  await assert.rejects(async () => { const d = await loopar.getDocument("Night Shift", name); d.status = "Closed"; await d.save(); }, /ends/i, "required_on");
}));

test("definition: a .def.ts written by hand has no table; a field added to one that exists does", () => t.run(async () => {
  const dir = path.join(folder(), "night-visitor");
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, "night-visitor.def.ts"), files["shift-round/shift-round.def.ts"].replace("Shift Round", "Night Visitor").replace("is_child: 1", "is_child: 0"));
  try {
    await loopar.buildRefs();
    await assert.rejects(() => loopar.newDocument("Night Visitor"), /not found/);
    assert.equal(await loopar.db.hasTable("Night Visitor"), false);
  } finally { fs.rmSync(dir, { recursive: true }); await loopar.buildRefs(); }

  const def = path.join(folder(), "night-shift", "night-shift.def.ts");
  const was = fs.readFileSync(def, "utf8");
  fs.writeFileSync(def, was.replace('    { node: "ns_minutes"', '    { node: "ns_note", element: TEXTAREA, data: { name: "note", label: "Note" } },\n    { node: "ns_minutes"'));
  try {
    await loopar.buildRefs();
    const name = await shift("Noted", { note: "All quiet" });
    assert.equal(await loopar.db.getValue("Night Shift", "note", name), "All quiet");
  } finally { fs.writeFileSync(def, was); await loopar.buildRefs(); }
}));

test("model: its rules, the order of a save, its rows, and deleting", () => t.run(async () => {
  const name = await shift("C", { rounds: [{ area: "Yard", minutes: 5 }, { area: "Roof", minutes: 0 }] });
  await assert.rejects(() => shift("C"), /already has an open shift/);
  await assert.rejects(() => shift("D", { ends_at: "2026-01-10 21:00:00" }), /ends before/);
  assert.equal(await loopar.db.getValue("Guard Post", "last_shift", "C"), name);
  await (await loopar.getDocument("Night Shift", name)).close();
  const doc = await loopar.getDocument("Night Shift", name);
  assert.deepEqual((await doc.rounds).map((r) => r.area), ["Yard"]);
  await assert.rejects(() => doc.delete(), /not deleted/);

  const open = await shift("E");
  await assert.rejects(() => loopar.deleteDocument("Guard Post", "E"), /Night Shift/, "others point to it");
  await loopar.deleteDocument("Night Shift", open);
  assert.equal(await loopar.db.count("Night Shift", { name: open }), 0);
  assert.ok((await loopar.db.query("Night Shift").where({ name: open }).first()).__deleted_at__, "marked");
  const stale = await loopar.getDocument("Guard Post", "C"), fresh = await loopar.getDocument("Guard Post", "C");
  fresh.phone = "617-555-0101"; await fresh.save();
  stale.phone = "617-555-0102"; await assert.rejects(() => stale.save(), undefined, "changed meanwhile");
}));

test("data: filters, one value, all of them, and the sums", () => t.run(async () => {
  const { minutesByPost, minutesOf } = await import(path.join(path.dirname(folder()), "night.ts"));
  const name = await shift("F", { rounds: [{ area: "Yard", minutes: 30 }] });
  await (await loopar.getDocument("Night Shift", name)).close();
  assert.equal((await minutesByPost("2026-01-01"))["F"], 30);
  assert.equal(await minutesOf("F"), 30);
  assert.equal((await loopar.db.getAll("Night Shift", ["name"], { status: ["Open", "Closed"], guard_post: "F" })).length, 1);
  assert.equal(await loopar.db.getValue("Guard Post", "phone", "nobody"), null);
  assert.equal(await loopar.db.getRow("Guard Post", "nobody", ["phone"]), null);
  assert.ok(await loopar.db.count("Night Shift", {}) > 0);
  assert.equal(await loopar.getDocument("Guard Post", "nobody", null, { ifNotFound: null }), null);
  await assert.rejects(() => loopar.getDocument("Guard Post", "nobody"));
}));

test("routes and permissions: actions, what is public, POST only, and another's permission", () => t.run(async () => {
  const name = await shift("G", { rounds: [{ area: "Yard", minutes: 10 }] });
  await assert.rejects(() => ask("close", { method: "GET", query: { name } }), /not available over GET/);
  await assert.rejects(() => ask("close", { user: "ana", query: { name } }), /permission/);
  await assert.rejects(() => ask("summary", { user: "ana", query: { name } }), /permission/);
  assert.deepEqual(await ask("available", { user: null }), { open: true });
  await ask("update", { query: { name }, data: { name, status: "Closed", ends_at: "2026-01-11 06:00:00", total_minutes: 5 } });
  assert.deepEqual(await loopar.db.getRow("Night Shift", name, ["status", "total_minutes"]).then((x) => [x.status, Number(x.total_minutes)]), ["Open", 10], "readonly and computed: not what a form says");
  const inRequest = (data: any) => requestContext.run({ tenant: { name: t.name }, req: { method: "POST", headers: {} } } as any, async () => (await loopar.newDocument("Night Shift", data)).status);
  assert.deepEqual([await inRequest({ status: "Closed" }), await inRequest(trustedInput({ status: "Closed" }))], ["Open", "Closed"]);
  const r = await ask("close", { query: { name } });
  assert.equal(r.status_now, "Closed");
  assert.match(r.message, /closed/);
  assert.deepEqual(await ask("summary", { query: { name } }), { post: "G", minutes: 10 });

  const { PermissionManager } = await import("loopar/core/auth/PermissionManager");
  const grants = await PermissionManager.roleGrants("Night Guard");
  assert.ok(JSON.stringify([...(grants as any)]).includes("close"), "the role of installer.ts, with the app's own action");

  // Someone with that role: its own, and only its own.
  const User = await loopar.newDocument("User", { name: "ana", email: "ana@loopar.test", full_name: "Ana", password: "Test-Password-123!", confirm_password: "Test-Password-123!", user_type: "System User" });
  await User.save({ validate: false });
  await (await loopar.newDocument("User Role", { user: "ana", role: "Night Guard", name: "ana-guard" })).save({ validate: false });
  await PermissionManager.reload("ana");
  const theirs = await shift("G1"), hers = await shift("G2");
  await loopar.db.query("Night Shift").where({ name: hers }).update({ __created_by__: "ana" });
  assert.deepEqual((await ask("openOnes", { user: "ana" })).rows.map((x: any) => x.name), [hers]);
  assert.ok((await ask("openOnes")).rows.length >= 2);
  await assert.rejects(() => ask("close", { user: "ana", query: { name: theirs } }), /permission over this record/);
  assert.equal((await ask("close", { user: "ana", query: { name: hers } })).status_now, "Closed");
}));

test("other apps and background: the api, the job and the migration", () => t.run(async () => {
  await shift("H"); await (await loopar.getDocument("Night Shift", (await loopar.db.getRow("Night Shift", { guard_post: "H" }, ["name"])).name)).close();
  const { openShift } = await loopar.api("Night Shift");
  const name = await openShift("H", "2026-01-12 22:00:00");
  assert.equal(await loopar.db.getValue("Night Shift", "status", name), "Open");
  const app = path.join(process.cwd(), "apps", APP);
  const [job] = (await import(path.join(app, "jobs.ts"))).default;
  await loopar.db.query("Night Shift").where({ name }).update({ __created_by__: "Administrator" });
  assert.match(await job.run(), /^\d+ still open$/);
  assert.ok((await loopar.db.query("Notification").where({ user: "Administrator" }).select("subject")).some((n) => n.subject.includes(name)));
  const { pendingMigrations, runMigrations } = await import("loopar/core/document/app-migrations");
  assert.deepEqual(await pendingMigrations(APP), [], "a new install has nothing to migrate");
  await loopar.db.query("Night Shift").where({ name }).update({ status: null });
  fs.copyFileSync(path.join(app, "migrations", "0001-default-status.ts"), path.join(app, "migrations", "0002-again.ts"));
  assert.equal((await runMigrations(APP)).length, 1);
  assert.equal(await loopar.db.getValue("Night Shift", "status", name), "Open");
  assert.equal(typeof loopar.mail.queue, "function");
  assert.equal(typeof loopar.comments.add, "function");
}));

test("its own test passes, and the whole of it has its types right and knows no other app", async () => {
  const run = (args: string[]) => { try { return { ok: true, out: String(execFileSync(process.execPath, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, NODE_ENV: "" } })) }; } catch (e: any) { return { ok: false, out: `${e.stdout}${e.stderr}` }; } };
  const own = run(["test", "--timeout=120000", `./apps/${APP}/test/night-shift.test.ts`]);
  assert.ok(own.ok, own.out.slice(-3000));
  for (const what of ["types", "layers"]) {
    const { result } = JSON.parse(run(["packages/loopar/bin/agent.ts", "check", JSON.stringify({ app: APP, what })]).out.trim().split("\n").pop()!);
    assert.ok(result.ok, JSON.stringify(result, null, 1));
  }
});
