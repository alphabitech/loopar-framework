/**
 * What the assistant reads of the source: any code file of the apps and of
 * the framework, in parts when it is long, and a search through all of it.
 * Only code: no sites, no configuration, nothing hidden.
 */
import fs from "node:fs";
import path from "node:path";
import { loopar } from "loopar";

/** What a result may measure, as JSON: under the cut of the conversation. */
const PART = 36000;
const MAX_LINE = 2000;
const MAX_FOUND = 60;
const MAX_FILE = 2_000_000;
const ROOTS = ["apps", "packages/loopar"];
const CODE = /\.(ts|tsx|js|jsx|css)$/;
const SKIP = new Set(["node_modules", "dist", "build", "uploads", "backups", "sites", "coverage"]);

const hidden = (part: string) => part.startsWith(".") || SKIP.has(part);
const clip = (line: string, max: number) => (line.length > max ? `${line.slice(0, max)}… (line cut)` : line);

/** Lines from `from`, numbered, up to what fits; `next_from` when there is more. */
export function part(content: string, from: unknown = 1) {
  const lines = content.replace(/\r?\n$/, "").split("\n");
  const start = Math.max(1, Math.floor(Number(from)) || 1);
  if (start > lines.length) return { error: `It has ${lines.length} lines.` };
  const out: string[] = [];
  let size = 0;
  for (let n = start; n <= lines.length; n++) {
    const line = `${n}| ${clip(lines[n - 1], MAX_LINE)}`;
    size += JSON.stringify(line).length;
    if (out.length && size > PART) break;
    out.push(line);
  }
  const last = start + out.length - 1;
  return {
    lines: lines.length,
    ...(last < lines.length ? { incomplete: `Lines ${start} to ${last} only. Go on with from: ${last + 1}`, next_from: last + 1 } : {}),
    content: out.join("\n"),
  };
}

/** Text copied from a numbered part, without its numbers. */
export function withoutNumbers(text: string) {
  const lines = text.split("\n");
  const numbered = lines.filter((l) => /^\d+\|( |$)/.test(l)).length;
  return numbered && lines.every((l) => !l || /^\d+\|( |$)/.test(l)) ? lines.map((l) => l.replace(/^\d+\| ?/, "")).join("\n") : text;
}

/** The absolute path of a code file or folder, or null when it isn't one the assistant reads. */
function locate(given: unknown): string | null {
  const relative = path.posix.normalize(String(given ?? "").trim().replace(/^\/+/, "").replace(/\/+$/, ""));
  const root = ROOTS.find((r) => relative === r || relative.startsWith(`${r}/`));
  if (!root || relative.slice(root.length).split("/").some((p) => p && hidden(p))) return null;
  const file = path.join(loopar.pathRoot, relative);
  try {
    const real = fs.realpathSync(file);
    const base = fs.realpathSync(loopar.pathRoot);
    const inside = path.relative(base, real).split(path.sep).join("/");
    // A link may not lead out of the code either.
    return ROOTS.some((r) => inside === r || inside.startsWith(`${r}/`)) && !inside.split("/").some(hidden) ? file : null;
  } catch { return null; }
}

export function readSource(given: unknown, from?: unknown) {
  const file = locate(given);
  if (!file) return { error: "There is no code file there. Paths start with apps/ or packages/loopar/; search_code finds them." };
  if (fs.statSync(file).isDirectory()) {
    const entries = fs.readdirSync(file, { withFileTypes: true })
      .filter((e) => !hidden(e.name) && (e.isDirectory() || CODE.test(e.name)));
    return { folder: entries.slice(0, 300).map((e) => (e.isDirectory() ? `${e.name}/` : e.name)).sort(), ...(entries.length > 300 ? { more: entries.length - 300 } : {}) };
  }
  if (!CODE.test(file)) return { error: "Only code files can be read." };
  return part(fs.readFileSync(file, "utf8"), from);
}

/** A code file whole, for the user to look at. */
export function wholeSource(given: unknown) {
  const file = locate(given);
  if (!file || !CODE.test(file) || !fs.statSync(file).isFile() || fs.statSync(file).size > MAX_FILE) return null;
  return { path: path.relative(loopar.pathRoot, file).split(path.sep).join("/"), content: fs.readFileSync(file, "utf8") };
}

/** The code files of a module that belong to none of its documents: what they share. */
export function sharedFiles(documentFolder: string) {
  const parts = documentFolder.split("/");
  const at = parts.indexOf("modules");
  if (at < 0 || !parts[at + 1]) return [];
  const folder = parts.slice(0, at + 2).join("/");
  const dir = locate(folder);
  return dir ? fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile() && CODE.test(e.name)).map((e) => `${folder}/${e.name}`).sort() : [];
}

async function* codeIn(dir: string): AsyncGenerator<string> {
  const entries = await fs.promises.readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (hidden(e.name)) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) yield* codeIn(full);
    else if (e.isFile() && CODE.test(e.name)) yield full;
  }
}

/** Where a text is in the code, as `file:line: text`; case doesn't matter. */
export async function searchCode(query: unknown, folder?: unknown) {
  const wanted = String(query ?? "").trim().toLowerCase();
  if (wanted.length < 3) return { error: "Search for at least 3 characters." };
  const start = folder ? locate(folder) : null;
  if (folder && !start) return { error: "There is no code folder there. Paths start with apps/ or packages/loopar/." };
  const found: string[] = [];
  let total = 0;
  const look = async (file: string) => {
    if ((await fs.promises.stat(file)).size > MAX_FILE) return;
    const content = await fs.promises.readFile(file, "utf8");
    if (!content.toLowerCase().includes(wanted)) return;
    const name = path.relative(loopar.pathRoot, file).split(path.sep).join("/");
    content.split("\n").forEach((line, i) => {
      if (!line.toLowerCase().includes(wanted)) return;
      if (++total <= MAX_FOUND) found.push(`${name}:${i + 1}: ${clip(line.trim(), 200)}`);
    });
  };
  if (start && fs.statSync(start).isFile()) { if (CODE.test(start)) await look(start); }
  else for (const root of start ? [start] : ROOTS.map((r) => path.join(loopar.pathRoot, r))) for await (const file of codeIn(root)) await look(file);
  return { found, ...(total > found.length ? { more: total - found.length, hint: "Search in a folder, or for a longer text." } : {}) };
}
