'use strict';

/**
 * Physical rename of an entity (Entity, Page, Form, View, Report, Print
 * Format, Contact Form…). Entity names are unique per tenant and are the
 * identity everywhere — folder, files, table, and every reference stored by
 * name — so a rename has to move all of them together:
 *
 *   files      apps/<app>/modules/<module>/<type>/<old-slug>/ → <new-slug>/,
 *              <slug>.def.ts / .ts|.js / -controller.ts|.js / client/<slug>-*.jsx|tsx,
 *              class names, the `name` inside the definition, and references in
 *              every app's definitions and installer.json (doc_structure options, menu pages…)
 *   database   the meta row, the table (or single values), and every column
 *              that stores an entity name (history, comments, page views,
 *              permissions, menus, child rows' parent_document…)
 *
 * Files are shared by every tenant but each tenant has its own database, so
 * the database part is also recorded in `apps/<app>/renames.json` and the
 * installer replays it on every tenant when the app is updated
 * (applyRenameToDatabase is idempotent).
 *
 * Names written in source code (getDocument("Old")…) are never rewritten:
 * they are reported as `codeUsages` for the developer to review.
 */
import fs from "fs";
import path from "pathe";
import { loopar } from "../loopar.ts";
import { fileManage } from "../file-manage.ts";
import { findSource } from "../source-files.ts";
import { DEFINITION_SUFFIX, readDefinition, writeDefinition } from "../global/definition-file.ts";

/** Keys whose string value may be an entity name, in JSON (doc_structure, installer data). */
const JSON_NAME_KEYS = new Set(["options", "entity", "for_entity", "page", "document", "parent_document"]);
/** Keys whose value may be a desk link (`/desk/<Entity>/…`). */
const JSON_LINK_KEYS = new Set(["to", "href", "link"]);
/** Database columns that store an entity name. */
const DB_NAME_COLUMNS = ["document", "page", "parent_document", "for_entity", "entity", "options"];
/** Types whose files cannot be renamed here (framework-defining). */
const NOT_RENAMABLE_TYPES = new Set(["Builder"]);

const slugOf = (name) => fileManage.folderName(name);
const classOf = (name) => fileManage.className(name);
const abs = (p) => path.join(loopar.pathRoot, p);
const metaTables = () => [...new Set(["Entity", ...Object.keys(loopar.getTypes() || {})])];

/* ------------------------------------------------------------------ JSON */

/** Rewrite references to `from` inside any JSON value (deep). Returns [value, changed]. */
export function rewriteRefs(value, from, to) {
  let changed = false;

  const linkRe = new RegExp(`^(/desk/)${from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=/|$|\\?)`);

  const walk = (node, key = null) => {
    if (typeof node === "string") {
      if (key === "doc_structure") {
        const parsed = loopar.utils.isJSON(node) ? JSON.parse(node) : null;
        if (!parsed) return node;
        const out = walk(parsed);
        return out === parsed ? node : JSON.stringify(out);
      }
      if (key && JSON_NAME_KEYS.has(key) && node === from) { changed = true; return to; }
      if (key && JSON_LINK_KEYS.has(key) && linkRe.test(node)) { changed = true; return node.replace(linkRe, `$1${to}`); }
      return node;
    }
    if (Array.isArray(node)) {
      let any = false;
      const out = node.map(n => { const r = walk(n); if (r !== n) any = true; return r; });
      return any ? out : node;
    }
    if (node && typeof node === "object") {
      let any = false;
      const out = {};
      for (const [k, v] of Object.entries(node)) {
        const r = walk(v, k);
        if (r !== v) any = true;
        out[k] = r;
      }
      return any ? out : node;
    }
    return node;
  };

  const result = walk(value);
  return [result, changed];
}

/* -------------------------------------------------------------- database */

async function hasTable(table) {
  return await loopar.db.qx().schema.hasTable(table);
}

async function hasColumn(table, column) {
  return await loopar.db.qx().schema.hasColumn(table, column);
}

/** Tables (entity name → columns) that may store entity names. */
async function referenceTables() {
  const out = [];
  for (const ref of Object.values(loopar.getRefs(null, true) || {})) {
    if (ref.is_single || ref.is_virtual) continue;
    const table = ref.__NAME__;
    const columns = (ref.__FIELDS__ || []).filter(f => DB_NAME_COLUMNS.includes(f));
    if (!columns.length || !(await hasTable(table))) continue;
    out.push({ table, columns });
  }
  return out;
}

/** knex's default prefix for the indexes of a table: "Portfolio Project" → "portfolio project_". */
const indexPrefix = (table) => `${String(table).replace(/\.|-/g, "_").toLowerCase()}_`;

/**
 * Index names follow their table (`<table>_<column>_unique`), but renaming a
 * table keeps them — and in SQLite and Postgres they are unique per
 * database, so a later entity taking the old table name could not create
 * its own. Renames the indexes of `to` still named after `from`.
 * Idempotent; an index that can't be renamed never fails the rename.
 */
export async function renameTableIndexes(from, to) {
  const db = loopar.db;
  const q = () => db.qx();
  const rowsOf = (result) => db.unwrapRawRows?.(result) ?? result?.rows ?? result ?? [];
  const oldPrefix = indexPrefix(from), newPrefix = indexPrefix(to);
  const renamed = [];
  if (oldPrefix === newPrefix) return renamed;
  const target = (name) => (String(name).toLowerCase().startsWith(oldPrefix) ? newPrefix + String(name).slice(oldPrefix.length) : null);

  try {
    if (db.isSQLiteLike) {
      // No ALTER INDEX in SQLite: drop it and run its own CREATE under the new name.
      const rows = rowsOf(await q().raw("SELECT name, sql FROM sqlite_master WHERE type = 'index' AND tbl_name = ? AND sql IS NOT NULL", [to]));
      for (const { name, sql } of rows) {
        const next = target(name);
        if (!next) continue;
        await q().raw("DROP INDEX ??", [name]);
        await q().raw(String(sql).replace(name, next).replace(/\?/g, "\\?"));
        renamed.push([name, next]);
      }
    } else if (db.isPostgresLike) {
      const rows = rowsOf(await q().raw("SELECT indexname AS name FROM pg_indexes WHERE schemaname = current_schema() AND tablename = ?", [to]));
      for (const { name } of rows) {
        const next = target(name);
        if (!next) continue;
        await q().raw("ALTER INDEX ?? RENAME TO ??", [name, next]);
        renamed.push([name, next]);
      }
    } else if (db.isMySQLLike) {
      const rows = rowsOf(await q().raw("SHOW INDEX FROM ??", [to]));
      for (const name of new Set(rows.map(r => r.Key_name))) {
        const next = target(name);
        if (!next) continue;
        await q().raw("ALTER TABLE ?? RENAME INDEX ?? TO ??", [to, name, next]);
        renamed.push([name, next]);
      }
    }
  } catch (e) {
    console.error(`[rename] indexes of "${to}" still named after "${from}":`, e.message);
  }
  return renamed;
}

/**
 * The database part of a rename, for the current tenant. Idempotent: does
 * nothing once `from` is gone and `to` exists. Runs inside a transaction
 * opened by the caller (or opens its own).
 *   { type: "Page Builder", from: "Getting Started", to: "Ren Getting Started" }
 *
 * `name_reused: true` — the app ships a NEW entity under the old name (the
 * old `Project` became `Portfolio Project` and another `Project` took its
 * place). Both names then exist on every tenant that already replayed the
 * rename, so the target existing is what marks it as applied.
 */
export async function applyRenameToDatabase({ type, from, to, name_reused = false }) {
  const q = () => loopar.db.qx();
  const metaTable = type || "Entity";
  const report = { meta: 0, table: false, references: {} };

  if (!(await hasTable(metaTable))) return report;

  const existsOld = await q()(metaTable).where({ name: from }).first();
  const existsNew = await q()(metaTable).where({ name: to }).first();
  // Already applied here (with `name_reused`, `from` now names another entity).
  // Tenants renamed before index names followed their table get them fixed.
  if (existsNew && (!existsOld || name_reused)) {
    if (await hasTable(to)) await renameTableIndexes(from, to);
    return report;
  }
  if (existsOld && existsNew) {
    throw new Error(`Cannot rename ${metaTable} "${from}": "${to}" already exists in this tenant.`);
  }

  // 1. The meta row.
  if (existsOld) report.meta = await q()(metaTable).where({ name: from }).update({ name: to });

  // 2. The table (entities that own one). On a tenant replaying the rename,
  // the boot may already have created an empty table for the new name (the
  // files say it exists): drop that shell so the data table can take the name.
  // A non-empty one is a real conflict.
  if (await hasTable(from)) {
    if (await hasTable(to)) {
      const { c } = await q()(to).count({ c: "*" }).first();
      if (Number(c) > 0) {
        throw new Error(`Cannot rename table "${from}": "${to}" already exists with ${c} rows.`);
      }
      await q().schema.dropTable(to);
    }
    await q().schema.renameTable(from, to);
    await renameTableIndexes(from, to);
    report.table = true;
  }

  // A single's values: its row of Single is named after it.
  if (await hasTable("Single") && !(await q()("Single").where({ name: to }).first("id"))) {
    await q()("Single").where({ name: from }).update({ name: to });
  }

  // 3. Columns that store entity names.
  const bump = (k, n) => { if (n) report.references[k] = (report.references[k] || 0) + n; };
  for (const { table, columns } of await referenceTables()) {
    for (const column of columns) {
      bump(`${table}.${column}`, await q()(table).where({ [column]: from }).update({ [column]: to }));
    }
  }

  // History / comments of the meta record itself: document = <type>, document_name = <name>.
  for (const table of ["Document History", "Comment"]) {
    if (await hasTable(table) && await hasColumn(table, "document_name")) {
      bump(`${table}.document_name`,
        await q()(table).where({ document: metaTable, document_name: from }).update({ document_name: to }));
    }
  }

  // Permission names embed the document: "Role-<role>-<document>-<action>".
  for (const table of ["Permission"]) {
    if (!(await hasTable(table)) || !(await hasColumn(table, "document"))) continue;
    for (const row of await q()(table).select("id", "name").where({ document: to })) {
      const name = String(row.name || "");
      const renamed = name.replace(`-${from}-`, `-${to}-`);
      if (renamed !== name) bump(`${table}.name`, await q()(table).where({ id: row.id }).update({ name: renamed }));
    }
  }

  // 4. References inside every meta row's doc_structure.
  for (const table of metaTables()) {
    if (!(await hasTable(table)) || !(await hasColumn(table, "doc_structure"))) continue;
    const rows = await q()(table).select("id", "doc_structure").where("doc_structure", "like", `%${from}%`);
    for (const row of rows) {
      const [out, changed] = rewriteRefs({ doc_structure: row.doc_structure }, from, to);
      if (changed) bump(`${table}.doc_structure`, await q()(table).where({ id: row.id }).update({ doc_structure: out.doc_structure }));
    }
  }

  return report;
}

/* ----------------------------------------------------------------- files */

function listFiles(dir) {
  try { return fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; }
}

/** Every definition (<name>.def.ts, or a not yet converted <name>.json) and installer.json of every app. */
function appJsonFiles() {
  const out = [];
  for (const app of loopar.getApps()) {
    const appDir = abs(app.appRoot);
    const installer = path.join(appDir, "installer.json");
    if (fs.existsSync(installer)) out.push(installer);
    const walk = (dir, depth) => {
      for (const e of listFiles(dir)) {
        if (e.name === "node_modules" || e.name.startsWith(".")) continue;
        const p = path.join(dir, e.name);
        if (e.isDirectory() && depth < 5) walk(p, depth + 1);
        else if (e.isFile() && [".json", DEFINITION_SUFFIX].some((ext) => path.basename(dir) + ext === e.name)) out.push(p);
      }
    };
    walk(path.join(appDir, "modules"), 0);
  }
  return out;
}

/** Source files mentioning the old name as a string literal. */
function findCodeUsages(from) {
  const needles = [`"${from}"`, `'${from}'`, `\`${from}\``];
  const out = [];
  const roots = loopar.getApps().map(a => abs(a.appRoot));
  const walk = (dir, depth) => {
    for (const e of listFiles(dir)) {
      if (e.name === "node_modules" || e.name.startsWith(".")) continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory() && depth < 8) walk(p, depth + 1);
      else if (e.isFile() && /\.(m?js|jsx|ts|tsx)$/.test(e.name)) {
        const lines = fs.readFileSync(p, "utf8").split("\n");
        lines.forEach((line, i) => {
          if (needles.some(n => line.includes(n))) out.push(`${path.relative(loopar.pathRoot, p)}:${i + 1}`);
        });
      }
    }
  };
  roots.forEach(r => walk(r, 0));
  return out;
}

/**
 * What a rename would do, without touching anything.
 * Throws on an invalid target name.
 */
export async function planRename(from, to) {
  to = String(to || "").trim();
  const ref = loopar.getRef(from);
  if (!ref) loopar.throw({ code: 404, message: `Entity "${from}" not found.` });

  const type = ref.__ENTITY__ || "Entity";
  if (NOT_RENAMABLE_TYPES.has(ref.__TYPE__)) loopar.throw(`${ref.__TYPE__} "${from}" can't be renamed.`);
  if (ref.__APP__ === "loopar" || ref.__APP__ === "core") loopar.throw(`"${from}" is a core entity and can't be renamed.`);

  if (!/^[A-Z][a-zA-Z0-9]*( [A-Z][a-zA-Z0-9]*)*$/.test(to) || to.length < 3 || to.length > 64) {
    loopar.throw(`"${to}" is not a valid entity name: words in PascalCase separated by single spaces, 3 to 64 characters.`);
  }
  if (loopar.utils.toEntityKey(to) === loopar.utils.toEntityKey(from)) {
    loopar.throw(`"${to}" is the same name as "${from}".`);
  }
  const clash = loopar.getRef(to);
  if (clash) loopar.throw(`"${to}" already exists (${clash.__ENTITY__} in app "${clash.__APP__}").`);

  const oldDir = abs(ref.__ROOT__);
  const newDir = path.join(path.dirname(oldDir), slugOf(to));
  if (fs.existsSync(newDir)) loopar.throw(`Folder ${path.relative(loopar.pathRoot, newDir)} already exists.`);

  const oldSlug = slugOf(from), newSlug = slugOf(to);
  const moves = [];
  for (const dir of [oldDir, path.join(oldDir, "client")]) {
    for (const e of listFiles(dir)) {
      if (!e.isFile()) continue;
      if (e.name.startsWith(`${oldSlug}.`) || e.name.startsWith(`${oldSlug}-`)) {
        moves.push([path.join(dir, e.name), path.join(dir, newSlug + e.name.slice(oldSlug.length))]);
      }
    }
  }

  const jsonFiles = appJsonFiles().filter(f => {
    const text = fs.readFileSync(f, "utf8");
    return text.includes(`"${from}"`) || text.includes(`/desk/${from}`) || text.includes(`\\"${from}\\"`);
  });

  return {
    type, from, to,
    app: ref.__APP__,
    ownsTable: !ref.is_single && !ref.is_virtual && ["Entity", "Builder", "Contact Form"].includes(ref.__TYPE__),
    folder: [path.relative(loopar.pathRoot, oldDir), path.relative(loopar.pathRoot, newDir)],
    files: moves.map(([a, b]) => [path.relative(loopar.pathRoot, a), path.relative(loopar.pathRoot, b)]),
    jsonFiles: jsonFiles.map(f => path.relative(loopar.pathRoot, f)),
    codeUsages: findCodeUsages(from),
    _abs: { oldDir, newDir, moves },
  };
}

function renameRecordFile(app) {
  return abs(loopar.makePath("apps", app, "renames.json"));
}

function appendRenameRecord(app, record) {
  const file = renameRecordFile(app);
  let list = [];
  try { list = JSON.parse(fs.readFileSync(file, "utf8")); } catch { list = []; }
  if (!Array.isArray(list)) list = [];
  list.push({ ...record, at: new Date().toISOString() });
  fs.writeFileSync(file, JSON.stringify(list, null, 2) + "\n");
}

/** Renames recorded by an app (replayed by the installer on update). */
export function readRenameRecords(appRoot) {
  try {
    const list = JSON.parse(fs.readFileSync(abs(path.join(appRoot, "renames.json")), "utf8"));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

/**
 * Rename an entity: files, this tenant's database, references in every
 * app's JSON, the rename record, refs and the app's installer.
 * `dryRun: true` returns the plan only.
 */
export async function renameEntity(from, to, { dryRun = false } = {}) {
  const plan = await planRename(from, to);
  const { _abs, ...publicPlan } = plan;
  if (dryRun) return publicPlan;

  const { oldDir, newDir, moves } = _abs;
  const oldClass = classOf(from), newClass = classOf(to);
  const done = []; // [from, to] file moves, for rollback

  const undoFiles = () => {
    for (const [a, b] of done.reverse()) { try { fs.renameSync(b, a); } catch { /* best effort */ } }
  };

  // 1. Files: rename inside the old folder, then move the folder.
  try {
    for (const [a, b] of moves) { fs.renameSync(a, b); done.push([a, b]); }
    fs.renameSync(oldDir, newDir); done.push([oldDir, newDir]);
  } catch (e) {
    undoFiles();
    throw e;
  }

  // 2. This tenant's database, in one transaction.
  let report;
  try {
    await loopar.db.beginTransaction();
    report = await applyRenameToDatabase({ type: plan.type, from, to });
    await loopar.db.endTransaction();
  } catch (e) {
    await loopar.db.rollbackTransaction?.();
    undoFiles();
    throw e;
  }

  // 3. File contents: class names, the entity's own definition (after the
  // model: its head names the model's class), references.
  const newSlug = slugOf(to);
  for (const file of [findSource(path.join(newDir, newSlug)), findSource(path.join(newDir, `${newSlug}-controller`))]) {
    if (!file) continue;
    const src = fs.readFileSync(file, "utf8")
      // The model's type import names the definition file by its slug.
      .replaceAll(`./${slugOf(from)}.def.ts`, `./${newSlug}.def.ts`);
    const out = src.replace(new RegExp(`\\b${oldClass}(Controller)?\\b`, "g"), (_m, c) => newClass + (c || ""));
    fs.writeFileSync(file, out);
  }
  const ownBase = path.join(newDir, newSlug);
  const own = readDefinition(ownBase);
  if (own) writeDefinition(ownBase, { ...own, name: to });
  const jsonUpdated = [];
  for (const rel of plan.jsonFiles) {
    const file = abs(rel).replace(oldDir, newDir);
    if (!fs.existsSync(file)) continue;
    if (file.endsWith(DEFINITION_SUFFIX)) {
      const base = file.slice(0, -DEFINITION_SUFFIX.length);
      const [out, changed] = rewriteRefs(readDefinition(base), from, to);
      if (changed) {
        writeDefinition(base, out);
        jsonUpdated.push(path.relative(loopar.pathRoot, file));
      }
      continue;
    }
    const text = fs.readFileSync(file, "utf8");
    const [out, changed] = rewriteRefs(JSON.parse(text), from, to);
    if (changed) {
      fs.writeFileSync(file, JSON.stringify(out, null, text.includes('\n    "') ? 4 : 2));
      jsonUpdated.push(path.relative(loopar.pathRoot, file));
    }
  }

  // 4. Record it for the other tenants, refresh refs, rebuild the installer.
  appendRenameRecord(plan.app, { type: plan.type, from, to });
  await loopar.build();
  const app = await loopar.getDocument("App", plan.app, null, { ifNotFound: null });
  if (app) await app.bump("patch");

  return { ...publicPlan, database: report, jsonUpdated };
}
