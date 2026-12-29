/**
 * The types a source file needs, for the designer's "Code" tab: the editor
 * checks the file in the browser, against the same sources `bun run check
 * types` reads. Starting from the file's imports, every file they reach is
 * sent with its path from the root, and each module name (`@loopar/form`,
 * `react`…) with the file it stands for.
 *
 * Whatever the app's own code imports is followed. The framework's sources
 * are too, except the packages only its insides use (SKIPPED): hundreds of
 * declarations no view gets to see.
 *
 * An entity is used by its name (`loopar.getDocument('Invoice')`), without
 * importing it: the models of those the file names are sent too, that is where
 * each one says what its name is (LooparDocuments).
 *
 * Client and server code are two projects, as for the check: the same name
 * (`loopar`) is another file in each, and so are the globals.
 */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { clientAliases } from "vite-env/aliases";

export interface TypeFile { path: string; content: string; hash: string }
export interface CodeTypes {
  /** New or changed files (those not in `known`). */
  files: TypeFile[];
  /** Module name → path of its file. */
  modules: Record<string, string>;
}

const hashOf = (content: string) => createHash("sha1").update(content).digest("hex").slice(0, 12);

export type CodeProject = "client" | "server";

/** The project a file is of, by its path from the root (tsconfig.client.json, tsconfig.server.json). */
export const projectOf = (file: string): CodeProject =>
  /\.tsx$|\/client\/|^apps\/[^/]+\/elements\/|^app\/|^packages\/(loopar\/(src|services)|shadcn|radix-env|react-env|markdown)\//.test(file) ? "client" : "server";

/** Declared for every file of the project (tsconfig.client.json, tsconfig.server.json). */
const AMBIENT: Record<CodeProject, string[]> = {
  client: [
    "packages/loopar/src/client.d.ts",
    "packages/loopar/src/generated-modules.d.ts",
    "packages/loopar/types/globals.d.ts",
    "packages/loopar/types/loose.d.ts",
  ],
  server: [
    "packages/loopar/types/definitions.d.ts",
    "packages/loopar/types/globals.d.ts",
    "packages/loopar/types/lib.d.ts",
    "packages/loopar/types/loose.d.ts",
    "node_modules/@types/node/index.d.ts",
    "node_modules/bun-types/index.d.ts",
  ],
};
/** What JSX imports by itself. */
const JSX_MODULES = ["react", "react/jsx-runtime"];

/**
 * Packages not followed when it is the framework that imports them. Never one
 * a component's props are built from: without it they lose properties, and
 * right code would show as wrong.
 */
const SKIPPED: Record<CodeProject, Set<string>> = {
  client: new Set([
    "date-fns", "zod", "@hookform/resolvers", "react-hook-form", "react-router", "socket.io-client",
    "refractor", "unified", "react-markdown", "@uiw/react-markdown-preview", "altcha",
  ]),
  server: new Set([
    "vite", "@vitejs/plugin-react", "ws", "cors", "socket.io", "@socket.io/bun-engine", "nodemailer", "tar",
    "react", "react-dom", "postcss",
  ]),
};

/**
 * What the code finds in the browser and @types/node declares for the project's
 * check: its few names, instead of Node's 80 files.
 */
const NODE_GLOBALS: TypeFile = (() => {
  const content = "declare var global: typeof globalThis;\ndeclare var process: any;\ndeclare var Buffer: any;\n";
  return { path: "node-globals.d.ts", content, hash: hashOf(content) };
})();

/** A package written in JavaScript: what comes from it is `any`, as for the check. */
const withoutTypes = (name: string): TypeFile => {
  const content = `declare module ${JSON.stringify(name)};\n`;
  return { path: `without-types/${name}.d.ts`, content, hash: hashOf(content) };
};

/** Only code is read, and only from here. */
const ROOTS = ["apps/", "packages/", "app/", "node_modules/"];
const EXTENSIONS = [".ts", ".tsx", ".d.ts"];
const TYPED = /\.(ts|tsx|mts|cts)$/;
const MAX_FILES = 3000;

const IMPORTS = /(?:\bfrom|\bimport)\s*['"]([^'"\n]+)['"]/g;
const IMPORT_TYPES = /\bimport\s*\(\s*['"]([^'"\n]+)['"]\s*\)/g;
const REFERENCES = /^\/\/\/\s*<reference\s+(path|types)\s*=\s*['"]([^'"]+)['"]/gm;

const isFile = (file: string) => { try { return fs.statSync(file).isFile(); } catch { return false; } };
const readJSON = (file: string) => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; } };

/** A path without extension, with its JavaScript one (declarations sit next to it), or a folder. */
function sourceFile(base: string): string | null {
  if (TYPED.test(base) && isFile(base)) return base;
  // The declarations of some packages name the source they were made from.
  if (/\.tsx?$/.test(base) && isFile(base.replace(/\.tsx?$/, ".d.ts"))) return base.replace(/\.tsx?$/, ".d.ts");
  const js = base.match(/\.([mc]?)jsx?$/);
  if (js) {
    const stem = base.slice(0, -js[0].length);
    for (const ext of [`.d.${js[1]}ts`, `.${js[1]}ts`, ".tsx"]) if (isFile(stem + ext)) return stem + ext;
  }
  for (const ext of EXTENSIONS) if (isFile(base + ext)) return base + ext;
  for (const ext of EXTENSIONS) if (isFile(path.join(base, `index${ext}`))) return path.join(base, `index${ext}`);
  return null;
}

/** The types an `exports` entry declares: its `types` condition, however deep, or its code's. */
function exportTypes(entry: any): string | null {
  if (typeof entry === "string") return entry;
  if (Array.isArray(entry)) {
    for (const one of entry) { const found = exportTypes(one); if (found) return found; }
    return null;
  }
  for (const condition of ["types", "import", "module", "default", "require"]) {
    const found = entry?.[condition] && exportTypes(entry[condition]);
    if (found) return found;
  }
  return null;
}

function packageExport(exports: any, subpath: string): string | null {
  if (typeof exports === "string" || Array.isArray(exports) || !Object.keys(exports).some((k) => k.startsWith("."))) {
    return subpath === "." ? exportTypes(exports) : null;
  }
  if (exports[subpath]) return exportTypes(exports[subpath]);
  for (const key of Object.keys(exports)) {
    if (!key.includes("*")) continue;
    const [start, end] = key.split("*");
    if (!subpath.startsWith(start) || !subpath.endsWith(end) || subpath.length < start.length + end.length) continue;
    return exportTypes(exports[key])?.replaceAll("*", subpath.slice(start.length, subpath.length - end.length)) ?? null;
  }
  return null;
}

const packageName = (name: string) => name.split("/").slice(0, name.startsWith("@") ? 2 : 1).join("/");

const hasPackage = (name: string, dir: string, root: string) => {
  for (let at = dir; ; at = path.dirname(at)) {
    if (isFile(path.join(at, "node_modules", packageName(name), "package.json"))) return true;
    if (at === root || at === path.dirname(at)) return false;
  }
};

/** The models a server file uses by name: entity → where it is, the app's own first. */
function modelsNamed(root: string, file: string, isNamed: (entity: string) => boolean) {
  const found = new Map<string, string>();
  const own = file.match(/^apps\/[^/]+\//)?.[0];
  const definitions = ["apps/*/modules", "packages/loopar/apps/*/modules"]
    .flatMap((modules) => fs.globSync(`${modules}/*/entities/*/*.def.ts`, { cwd: root }))
    .map((f) => f.split(path.sep).join("/"));
  for (const definition of definitions) {
    const model = definition.replace(/\.def\.ts$/, ".ts");
    let entity;
    try { entity = fs.readFileSync(path.join(root, definition), "utf8").match(/^\s*["']?name["']?:\s*(["'])(.+?)\1/m)?.[2]; } catch { continue; }
    if (!entity || !isNamed(entity) || !isFile(path.join(root, model))) continue;
    if (!found.has(entity) || (own && model.startsWith(own))) found.set(entity, model);
  }
  return [...found.values()];
}

/** The declarations of a package's module, looked up from `dir` as Node does; else its @types. */
function packageFile(name: string, dir: string, root: string): string | null {
  const pkg = packageName(name);
  const subpath = `.${name.slice(pkg.length)}`;
  const lookup = (id: string) => {
    for (let at = dir; ; at = path.dirname(at)) {
      const folder = path.join(at, "node_modules", id);
      const manifest = readJSON(path.join(folder, "package.json"));
      if (manifest) {
        const target = manifest.exports ? packageExport(manifest.exports, subpath) : null;
        const found = (target && sourceFile(path.join(folder, target)))
          || (subpath === "."
            ? sourceFile(path.join(folder, manifest.types || manifest.typings || manifest.main || "index"))
            : sourceFile(path.join(folder, subpath)));
        if (found) return found;
      }
      if (at === root || at === path.dirname(at)) return null;
    }
  };
  return lookup(pkg) ?? lookup(`@types/${pkg.replace(/^@/, "").replace("/", "__")}`);
}

/**
 * The types of `content`, the file at `file` (its path from `root`; it need
 * not be written yet). `known`: the files the editor already has, by hash.
 */
export function codeTypes(
  root: string, file: string, content: string,
  { known = {}, project = "client" }: { known?: Record<string, string>; project?: CodeProject } = {},
): CodeTypes {
  root = fs.realpathSync(root);
  // The server's other names are packages: `loopar/core/…` is in the exports of packages/loopar.
  const aliases = project === "server"
    ? []
    : Object.entries(clientAliases(root) as Record<string, string>).filter(([key]) => !key.startsWith("/"));
  const modules: Record<string, string> = {};
  const files: TypeFile[] = [];
  const seen = new Set([file]);
  const queue: { file: string; content: string; own: boolean }[] = [];

  /** Its path from the root, when it is a file that may be read. */
  const inside = (found: string | null) => {
    if (!found) return null;
    let rel;
    try { rel = path.relative(root, fs.realpathSync(found)).split(path.sep).join("/"); } catch { return null; }
    return TYPED.test(rel) && ROOTS.some((r) => rel.startsWith(r)) ? rel : null;
  };

  const resolve = (name: string, from: string) => {
    const dir = path.dirname(path.join(root, from));
    if (name.startsWith(".")) return { file: inside(sourceFile(path.join(dir, name))), pkg: null };
    // In the map's order, as Vite matches them.
    const alias = aliases.find(([key]) => name === key || name.startsWith(`${key}/`));
    if (alias) {
      const found = inside(sourceFile(path.join(alias[1], name.slice(alias[0].length))));
      if (found) return { file: found, pkg: null };
    }
    return { file: inside(packageFile(name, dir, root)), pkg: packageName(name) };
  };

  /** `own`: the app's code or a package it uses — everything it imports counts. */
  const add = (rel: string, own: boolean) => {
    if (seen.has(rel) || seen.size > MAX_FILES) return;
    seen.add(rel);
    const text = fs.readFileSync(path.join(root, rel), "utf8");
    const hash = hashOf(text);
    if (known[rel] !== hash) files.push({ path: rel, content: text, hash });
    queue.push({ file: rel, content: text, own });
  };

  const follow = (name: string, from: string, own: boolean) => {
    const found = resolve(name, from);
    if (!found.file) {
      if (!own || !found.pkg || !hasPackage(name, path.dirname(path.join(root, from)), root)) return;
      const file = withoutTypes(name);
      if (seen.has(file.path)) return;
      seen.add(file.path);
      if (known[file.path] !== file.hash) files.push(file);
      return;
    }
    if (found.pkg && !own && SKIPPED[project].has(found.pkg)) return;
    if (!name.startsWith(".")) modules[name] ??= found.file;
    // Code of the framework reached from an app is the framework's.
    const isFramework = found.file.startsWith("packages/") || found.file.startsWith("app/");
    add(found.file, own && !isFramework);
  };

  const scan = ({ file: from, content: text, own }: (typeof queue)[number]) => {
    for (const [, name] of text.matchAll(IMPORTS)) follow(name, from, own);
    // `import("x")`: a type in declarations; in the framework's code, a component loaded later.
    if (own || from.endsWith(".d.ts")) for (const [, name] of text.matchAll(IMPORT_TYPES)) follow(name, from, own);
    for (const [, kind, name] of text.matchAll(REFERENCES)) {
      follow(kind === "path" && !name.startsWith(".") ? `./${name}` : name, from, own);
    }
  };

  scan({ file, content, own: true });
  if (project === "client") for (const name of JSX_MODULES) follow(name, file, true);
  for (const ambient of AMBIENT[project]) if (isFile(path.join(root, ambient))) add(ambient, false);
  if (project === "server") {
    const named = (entity: string) => ["'", "\"", "`"].some((q) => content.includes(`${q}${entity}${q}`));
    for (const model of modelsNamed(root, file, named)) add(model, true);
  }
  for (let next = queue.shift(); next; next = queue.shift()) scan(next);

  if (project === "client" && known[NODE_GLOBALS.path] !== NODE_GLOBALS.hash) files.push(NODE_GLOBALS);
  return { files, modules };
}
