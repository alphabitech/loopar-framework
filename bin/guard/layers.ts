#!/usr/bin/env bun
/**
 * Layer guard: code may only know the layers below it.
 *
 *   framework (packages/*, apps/loopar, bin, test)  ←  erp  ←  staffing, flooring, gym…
 *
 * The layers come from each app's installer.json `requires` (transitively):
 * the framework may name no app; an app may name itself and what it requires.
 * Comments are ignored; only string literals are read (import specifiers,
 * paths, app names, entity names), so a comment like "e.g. the erp's
 * Invoice" is fine and `ensureAppInstalled("erp")` in the framework is not.
 *
 *   bun run check guard        # the framework
 *   bun run check guard erp gym  # those apps
 *   bun run check guard --all  # the framework and every app
 *
 * The apps have their own repos and aren't in a framework checkout (CI): there
 * only the rule that needs no app list runs — no path into apps/<any app>.
 * The full check (app and entity names) runs where the apps are on disk.
 *
 * Accepted exceptions live in bin/guard/allow.json, each with its reason.
 * Exit code 1 when anything is found.
 */
// TypeScript 7 (native) has no JS parser API; @babel/parser is already in the tree.
import { parse } from "@babel/parser";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const root = process.cwd();
const FRAMEWORK = "loopar";
const CODE = /\.(ts|tsx|js|jsx|mjs|cjs)$/;
const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "build", "uploads", ".loopar"]);

type Finding = { file: string; line: number; rule: string; literal: string; detail: string };
type Allow = { file: string; literal: string; reason: string };

// ── layers ────────────────────────────────────────────────────────────────
const appsDir = join(root, "apps");
const requires = new Map<string, string[]>();
for (const name of readdirSync(appsDir)) {
  if (name === FRAMEWORK) continue;
  const file = join(appsDir, name, "installer.json");
  if (!existsSync(file)) continue;
  let req = "";
  try {
    const json = JSON.parse(readFileSync(file, "utf8"));
    req = json?.documents?.[`App:${name}`]?.requires ?? "";
  } catch {}
  requires.set(name, String(req).split(/[\s,]+/).filter(Boolean));
}
const onDisk = new Set(requires.keys());
const appNames = [...requires.keys()];

function allowedFor(owner: string): Set<string> {
  const out = new Set<string>();
  if (owner === FRAMEWORK) return out;
  const stack = [owner];
  while (stack.length) {
    const a = stack.pop()!;
    if (out.has(a)) continue;
    out.add(a);
    stack.push(...(requires.get(a) ?? []));
  }
  return out;
}

// Folders of packages/loopar/apps (the framework's own modules, e.g. "core").
const FRAMEWORK_APP_DIRS = new Set(
  existsSync(join(root, "packages/loopar/apps")) ? readdirSync(join(root, "packages/loopar/apps")) : []
);

// ── entity owners (from *.def.ts) ───────────────────────────────────────────
function walk(dir: string, acc: string[] = []): string[] {
  if (!existsSync(dir)) return acc;
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const p = join(dir, name);
    let st;
    try { st = statSync(p); } catch { continue; }
    if (st.isDirectory()) walk(p, acc);
    else if (CODE.test(name)) acc.push(p);
  }
  return acc;
}

const entityOwner = new Map<string, string>();
const ambiguous = new Set<string>();
function registerEntities(owner: string, dirs: string[]) {
  for (const d of dirs) for (const f of walk(d)) {
    if (!f.endsWith(".def.ts")) continue;
    const src = readFileSync(f, "utf8");
    // Only data entities: page and form names ("FAQ", "Payments") are words, not dependencies.
    const kind = src.match(/__ENTITY__:\s*["'`]([^"'`]+)["'`]/)?.[1];
    if (kind !== "Entity" && kind !== "Builder") continue;
    const m = src.match(/\bname:\s*["'`]([^"'`]+)["'`]/);
    if (!m) continue;
    const prev = entityOwner.get(m[1]);
    if (prev && prev !== owner) ambiguous.add(m[1]);
    else entityOwner.set(m[1], owner);
  }
}
registerEntities(FRAMEWORK, [join(root, "packages/loopar/apps"), join(appsDir, FRAMEWORK)]);
for (const a of appNames) registerEntities(a, [join(appsDir, a, "modules")]);
for (const n of ambiguous) entityOwner.delete(n);
// A framework entity name is never contamination, whoever else also defines it.
for (const [n, o] of [...entityOwner]) if (o !== FRAMEWORK && ambiguous.has(n)) entityOwner.delete(n);

// ── scan ──────────────────────────────────────────────────────────────────
const allowList: Allow[] = (() => {
  const f = join(root, "bin/guard/allow.json");
  return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : [];
})();
const isAllowed = (file: string, literal: string) =>
  allowList.some((a) => a.file === file && a.literal === literal);

const UI_TEXT_KEYS = new Set(["label", "title", "description", "placeholder", "tooltip", "help"]);
const I18N_CALLS = new Set(["__", "t"]);

function literalsOf(file: string): { text: string; line: number; piece?: boolean }[] {
  const src = readFileSync(file, "utf8");
  const plugins: any[] = ["typescript", "decorators-legacy", "importAttributes"];
  if (/\.(tsx|jsx)$/.test(file) || /\.(js|mjs|cjs)$/.test(file)) plugins.push("jsx");
  let ast: any;
  try {
    ast = parse(src, { sourceType: "unambiguous", errorRecovery: true, plugins });
  } catch (e: any) {
    console.warn(`  (could not parse ${relative(root, file)}: ${e.message})`);
    return [];
  }
  const out: { text: string; line: number; piece?: boolean }[] = [];
  const visit = (n: any) => {
    if (!n || typeof n.type !== "string") return;
    // Text people read (labels, titles, translations) names things, it doesn't depend on them.
    if ((n.type === "ObjectProperty" || n.type === "JSXAttribute") && UI_TEXT_KEYS.has(n.key?.name ?? n.key?.value ?? n.name?.name)) return;
    if (n.type === "CallExpression" && n.callee?.type === "Identifier" && I18N_CALLS.has(n.callee.name)) return;
    if (n.type === "StringLiteral") out.push({ text: n.value, line: n.loc.start.line });
    else if (n.type === "TemplateElement") out.push({ text: n.value.cooked ?? n.value.raw, line: n.loc.start.line, piece: true });
    for (const k in n) {
      if (k === "loc" || k === "leadingComments" || k === "trailingComments" || k === "innerComments") continue;
      const v = n[k];
      if (Array.isArray(v)) v.forEach(visit);
      else if (v && typeof v === "object" && typeof v.type === "string") visit(v);
    }
  };
  visit(ast.program);
  return out;
}

function scan(owner: string, dirs: string[]): Finding[] {
  const allowed = allowedFor(owner);
  const foreign = appNames.filter((a) => !allowed.has(a) && a !== owner);
  const findings: Finding[] = [];
  for (const d of dirs) for (const abs of walk(d)) {
    const file = relative(root, abs);
    // Tests declare throwaway entities with any name ("Customer", "Invoice"):
    // there only naming another app or a path into it counts.
    const isTest = /(^|\/)test\//.test(file) || /\.test\.[a-z]+$/.test(file);
    for (const { text, line, piece } of literalsOf(abs)) {
      const s = text.trim();
      if (!s) continue;
      const push = (rule: string, detail: string) => {
        if (!isAllowed(file, s)) findings.push({ file, line, rule, literal: s, detail });
      };
      // Any path into another app, known or not (this needs no app list).
      for (const m of s.matchAll(/(?:^|[\/"'`])apps\/([a-z0-9][\w-]*)(?=\/|$)/gi)) {
        const a = m[1];
        if (a === FRAMEWORK || a === owner || allowed.has(a) || FRAMEWORK_APP_DIRS.has(a)) continue;
        // Tests build throwaway apps ("shop") and docs show example paths:
        // there only a real app counts.
        if ((isTest || s.includes("\n")) && !requires.has(a)) continue;
        push("path", `path into app "${a}"`);
      }
      for (const a of foreign) if (s === a && !piece) push("app-name", `names app "${a}"`);
      const ent = entityOwner.get(s);
      // A template piece (`Plan ${x} …`) is part of a sentence, not a name.
      if (!isTest && !piece && ent && ent !== FRAMEWORK && ent !== owner && !allowed.has(ent))
        push("entity", `entity of app "${ent}"`);
    }
  }
  return findings;
}

// ── main ──────────────────────────────────────────────────────────────────
const args = process.argv.slice(2);


const targets = args.includes("--all") ? [FRAMEWORK, ...onDisk] : args.length ? args : [FRAMEWORK];

const unknown = targets.filter((t) => t !== FRAMEWORK && !onDisk.has(t));
if (unknown.length) {
  console.error(`Unknown apps: ${unknown.join(", ")}. On disk: ${[...onDisk].join(", ")}.`);
  process.exit(2);
}

if (!appNames.length) console.log("(no apps on disk: only paths into apps/<app> are checked; app and entity names are checked where the apps are)");

let total = 0;
for (const t of targets) {
  const dirs = t === FRAMEWORK
    ? [...readdirSync(join(root, "packages")).map((p) => join(root, "packages", p)),
       join(appsDir, FRAMEWORK), join(root, "bin"), join(root, "test")]
    : [join(appsDir, t)];
  const found = scan(t, dirs);
  total += found.length;
  const scope = t === FRAMEWORK ? "framework" : `${t} (may use: ${[...allowedFor(t)].filter((a) => a !== t).join(", ") || "the framework only"})`;
  if (!found.length) { console.log(`✓ ${scope}: clean`); continue; }
  console.log(`✗ ${scope}: ${found.length} finding(s)`);
  for (const f of found) console.log(`  ${f.file}:${f.line}  [${f.rule}] "${f.literal}" → ${f.detail}`);
}
process.exit(total ? 1 : 0);
