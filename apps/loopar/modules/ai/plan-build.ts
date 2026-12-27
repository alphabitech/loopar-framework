/**
 * Builds a plan the user approved (plan-spec.ts), with the models the desk
 * uses, and takes back what it built.
 *
 * Every step is noted in `sites/<site>/assistant/<id>.json` as it is done, with
 * what was there before. Undoing goes back over them, all or nothing: it is
 * refused when something was used or changed since. What it takes out of apps/
 * is moved to backups/assistant/<id>/, never deleted.
 */
import fs from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { loopar, fileManage, Helpers, __ } from "loopar";
import { jobStep, jobProgress } from "loopar/core/jobs/jobs";
import { CORE_RUN, saveCode } from "loopar/core/document/entity-code";
import { parseRequires } from "loopar/apps/core/modules/system/forms/installer/template";
import { structureHash } from "loopar/core/global/definition-file";
import { applyFields, buildOrder, key, newDefinition } from "./entity-spec.ts";
import { withIds } from "./open-design.ts";
import { PAGE, sourceOf } from "./plan-spec.ts";
import type { Plan } from "./plan-spec.ts";

export type Kind = "app" | "module" | "entity" | "page" | "code";
export interface Built { kind: Kind; name: string; action: "create" | "edit"; file?: string }
/** `restart`: server code was saved, and this is the run of the core that doesn't have it. */
export interface BuildResult { built: Built[]; failed: { name: string; error: string } | null; undo?: string; restart?: string }

type Step =
  | { kind: "app"; name: string }
  | { kind: "module"; name: string; app: string }
  | { kind: "requires"; name: string; before: string | null; after: string }
  /** Created: where it is. Changed: what it was, and how it was left. */
  | { kind: "entity" | "page"; name: string; created: boolean; folder?: string; before?: Record<string, any>; after?: string }
  | { kind: "code"; name: string; file: string; before: string | null; after: string };

const KEEP = 20;
const isField = (node: any) => fieldIsWritable(node) as boolean;
const newId = () => Helpers.randomString(12) as string;
const plain = (e: any) => String(e?.message || e).replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]*>/g, "");
/** A database error starts with its whole statement and ends with the reason. */
const brief = (s: string) => (s.length > 600 ? `${s.slice(0, 150)} … ${s.slice(-400)}` : s);
const hashOf = (content: string) => createHash("sha1").update(content).digest("hex");
const structure = (name: string) => (fileManage.getStructure(loopar.getRef(name) as any) || []) as any[];
const parsed = (v: any) => structuredClone((typeof v === "string" ? JSON.parse(v || "[]") : v) || []) as any[];
const typeOf = (kind: "entity" | "page") => (kind === "page" ? PAGE : "Entity");

/* ---------------------------------------------------------------- journal */

const journalDir = () => path.join(loopar.tenantPath, "assistant");
const ID = /^[a-z0-9-]{8,40}$/;

function journal(id: string) {
  const file = path.join(journalDir(), `${id}.json`);
  const steps: Step[] = [];
  return {
    steps,
    add(step: Step) {
      steps.push(step);
      fs.mkdirSync(journalDir(), { recursive: true });
      fs.writeFileSync(file, JSON.stringify({ at: new Date().toISOString(), steps }), { mode: 0o600 });
      const old = fs.readdirSync(journalDir()).filter((f) => f.endsWith(".json"))
        .map((f) => ({ f, t: fs.statSync(path.join(journalDir(), f)).mtimeMs })).sort((a, b) => b.t - a.t).slice(KEEP);
      for (const { f } of old) fs.rmSync(path.join(journalDir(), f), { force: true });
    },
  };
}

/* ------------------------------------------------------------------ build */

/** New nodes get their id, as the designer gives it. */

/**
 * Builds the plan in order: what others need, first. It stops at the first
 * part that can't be saved and says which: what was built before it stays.
 */
export async function buildPlan(plan: Plan): Promise<BuildResult> {
  const id = randomUUID();
  const log = journal(id);
  const built: Built[] = [];
  const total = plan.apps.length + plan.modules.length + plan.entities.length + plan.pages.length + plan.code.length;
  let restart = false;

  const step = async (kind: Kind, name: string, action: "create" | "edit", run: () => Promise<void>, file?: string) => {
    jobStep(__(action === "edit" ? "Changing {0}" : "Creating {0}", [file ? `${name}, ${file}` : name]));
    await run();
    built.push({ kind, name, action, ...(file ? { file } : {}) });
    jobProgress(built.length, total);
  };
  const create = async (kind: "entity" | "page", name: string, data: Record<string, any>) => {
    await (await loopar.newDocument(typeOf(kind), data)).save();
    log.add({ kind, name, created: true, folder: (loopar.getRef(name) as any)?.__ROOT__ ?? "" });
  };
  const edit = async (kind: "entity" | "page", name: string, change: (doc: any) => void) => {
    const doc = await loopar.getDocument(typeOf(kind), name) as any;
    const before = { doc_structure: JSON.stringify(parsed(doc.doc_structure)), search_fields: doc.search_fields ?? null, title_fields: doc.title_fields ?? null };
    change(doc);
    await doc.save();
    log.add({ kind, name, created: false, before, after: structureHash(structure(name)) });
  };

  let current = "";
  try {
    for (const a of plan.apps) {
      current = a.name;
      await step("app", a.name, "create", async () => {
        const doc = await loopar.newDocument("App", {
          name: a.name, description: a.description || a.name, icon: a.icon || "LayoutGrid", has_website: a.has_website ? 1 : 0, requires: (a.requires ?? []).join(", "),
          autor: loopar.currentUser?.email ?? loopar.auth.user(),
        });
        await doc.save();
        log.add({ kind: "app", name: a.name });
      });
    }
    for (const m of plan.modules) {
      current = m.name;
      await step("module", m.name, "create", async () => {
        await (await loopar.newDocument("Module", { name: m.name, app_name: m.app, description: m.label || m.name, icon: m.icon || "Folder", in_sidebar: 1 })).save();
        log.add({ kind: "module", name: m.name, app: m.app });
      });
    }
    // Before what uses them is there.
    for (const { app, needs } of plan.requires ?? []) {
      current = app;
      const doc = await loopar.getDocument("App", app) as any;
      const before = doc.requires ?? null;
      doc.requires = [...new Set([...parseRequires(before), ...needs])].join(", ");
      await doc.save();
      log.add({ kind: "requires", name: app, before, after: doc.requires });
    }
    for (const spec of buildOrder(plan)) {
      current = spec.name;
      await step("entity", spec.name, spec.action, async () => {
        if (spec.action === "create") {
          const definition = newDefinition(spec, newId);
          return create("entity", spec.name, { ...definition, doc_structure: JSON.stringify(definition.doc_structure) });
        }
        return edit("entity", spec.name, (doc) => {
          doc.doc_structure = applyFields(parsed(doc.doc_structure), spec, newId, isField);
          // A list or a search over a field that is gone would fail.
          for (const setting of ["search_fields", "title_fields"]) {
            if (!spec.remove?.length || !doc[setting]) continue;
            doc[setting] = String(doc[setting]).split(",").map((f) => f.trim()).filter((f) => f && !spec.remove!.includes(f)).join(",") || "name";
          }
        });
      });
    }
    for (const p of plan.pages) {
      current = p.name;
      const elements = withIds(p.elements);
      await step("page", p.name, p.action, () => (p.action === "create"
        ? create("page", p.name, { name: p.name, module: p.module, enable_history: 0, enable_comments: 0, doc_structure: JSON.stringify(elements) })
        : edit("page", p.name, (doc) => { doc.doc_structure = elements; })));
    }
    await buildMenus(plan);
    for (const c of plan.code) {
      current = `${c.entity}, ${c.file}`;
      await step("code", c.entity, c.created ? "create" : "edit", async () => {
        const source = sourceOf(c.entity);
        const before = source?.files.find((f) => f.file === c.file && f.exists)?.content ?? null;
        const r = saveCode(source!.dir, { file: c.file, content: c.content, hash: c.hash }, source!.options);
        if (!r.saved) throw new Error("issue" in r ? r.issue.message : "the file changed since the plan was made.");
        log.add({ kind: "code", name: c.entity, file: c.file, before, after: r.hash });
        restart ||= c.server;
      }, c.file);
    }
  } catch (e) {
    console.error(`[assistant] ${current} could not be saved:`, e?.message || e);
    return { built, failed: { name: current, error: brief(plain(e)) }, ...(log.steps.length ? { undo: id } : {}), ...(restart ? { restart: CORE_RUN } : {}) };
  }
  return { built, failed: null, undo: id, ...(restart ? { restart: CORE_RUN } : {}) };
}

/** The menu of a new app's website: the pages the plan puts in it. */
async function buildMenus(plan: Plan) {
  for (const app of plan.apps) {
    const modules = new Set([app.name, ...plan.modules.filter((m) => m.app === app.name).map((m) => m.name)]);
    const pages = plan.pages.filter((p) => p.menu && p.module && modules.has(p.module));
    if (!pages.length) continue;
    const doc = await loopar.getDocument("App", app.name) as any;
    doc.menu_items = pages.map((p) => ({ page: p.name, link: p.menu }));
    await doc.save();
  }
}

/* ------------------------------------------------------------------- undo */

const recordsOf = async (name: string) => {
  const ref = loopar.getRef(name) as any;
  if (!ref) return 0;
  if (Number(ref.is_single)) return Number(await loopar.db.count("Document Single Values", { document: name })) || 0;
  if (!await loopar.db.hasTable(name)) return 0;
  const row = await loopar.db.qx()(name).count({ n: "*" }).first();
  return Number(row?.n) || 0;
};

/** Why it can't be taken back, or nothing. */
async function undoProblems(steps: Step[]) {
  const problems: string[] = [];
  const mine = new Set(steps.filter((s) => (s.kind === "entity" || s.kind === "page") && s.created).map((s) => s.name));
  const modules = new Set(steps.flatMap((s) => (s.kind === "module" || s.kind === "app" ? [key(s.name)] : [])));
  // The last step of each file or entity says how it was left.
  const last = new Map<string, Step>();
  for (const s of steps) last.set(s.kind === "code" ? `${s.name}/${s.file}` : `${s.kind}:${s.name}`, s);

  for (const s of last.values()) {
    if (s.kind === "code") {
      const now = sourceOf(s.name)?.files.find((f) => f.file === s.file && f.exists);
      if (!now || hashOf(now.content) !== s.after) problems.push(`${s.name}: ${s.file} changed since.`);
    } else if (s.kind === "entity" || s.kind === "page") {
      if (!loopar.getRef(s.name)) problems.push(`${s.name} no longer exists.`);
      else if (s.created) {
        const records = await recordsOf(s.name);
        if (records) problems.push(`${s.name} already has ${records} record(s).`);
      } else if (structureHash(structure(s.name)) !== s.after) problems.push(`${s.name} changed since.`);
    }
  }
  for (const ref of Object.values(loopar.getRefs()) as any[]) {
    if (mine.has(ref.__NAME__)) continue;
    if (modules.has(key(ref.__MODULE__))) problems.push(`${ref.__NAME__} was added to ${ref.__MODULE__} since.`);
    else if (Object.values(ref.__FIELD_META__ ?? {}).length && mine.size) {
      const uses = loopar.utils.fieldList(structure(ref.__NAME__)).find((f: any) => [CONNECTION, FORM_TABLE].includes(f.element) && mine.has(String(f.data?.options ?? "").split("\n")[0].split(":")[0]));
      // An edit of the same build put it there: it goes back too.
      if (uses && !steps.some((s) => s.kind === "entity" && s.name === ref.__NAME__)) problems.push(`${ref.__NAME__} uses ${uses.data.options}.`);
    }
  }
  return problems;
}

/** Out of apps/, to a folder of its own: recoverable, and nothing loads it. */
function setAside(id: string, folder: string) {
  const from = path.join(loopar.pathRoot, folder);
  if (!folder.replace(/^\/+/, "").startsWith("apps/") || !fs.existsSync(from)) return;
  const to = path.join(loopar.pathRoot, "backups", "assistant", id, folder);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.renameSync(from, to);
}

/** Takes back a build. All of it, or an error that says what prevents it. */
export async function undoPlan(id: string): Promise<{ id: string; undone: string[]; touched: { kind: Kind; name: string }[]; restart?: string }> {
  const file = path.join(journalDir(), `${id}.json`);
  if (!ID.test(id) || !fs.existsSync(file)) throw new Error("There is nothing to undo: it was undone already, or it is too old.");
  const { steps } = JSON.parse(fs.readFileSync(file, "utf8")) as { steps: Step[] };
  jobStep(__("Checking that nothing was used"));
  const problems = await undoProblems(steps);
  if (problems.length) throw new Error(`It can't be undone: ${problems.slice(0, 6).join(" ")}`);

  const undone: string[] = [];
  let restart = false;
  // A new app takes everything of its own with it.
  const apps = new Set(steps.filter((s) => s.kind === "app").map((s) => s.name));
  const appOf = (s: Step) => (s.kind === "module" ? s.app : (s.kind === "entity" || s.kind === "page") ? (loopar.getRef(s.name) as any)?.__APP__ : null);

  for (const s of [...steps].reverse()) {
    jobStep(__("Undoing {0}", [s.kind === "code" ? `${s.name}, ${s.file}` : s.name]));
    if (s.kind === "code") {
      const target = path.join(sourceOf(s.name)!.dir, s.file);
      if (s.before === null) fs.rmSync(target, { force: true }); else fs.writeFileSync(target, s.before);
      restart ||= !s.file.startsWith("client/");
    } else if (s.kind === "app") {
      await (await loopar.getDocument("App", s.name) as any).unInstall();
      setAside(id, `apps/${s.name}`);
      // The uninstall leaves the tables, which nobody used (undoProblems).
      for (const e of steps) if (e.kind === "entity" && e.created) await dropEmpty(e.name);
      await loopar.build();
    } else if (s.kind === "requires") {
      const doc = await loopar.getDocument("App", s.name) as any;
      // Someone may have added others since: only what this build added goes.
      const mine = parseRequires(s.after).filter((a) => !parseRequires(s.before).includes(a));
      doc.requires = parseRequires(doc.requires).filter((a) => !mine.includes(a)).join(", ");
      await doc.save();
      continue;
    } else if (apps.has(appOf(s))) {
      // Its records and its folder go with the app.
    } else if (s.kind === "module") {
      const doc = await loopar.getDocument("Module", s.name) as any;
      await doc.delete();
      setAside(id, `apps/${s.app}/modules/${s.name.replaceAll(/\s+/g, "-").toLowerCase()}`);
      await loopar.build();
    } else if (s.created) {
      const app = appOf(s);
      await (await loopar.getDocument(typeOf(s.kind), s.name) as any).delete();
      setAside(id, s.folder);
      if (s.kind === "entity") await dropEmpty(s.name);
      await loopar.build();
      if (app) await (await loopar.getDocument("App", app) as any).buildInstaller();
    } else {
      const doc = await loopar.getDocument(typeOf(s.kind), s.name) as any;
      doc.doc_structure = JSON.parse(s.before.doc_structure);
      doc.search_fields = s.before.search_fields;
      doc.title_fields = s.before.title_fields;
      await doc.save();
    }
    undone.push(s.kind === "code" ? `${s.name}, ${s.file}` : s.name);
  }
  fs.rmSync(file, { force: true });
  return { id, undone, touched: steps.flatMap((s) => (s.kind === "requires" ? [] : [{ kind: s.kind, name: s.name }])), ...(restart ? { restart: CORE_RUN } : {}) };
}

async function dropEmpty(table: string) {
  if (!await loopar.db.hasTable(table)) return;
  const row = await loopar.db.qx()(table).count({ n: "*" }).first();
  if (!Number(row?.n)) await loopar.db.qx().schema.dropTable(table);
}
