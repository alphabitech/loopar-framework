import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import zlib from "node:zlib";
import { pipeline } from "node:stream/promises";
import * as tar from "tar";
import { extractBackup } from "../../packages/loopar/core/backup/engine.ts";
import { encryptFile } from "../../packages/loopar/core/backup/crypto.ts";
import { checkedDdl } from "../../packages/loopar/core/backup/database.ts";

/** Archives that didn't come from this server: what extraction lets through. */
let dir;
before(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), "loopar-bkarch-")); });
after(() => fs.rmSync(dir, { recursive: true, force: true }));

async function archive(name?, { manifest = {}, link }: Record<string, any> = {}) {
  const src = path.join(dir, `${name}-src`);
  fs.mkdirSync(path.join(src, "database"), { recursive: true });
  fs.mkdirSync(path.join(src, "site"), { recursive: true });
  fs.writeFileSync(path.join(src, "database", "database.sqlite"), "db");
  fs.writeFileSync(path.join(src, "site", "config.json"), "{}");
  if (link) fs.symlinkSync(link, path.join(src, "site", "uploads"));
  const sha = crypto.createHash("sha256").update("db").digest("hex");
  fs.writeFileSync(path.join(src, "manifest.json"), JSON.stringify({
    format: "loopar-backup", version: 1, tenant: "x",
    database: { dialect: "sqlite", file: "database/database.sqlite", sha256: sha },
    ...manifest,
  }));
  const file = path.join(dir, `${name}.tar.gz`);
  await tar.c({ gzip: true, cwd: src, file, portable: true }, ["manifest.json", "database", "site"]);
  return file;
}

test("links in an archive are dropped on extraction", async () => {
  const out = path.join(dir, "out-link");
  await extractBackup(await archive("link", { link: ".." }), null, out);
  assert.ok(fs.existsSync(path.join(out, "site", "config.json")));
  assert.ok(!fs.existsSync(path.join(out, "site", "uploads")), "the symlink was not extracted");
});

test("an encrypted archive tampered with at its end is refused", async () => {
  const enc = path.join(dir, "tampered.tar.gz.enc");
  await encryptFile(await archive("plain"), enc, "a passphrase");
  await extractBackup(enc, "a passphrase", path.join(dir, "out-enc"));
  const bytes = fs.readFileSync(enc);
  bytes[bytes.length - 1] ^= 1; // the tag
  fs.writeFileSync(enc, bytes);
  await assert.rejects(extractBackup(enc, "a passphrase", path.join(dir, "out-tampered")), /Wrong passphrase, or the backup is damaged/);
});

test("the manifest can't point the database file anywhere else", async () => {
  const sha = crypto.createHash("sha256").update("{}").digest("hex");
  const file = await archive("evil", { manifest: { database: { dialect: "sqlite", file: "../../../sites/victim/theme.css", sha256: sha } } });
  await assert.rejects(extractBackup(file, null, path.join(dir, "out-evil")), /manifest is not valid/);
});

test("an archive that expands far more than a backup would is refused, and a cut one can't be read", async () => {
  const bomb = path.join(dir, "bomb.tar.gz");
  const megabytes = 1100; // past the 1 GB any archive may expand to
  const size = megabytes * 1024 * 1024;
  const header = Buffer.alloc(512);
  new tar.Header({ path: "site/big", size, type: "File", mode: 0o644, mtime: new Date(0) }).encode(header);
  const zeros = Buffer.alloc(1024 * 1024);
  await pipeline(function* () { yield header; for (let i = 0; i < megabytes; i++) yield zeros; }, zlib.createGzip({ level: 1 }), fs.createWriteStream(bomb));
  await assert.rejects(extractBackup(bomb, null, path.join(dir, "out-bomb")), /expands to more than expected/);

  const whole = await archive("cut");
  fs.truncateSync(whole, Math.floor(fs.statSync(whole).size / 2));
  await assert.rejects(extractBackup(whole, null, path.join(dir, "out-cut")), /can't be read/);
});

test("MySQL dumps: only a plain CREATE TABLE of the table itself", () => {
  const ok = { table: "Users", ddl: "CREATE TABLE `Users` (\n  `id` int NOT NULL,\n  `select` varchar(10) DEFAULT 'a;SELECT 1'\n) ENGINE=InnoDB" };
  assert.equal(checkedDdl(ok), ok.ddl);
  for (const rec of [
    { table: "Users", ddl: "DROP DATABASE other" },
    { table: "Users", ddl: "CREATE TABLE `Users` (id int) SELECT * FROM other.secrets" },
    { table: "Users", ddl: "CREATE TABLE `Users` (a int, FOREIGN KEY (a) REFERENCES `other`.`t` (id))" },
    { table: "other.Users", ddl: "CREATE TABLE `other.Users` (a int)" },
    { table: "Users", ddl: "CREATE TABLE `Users` (a int) DATA DIRECTORY = '/tmp'" },
  ]) assert.throws(() => checkedDdl(rec), /not valid/, rec.ddl);
});
