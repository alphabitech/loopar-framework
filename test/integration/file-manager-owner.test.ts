import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { loopar, PermissionManager, requestContext } from "loopar";
import { bootTestTenant } from "loopar/testing";

/**
 * File Manager has no table: who uploaded a file lives in its mirror
 * (`uploaded_by`). With the Desk User grants (scope 'own') a user lists only
 * its own files; an uploader's file is never handed to another user who sends
 * a file with the same name.
 */
let t;
before(async () => { t = await bootTestTenant(); });
after(async () => { await t?.teardown(); });

const as = (user?, fn?) => t.run(() => requestContext.run(
  { ...requestContext.getStore(), req: ({ __authUserName__: user, headers: {}, cookies: {} } as any) }, fn));

let seq = 0;
const deskUser = async (name?) => {
  if (!(await loopar.db.qx()("User").where({ name }).first("id"))) {
    await loopar.db.insertRow("User", { name, email: `${name}@loopar.test` });
  }
  await loopar.db.insertRow("User Role", { name: `${name}-desk-${++seq}`, user: name, role: "Desk User" });
  await PermissionManager.reload(name);
  return name;
};

const upload = async (originalname?, content?) => {
  const file = await loopar.newDocument("File Manager");
  file.reqUploadFile = { originalname, buffer: Buffer.from(content), size: content.length, mimetype: "text/plain" };
  await file.save();
  return file.name;
};

const listed = async () => {
  const fm = await loopar.newDocument("File Manager");
  fm.pageSize = 500;
  return (await fm.getList({ rowsOnly: true })).rows.map((r) => r.name);
};

test("a Desk User lists only the files it uploaded", async () => {
  const ana = await t.run(() => deskUser("fm-ana"));
  const ben = await t.run(() => deskUser("fm-ben"));
  const stamp = Date.now();

  const anaFile = await as(ana, () => upload(`ana-${stamp}.txt`, "ana's notes"));
  const benFile = await as(ben, () => upload(`ben-${stamp}.txt`, "ben's notes"));

  const anaSees = await as(ana, listed);
  assert.ok(anaSees.includes(anaFile), "own file listed");
  assert.ok(!anaSees.includes(benFile), "another user's file hidden");

  const adminSees = await as("Administrator", listed);
  assert.ok(adminSees.includes(anaFile) && adminSees.includes(benFile), "scope all lists every file");

  await as(ana, async () => {
    const fm = await loopar.newDocument("File Manager");
    fm.name = anaFile;
    assert.ok(fm.loadFile());
    assert.equal(fm.uploadedBy(), ana);
  });
});

test("a same-named file from another user is not handed the first one's", async () => {
  const ana = await t.run(() => deskUser("fm-ana2"));
  const ben = await t.run(() => deskUser("fm-ben2"));
  const name = `photo-${Date.now()}.txt`;

  const first = await as(ana, () => upload(name, "ana's photo"));
  const second = await as(ben, () => upload(name, "ben's different photo"));

  assert.notEqual(second, first, "different bytes are stored apart");
  assert.ok((await as(ben, listed)).includes(second));
  assert.ok(!(await as(ben, listed)).includes(first));
});
