/**
 * The source files of an entity (or page, form, view…), for the designer's
 * "Code" tab: what is in its folder, by what it is.
 *
 *   form        client/<entity>-form.tsx   its form: hooks, functions, validations
 *   model       <entity>.ts, <entity>.def.ts
 *   controller  <entity>-controller.ts, <entity>.api.ts
 *   view        the rest of client/: its page, list, tabs…
 *
 * All of them are written here but the definition, which is the designer's. A
 * client file shows at once; the core keeps the server modules it loaded, so a
 * saved model waits, noted in unappliedCode(), until the core starts again.
 *
 * A file is named by its path in the entity's folder and has to be one that
 * codeFiles() lists: a request never gives a path to write to.
 */
import fs from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { findSource } from "../source-files.ts";
import { DEFINITION_SUFFIX } from "../global/definition-file.ts";
import { formTemplate, pageTemplate } from "../source-templates.ts";

export type CodeGroup = "form" | "model" | "controller" | "view";

export interface CodeFile {
  /** Path in the entity's folder: `client/invoice-form.tsx`. */
  file: string;
  group: CodeGroup;
  editable: boolean;
  /** false: not written yet, `content` is its template. */
  exists: boolean;
  content: string;
  /** Of the content on disk; "" when the file doesn't exist. */
  hash: string;
}

export interface CodeIssue { message: string; line: number; column: number }

export type SaveResult =
  | { saved: true; created: boolean; hash: string }
  | { saved: false; issue: CodeIssue }
  | { saved: false; conflict: { content: string; hash: string } };

const CLIENT_FILE = /\.(tsx|jsx|ts|js)$/;
const MAX_LENGTH = 1024 * 1024;

const hashOf = (content: string) => createHash("sha1").update(content).digest("hex");

/** Files under `dir`, at any depth, as paths from the entity's folder. Links are not followed. */
function clientFiles(dir: string, prefix: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((entry) => {
      if (entry.name.startsWith(".") || entry.name === "node_modules") return [];
      const file = `${prefix}/${entry.name}`;
      if (entry.isDirectory()) return clientFiles(path.join(dir, entry.name), file);
      return entry.isFile() && CLIENT_FILE.test(entry.name) ? [file] : [];
    });
}

/**
 * The code of the entity in `dir` (absolute). `builtWith`: what it is a record
 * of ("Entity", "Page Builder"…), which says the client file it can start with.
 */
export function codeFiles(dir: string, { builtWith = "Entity", isChild = false }: { builtWith?: string; isChild?: boolean } = {}): CodeFile[] {
  const stem = path.basename(dir);
  const files: CodeFile[] = [];

  const add = (file: string, group: CodeGroup, editable: boolean) => {
    const content = fs.readFileSync(path.join(dir, file), "utf8");
    files.push({ file, group, editable, exists: true, content, hash: hashOf(content) });
  };
  const template = (file: string, group: CodeGroup, content: string) =>
    files.push({ file, group, editable: true, exists: false, content, hash: "" });
  const server = (name: string, group: CodeGroup) => {
    const source = findSource(path.join(dir, name));
    if (source) add(path.basename(source), group, true);
  };

  const client = clientFiles(path.join(dir, "client"), "client");
  const isForm = (file: string) => file.replace(CLIENT_FILE, "") === `client/${stem}-form`;
  const isPage = (file: string) => file.replace(CLIENT_FILE, "") === `client/${stem}-page`;

  // A child entity has no form of its own: its rows are edited in the parent's.
  if (client.some(isForm)) client.filter(isForm).forEach((file) => add(file, "form", true));
  else if (builtWith === "Entity" && !isChild) template(`client/${stem}-form.tsx`, "form", formTemplate(stem));

  server(stem, "model");
  if (fs.existsSync(path.join(dir, stem + DEFINITION_SUFFIX))) add(stem + DEFINITION_SUFFIX, "model", false);

  server(`${stem}-controller`, "controller");
  server(`${stem}.api`, "controller");

  // The page first, then what it (or the form) is made of.
  if (builtWith === "Page Builder" && !client.some(isPage)) template(`client/${stem}-page.tsx`, "view", pageTemplate(stem));
  client.filter(isPage).forEach((file) => add(file, "view", true));
  client.filter((file) => !isForm(file) && !isPage(file)).forEach((file) => add(file, "view", true));

  return files;
}

/** Identifies this run of the core: another one means it started again. */
export const CORE_RUN = randomUUID();

// Kept by the process it speaks of: a new core starts with none.
const unapplied = new Set<string>();

/** Server files saved from here that this core runs an earlier version of, from the project's `root`. */
export const unappliedCode = (root: string): string[] =>
  [...unapplied].map((file) => path.relative(root, file).split(path.sep).join("/")).sort();

/** The first syntax error of a source file, or null. Types are not checked. */
export function syntaxIssue(file: string, content: string): CodeIssue | null {
  const loader = path.extname(file).slice(1) as "ts" | "tsx" | "js" | "jsx";
  try {
    new Bun.Transpiler({ loader }).transformSync(content);
    return null;
  } catch (e) {
    const first = (e as any)?.errors?.[0] ?? e;
    return {
      message: String(first?.message || e),
      line: Number(first?.position?.line) || 1,
      column: Number(first?.position?.column) || 1,
    };
  }
}

/**
 * Writes one of the entity's files. `hash`: the content it was edited
 * from — when the file on disk is another one (an editor, git, someone else),
 * nothing is written and the answer brings what is there.
 */
export function saveCode(dir: string, { file, content, hash }: { file: string; content: string; hash: string }, options?: Parameters<typeof codeFiles>[1]): SaveResult {
  const current = codeFiles(dir, options).find((f) => f.file === file);
  if (!current) throw new Error(`"${file}" is not a source file of this document.`);
  if (!current.editable) throw new Error(`"${file}" is read only here.`);
  if (typeof content !== "string" || content.length > MAX_LENGTH) throw new Error("The code to save is not valid.");

  if (current.hash !== (hash || "")) {
    return { saved: false, conflict: { content: current.exists ? current.content : "", hash: current.hash } };
  }

  const issue = syntaxIssue(file, content);
  if (issue) return { saved: false, issue };

  const target = path.join(dir, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
  if (!file.startsWith("client/")) unapplied.add(target);
  return { saved: true, created: !current.exists, hash: hashOf(content) };
}
