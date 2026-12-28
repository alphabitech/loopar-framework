/**
 * What the assistant may propose, whole: apps, modules, entities
 * (entity-spec.ts), pages and code. Like its entities, everything is rebuilt
 * from what is known here, and what prevents it is said so the model that
 * wrote it can correct it. Nothing is written.
 */
import fs from "node:fs";
import path from "node:path";
import { loopar, fileManage, AIStructureSchema } from "loopar";
import { codeFiles } from "loopar/core/document/entity-code";
import { codeProblems } from "loopar/core/document/code-check";
import { fieldCodeUsages } from "loopar/core/document/field-rename";
import { parseRequires } from "loopar/apps/core/modules/system/forms/installer/template";
import { elementsDict } from "loopar/core/global/element-definition";
import { checkEntities, key, list, on, text, walk } from "./entity-spec.ts";
import { withoutNumbers } from "loopar/core/ai/source-reader";
import type { EntitySpec, PlanContext } from "./entity-spec.ts";
import { fingerprint, isOpen, onlyChange } from "./open-design.ts";
import type { OpenDesign } from "./open-design.ts";
import { diffLines } from "loopar/core/ai/diff-lines";
import type { DiffLine } from "loopar/core/ai/diff-lines";

export interface AppSpec { name: string; description?: string; icon?: string; has_website?: boolean; requires?: string[] }
/** `label`: what the menu shows (Loopar keeps it in the module's description). */
export interface ModuleSpec { name: string; app: string; label?: string; icon?: string }
export interface PageSpec { action: "create" | "edit"; name: string; module?: string; purpose?: string; menu?: string; elements: any[]; base?: string; /** edit: the design it was made from (open-design.ts). */ seen?: string }
/** One source file of a document, as it will be. `hash`: of the content it was made from. */
export interface CodeSpec { entity: string; file: string; purpose?: string; content: string; hash: string; created: boolean; server: boolean; diff?: DiffLine[] }
/** What removing a field takes with it. */
export interface Loss { field: string; label: string; records: number; usages: string[] }

export interface Plan {
  summary: string;
  /** What comes after it is built, in the user's words: offered as the next message. */
  next?: string;
  apps: AppSpec[];
  modules: ModuleSpec[];
  /** Existing apps that come to need others, for what the plan links to. */
  requires: { app: string; needs: string[] }[];
  entities: (EntitySpec & { losses?: Loss[]; base?: string })[];
  pages: PageSpec[];
  code: CodeSpec[];
  /** Made from a design with changes not saved: it can only be seen in the designer. */
  unsaved?: true;
  /** It changes the one being created in the designer, which isn't in the site. */
  fresh?: true;
}

const MAX = { apps: 1, modules: 10, pages: 10, code: 12, nodes: 400, content: 200_000 };
const ICON = /^[A-Z][A-Za-z0-9]{1,40}$/;
const WORDS = /^[A-Z][a-zA-Z0-9]*( [A-Z][a-zA-Z0-9]*)*$/;
export const PAGE = "Page Builder";

const folderExists = (dir: string, name: string) => {
  // By key: "My App", "my-app" and "MyApp" would be the same folder, or read as the same app.
  try { return fs.readdirSync(dir).some((entry) => key(entry) === key(name)); } catch { return false; }
};
const structureOf = (name: string, open: OpenDesign | null = null) => (isOpen(name, open) ? open!.structure : fileManage.getStructure(loopar.getRef(name) as any) || []) as any[];

const appModules = () => loopar.db.getAll("Module", ["name", "app_name", "description"]) as Promise<{ name: string; app_name: string; description?: string }[]>;
export { appModules as modules };

/* ------------------------------------------------------------------ pages */

const pageSchema = () => AIStructureSchema(PAGE).schema.$defs.element.properties;
export const pageElements = (): string[] => [...pageSchema().element.enum];
/** What some elements need besides their texts. */
const SETTINGS: Record<string, string[]> = { row: ["layout"], link: ["to", "variant"], feature_card: ["icon"] };
/** The properties an element may be written with: the shared ones, its own texts and settings. */
export const elementProps = (element: string): string[] =>
  [...new Set([...Object.keys(pageSchema().data.properties), ...Object.keys(elementsDict[element]?.def?.content ?? {}), ...(SETTINGS[element] ?? [])])];

/** A page's design as it can be saved; `old`: the nodes it has, whose own style stays. */
function checkElements(raw: unknown, old: Map<string, any>, say: (m: string) => void) {
  const allowed = new Set(pageElements());
  const seen = new Set<string>();
  let count = 0;
  const visit = (nodes: unknown, parent: string | null): any[] => list(nodes).flatMap((n) => {
    if (++count > MAX.nodes) return [];
    const element = String(n?.element ?? "").toLowerCase();
    if (!allowed.has(element)) { say(`there is no element "${text(n?.element, 60)}": use those of the topic pages.`); return []; }
    if (parent && !elementIsDroppable(parent)) { say(`${parent} holds no elements: put ${element} next to it.`); return []; }
    const kept = typeof n.node === "string" && !seen.has(n.node) ? old.get(n.node) : null;
    if (kept) seen.add(n.node);
    const known = new Set(elementProps(element));
    const data: Record<string, any> = kept?.element === element ? { ...kept.data } : {};
    for (const [prop, value] of Object.entries(n.data ?? {})) {
      if (!known.has(prop) || value === null || value === undefined) continue;
      if (prop === "layout" && !/^\[\d{1,3}(,\d{1,3}){0,5}\]$/.test(String(Array.isArray(value) ? JSON.stringify(value) : value).replace(/\s/g, ""))) { say('row.layout is its columns, like "[50,50]".'); continue; }
      if (prop === "layout") { data.layout = (Array.isArray(value) ? JSON.stringify(value) : String(value)).replace(/\s/g, ""); continue; }
      if (typeof value === "object") { say(`${element}.${prop} is a text, not an object.`); continue; }
      data[prop] = typeof value === "boolean" ? Number(value) : typeof value === "string" ? value.slice(0, 20_000) : value;
    }
    const children = visit(n.elements, element);
    return [{ ...(kept ? { node: n.node } : {}), element, data, ...(children.length ? { elements: children } : {}) }];
  });
  const elements = visit(raw, null);
  if (count > MAX.nodes) say(`at most ${MAX.nodes} elements in a page.`);
  if (!elements.length) say("the page is empty.");
  return elements;
}

/** A page as the assistant reads it: its nodes, and only their texts and settings. */
export function readPage(name: string, open: OpenDesign | null = null) {
  const strip = (nodes: any[]): any[] => list(nodes).map((n) => {
    const known = elementProps(n.element);
    return {
      node: n.node, element: n.element,
      data: Object.fromEntries(Object.entries(n.data ?? {}).filter(([k, v]) => known.includes(k) && v !== "" && v !== null)),
      ...(n.elements?.length ? { elements: strip(n.elements) } : {}),
    };
  });
  return strip(structureOf(name, open));
}

/* ------------------------------------------------------------------- code */

/** `loopar.getDocument("X"`, `loopar.db.count("X"`, `loopar.call("X"`…: X. */
const ENTITY_CALL = /\bloopar\s*\.\s*(?:db\s*\.\s*)?(?:getDocument|newDocument|getList|getAll|getValue|count|hasTable|call)\(\s*(["'`])([^"'`$]+)\1/g;

const entitiesInCode = (code: string) => [...code.matchAll(ENTITY_CALL)].map((m) => m[2]);
const added = (diff: DiffLine[] = []) => diff.filter((l) => l.t === "+").map((l) => l.s).join("\n");

/** The source files of a document of an installed app. */
export function sourceOf(name: string) {
  const ref = loopar.getRef(name) as any;
  if (!ref?.__ROOT__) return null;
  const folder = ref.__ROOT__.replace(/^\/+/, "");
  const dir = path.join(loopar.pathRoot, folder);
  const options = { builtWith: ref.__ENTITY__ || "Entity", isChild: !!Number(ref.is_child) };
  return { name: ref.__NAME__ as string, folder, dir, options, files: codeFiles(dir, options) };
}

async function checkCode(given: any[], planned: Set<string>, problems: string[]) {
  const specs: CodeSpec[] = [];
  const byDocument = new Map<string, { folder: string; changes: Record<string, string> }>();

  for (const c of given.slice(0, MAX.code)) {
    const name = text(c?.entity, 100);
    const say = (m: string) => problems.push(`code of ${name || "(no entity)"}, ${text(c?.file, 100) || "(no file)"}: ${m}`);
    if (planned.has(key(name)) && !loopar.getRef(name)) { say("the entity isn't built yet. Propose it without code now and say in `next` that its code comes after."); continue; }
    if (planned.has(key(name))) { say("the plan also changes this entity: its code comes after it is built. Say so in `next`."); continue; }
    const source = sourceOf(name);
    if (!source) { say("it doesn't exist."); continue; }
    const current = source.files.find((f) => f.file === c.file);
    if (!current?.editable) { say(`its files are ${source.files.filter((f) => f.editable).map((f) => f.file).join(", ")}.`); continue; }
    if (specs.some((s) => s.entity === source.name && s.file === c.file)) { say("it is twice in the plan."); continue; }

    let content: string;
    // From the browser: what the user approved, made from the file as it was then.
    if (typeof c.hash === "string" && c.hash !== current.hash) { say("the file changed since the plan was made: ask for it again."); continue; }
    if (typeof c.content === "string") content = c.content;
    else {
      content = current.content;
      let wrong = false;
      for (const given of list(c.edits)) {
        // Copied from what it read, with its line numbers.
        const plain = (v: unknown) => (typeof v === "string" ? withoutNumbers(v) : v);
        const e = { old: plain(given?.old), new: plain(given?.new) };
        const parts = typeof e?.old === "string" && e.old ? content.split(e.old) : [];
        if (parts.length !== 2) { say(`the text to replace must be in the file exactly once${parts.length ? ` (it is ${parts.length - 1} times)` : ""}: ${JSON.stringify(cutLine(e?.old))}. Read it again with read_code.`); wrong = true; break; }
        content = parts.join(String(e.new ?? ""));
      }
      if (wrong) continue;
      if (!list(c.edits).length) { say("it needs `content` (a new file) or `edits`."); continue; }
    }
    if (content.length > MAX.content) { say("it is too long."); continue; }
    if (!content.endsWith("\n")) content += "\n";
    if (current.exists && content === current.content) { say("it changes nothing."); continue; }

    const diff = diffLines(current.exists ? current.content : "", content);
    // The types accept any name here: an entity that isn't in the site would only fail when it runs.
    const missing = entitiesInCode(added(diff)).filter((n) => !loopar.getRef(n));
    if (missing.length) { say(`it uses ${[...new Set(missing)].map((n) => `"${n}"`).join(", ")}, not an entity of this site.`); continue; }

    specs.push({
      entity: source.name, file: c.file, purpose: text(c.purpose) || undefined, content, hash: current.hash,
      created: !current.exists, server: !c.file.startsWith("client/"),
      diff,
    });
    const doc = byDocument.get(source.name) ?? { folder: source.folder, changes: {} };
    doc.changes[c.file] = content;
    byDocument.set(source.name, doc);
  }

  // Only once everything else is right: the check takes a second per document.
  if (!problems.length) {
    for (const [name, { folder, changes }] of byDocument) {
      const { issues } = await codeProblems(loopar.pathRoot, folder, changes);
      for (const i of issues.slice(0, 15)) problems.push(`code of ${name}, ${i.file} line ${i.line}: ${i.message} → ${cutLine(changes[i.file].split("\n")[i.line - 1])}`);
    }
  }
  return specs;
}
const cutLine = (s: unknown) => { const t = String(s ?? "").trim(); return t.length > 160 ? `${t.slice(0, 160)}…` : t; };

/* --------------------------------------------------------------- changed since */

/** The definition of an entity or page, as it is in its file now: what a change to it is made from. */
const baseOf = (name: string) => sourceOf(name)?.files.find((f) => f.file.endsWith(".def.ts"))?.hash;

/** What a plan changes that isn't as it was when it was made: building it would write over that. `created`: also what it creates and is there now. */
export function changedSince(plan: Plan, { created = true } = {}): string[] {
  const documents = [...list(plan.entities), ...list(plan.pages)]
    .filter((d) => (d.action === "create" ? created && loopar.getRef(d.name) : d.base && d.base !== baseOf(d.name))).map((d) => d.name);
  const files = list(plan.code).filter((c) => typeof c.hash === "string" && sourceOf(c.entity)?.files.find((f) => f.file === c.file)?.hash !== c.hash).map((c) => `${c.entity}, ${c.file}`);
  return [...documents, ...files];
}

/* ------------------------------------------------------------------- plan */

const lossesOf = async (spec: EntitySpec, open: OpenDesign | null): Promise<Loss[]> => {
  const nodes = [...walk(structureOf(spec.name, open))].map((h) => h.node);
  const stored = !Number((loopar.getRef(spec.name) as any)?.is_single) && await loopar.db.hasTable(spec.name);
  return Promise.all((spec.remove ?? []).map(async (field) => {
    const node = nodes.find((n) => n?.data?.name === field);
    let records = 0;
    if (stored && fieldHasColumn(node) && node.element !== FORM_TABLE) {
      const row = await loopar.db.qx()(spec.name).whereNotNull(field).count({ n: "*" }).first().catch(() => null);
      records = Number(row?.n) || 0;
    }
    return { field, label: node?.data?.label || field, records, usages: (fieldCodeUsages({ entity: spec.name, from: field }) as string[]).filter((u) => !u.includes(".def.ts")).slice(0, 8) };
  }));
};

/**
 * The apps, already there, whose entities or code come to use another app's:
 * in a site without that one they wouldn't work, so they must require it. The
 * framework needs nobody, and two apps can't need each other.
 */
async function newRequires(plan: Plan, modules: { name: string; app_name: string }[]) {
  const rows = await loopar.db.getAll("App", ["name", "requires"]) as { name: string; requires?: string }[];
  const requires = new Map(rows.map((r) => [r.name, parseRequires(r.requires)]));
  const appOf = (entity: string) => (loopar.getRef(entity) as any)?.__APP__ as string | undefined;
  const reaches = (from: string, to: string, seen = new Set<string>()): boolean => {
    if (from === to) return true;
    if (seen.has(from)) return false;
    seen.add(from);
    return (requires.get(from) ?? []).some((next) => reaches(next, to, seen));
  };

  const wanted = new Map<string, Set<string>>();
  const use = (app: string | undefined, entity: string) => {
    const other = appOf(entity);
    if (!app || !other || other === app || ["loopar", "core"].includes(other) || !requires.has(app) || reaches(app, other)) return;
    wanted.set(app, (wanted.get(app) ?? new Set()).add(other));
  };
  for (const e of plan.entities) {
    const app = e.module ? modules.find((m) => m.name === e.module)?.app_name ?? plan.modules.find((m) => m.name === e.module)?.app : appOf(e.name);
    for (const f of e.fields) if (f.entity) use(app, f.entity);
  }
  for (const c of plan.code) for (const entity of entitiesInCode(added(c.diff))) use(appOf(c.entity), entity);

  const problems: string[] = [];
  for (const [app, needs] of wanted) {
    for (const other of needs) {
      if (app === "loopar") problems.push(`The framework (loopar) can't use entities of ${other}: it runs in sites without it. Put this in another app.`);
      else if (reaches(other, app)) problems.push(`${app} can't use entities of ${other}: ${other} already requires ${app}. Put this in ${other}.`);
    }
  }
  return { problems, requires: [...wanted].map(([app, needs]) => ({ app, needs: [...needs] })) };
}

/** The plan as it can be built, and everything that prevents it. `open`: the design on the screen, which it is made from. */
export async function checkPlan(raw: any, open: OpenDesign | null = null): Promise<{ plan: Plan; problems: string[] }> {
  const problems: string[] = [];
  const plan: Plan = { summary: text(raw?.summary, 2000), next: text(raw?.next, 300) || undefined, apps: [], modules: [], requires: [], entities: [], pages: [], code: [] };
  const modules = await appModules();
  for (const kind of ["apps", "modules", "pages", "code"] as const) {
    if (list(raw?.[kind]).length > MAX[kind]) problems.push(`A plan has at most ${MAX[kind]} ${kind}: split it.`);
  }
  const icon = (v: unknown) => (ICON.test(String(v ?? "")) ? String(v) : undefined);

  const installed = new Map(((await loopar.db.getAll("App", ["name"])) as { name: string }[]).map((a) => [key(a.name), a.name]));
  for (const a of list(raw?.apps).slice(0, MAX.apps)) {
    const name = text(a?.name, 60);
    if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(name) || name.length < 2 || name.length > 40) problems.push(`app ${name}: its name is 2 to 40 lowercase letters, digits and dashes (field-service).`);
    else if (installed.has(key(name)) || folderExists(path.join(loopar.pathRoot, "apps"), name)) problems.push(`app ${name}: there is one with that name on this server. Use its modules, or another name.`);
    else if (modules.some((m) => key(m.name) === key(name))) problems.push(`app ${name}: a module already has that name, and the app makes one with its own. Use another name.`);
    else plan.apps.push({ name, description: text(a.description, 200) || undefined, icon: icon(a.icon), ...(on(a.has_website) ? { has_website: true } : {}) });
  }

  for (const m of list(raw?.modules).slice(0, MAX.modules)) {
    const name = text(m?.name, 60);
    const app = plan.apps.find((a) => key(a.name) === key(m?.app))?.name ?? installed.get(key(m?.app));
    // The app makes this one itself.
    if (app && plan.apps.some((a) => a.name === app) && key(name) === key(app)) continue;
    if (!WORDS.test(name) || name.length > 40) problems.push(`module ${name}: its name is words of letters and digits, each starting with a capital (Field Work).`);
    else if (!app) problems.push(`module ${name}: the app "${text(m?.app, 60)}" isn't installed and isn't in the plan.`);
    else if (modules.some((x) => key(x.name) === key(name)) || plan.modules.some((x) => key(x.name) === key(name))) problems.push(`module ${name}: there is one with that name. Module names are unique in the site.`);
    else plan.modules.push({ name, app, label: text(m.label, 40) || undefined, icon: icon(m.icon) });
  }

  const moduleNames = [...modules.map((m) => m.name), ...plan.modules.map((m) => m.name), ...plan.apps.map((a) => a.name)];
  const moduleOf = (name: unknown) => moduleNames.find((m) => key(m) === key(name)) ?? null;
  const ctx: PlanContext = {
    module: moduleOf,
    entity: (name) => {
      const ref = name ? loopar.getRef(name) as any : null;
      // The one being created: to change it, as if it were there.
      if (!ref && open?.creating === "Entity" && isOpen(name, open) && list(raw?.entities).some((e) => e?.action === "edit" && isOpen(e.name, open))) return { name: open.name, type: "Entity", is_child: false, is_single: false, structure: open.structure };
      return ref && { name: ref.__NAME__, type: ref.__ENTITY__ || "Entity", is_child: !!Number(ref.is_child), is_single: !!Number(ref.is_single), structure: structureOf(ref.__NAME__, open) };
    },
  };
  const checked = checkEntities(list(raw?.entities), ctx);
  plan.entities = checked.entities;
  problems.push(...checked.problems);

  const names = new Set(plan.entities.map((e) => key(e.name)));
  for (const p of list(raw?.pages).slice(0, MAX.pages)) {
    const name = text(p?.name, 100);
    const say = (m: string) => problems.push(`page ${name}: ${m}`);
    const ref = loopar.getRef(name) as any;
    // A page is written whole: the one being created is still to be created.
    const drawing = open?.creating === PAGE && !ref && list(raw?.pages).length === 1;
    const edit = p?.action === "edit" && !drawing;
    if (!edit && !drawing && p?.action !== "create") say('its action is "create" or "edit".');
    if (edit && ref?.__ENTITY__ !== PAGE) { say("there is no page with that name."); continue; }
    if (!edit && (ref || names.has(key(name)))) { say("there is already something with that name."); continue; }
    if (!edit && (!WORDS.test(name) || name.length < 3 || name.length > 64)) say("its name is words of letters and digits, each starting with a capital (About Us).");
    const module = edit ? undefined : moduleOf(p?.module);
    if (!edit && !module) say(`the module "${text(p?.module)}" doesn't exist.`);
    names.add(key(name));
    const old = new Map([...walk(edit ? structureOf(name, open) : drawing ? open!.structure : [])].filter((h) => h.node?.node).map((h) => [h.node.node, h.node]));
    plan.pages.push({
      action: edit ? "edit" : "create", name: edit ? ref.__NAME__ : name, ...(module ? { module } : {}),
      purpose: text(p.purpose) || undefined, ...(p.menu && !edit ? { menu: text(p.menu, 60) } : {}),
      elements: checkElements(p?.elements, old, say),
      ...(edit ? { seen: fingerprint(structureOf(name, open)) } : drawing ? { seen: fingerprint(open!.structure) } : {}),
    });
  }

  plan.code = await checkCode(list(raw?.code), names, problems);

  if (!problems.length && !plan.apps.length && !plan.modules.length && !plan.entities.length && !plan.pages.length && !plan.code.length) problems.push("The plan has nothing in it.");
  if (!problems.length) {
    for (const d of [...plan.entities, ...plan.pages]) if (d.action === "edit") d.base = baseOf(d.name);
    for (const e of plan.entities) if (e.remove?.length && !(open?.creating && isOpen(e.name, open))) e.losses = await lossesOf(e, open);
    // An app needs the ones whose entities it links to.
    for (const app of plan.apps) {
      const own = new Set([app.name, ...plan.modules.filter((m) => m.app === app.name).map((m) => m.name)]);
      const needs = plan.entities.filter((e) => e.module && own.has(e.module)).flatMap((e) => e.fields)
        .map((f) => f.entity && (loopar.getRef(f.entity) as any)?.__APP__).filter((a) => a && a !== "loopar" && a !== "core");
      if (needs.length) app.requires = [...new Set(needs as string[])];
    }
    const found = await newRequires(plan, modules);
    plan.requires = found.requires;
    problems.push(...found.problems);
  }
  if (open?.unsaved && [...plan.entities, ...plan.pages].some((d) => d.action === "edit" && d.name === open.name)) {
    if (onlyChange(plan)) Object.assign(plan, { unsaved: true, ...(open.creating ? { fresh: true } : {}) });
    else problems.push(`"${open.name}" has changes in the designer that aren't saved, so a plan that changes it can't have anything else. Propose only its change and say the rest in \`next\`, or ask the user to save it first.`);
  }
  return { plan, problems };
}
