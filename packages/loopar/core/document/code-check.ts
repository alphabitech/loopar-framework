/**
 * Are these source files right, before anything is written? Their syntax and
 * their types, with the check of `bun run check types`, for code that comes
 * from somewhere without an editor (the assistant). The designer's "Code" tab
 * does the same in the browser (core/document/code-types.ts).
 *
 * The document's folder is copied to the system's temporary folder with the new
 * content; what surrounds it there are links to the real folders, so its
 * relative imports find what they find in their place. Outside the project:
 * inside it, Vite would take each check for a change and reload every page.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { syntaxIssue } from "./entity-code.ts";

export interface FileIssue { file: string; line: number; column: number; message: string }

const TIMEOUT = 60_000;
const TYPES = "packages/loopar/types";
const SKIP = new Set(["sites", "backups", "build", "_to_delete"]);
/** The model is seen twice, here and in its place: not a mistake of its author. */
const IGNORED = new Set(["TS2320"]);

/** `file(line,column): error TS1234: message`, as `bun check --no-pretty` writes them. */
const ISSUE = /^(.+?)\((\d+),(\d+)\): error (TS\d+): (.*)$/;

function overlay(root: string, folder: string, changes: Record<string, string>) {
  const base = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "loopar-check-"));
  fs.mkdirSync(path.join(base, folder), { recursive: true });
  let at = "";
  for (const part of folder.split("/")) {
    for (const name of fs.readdirSync(path.join(root, at))) {
      if (name === part || name.startsWith(".") || (!at && SKIP.has(name))) continue;
      fs.symlinkSync(path.join(root, at, name), path.join(base, at, name));
    }
    at = path.join(at, part);
  }
  fs.cpSync(path.join(root, folder), path.join(base, folder), { recursive: true });
  for (const [file, content] of Object.entries(changes)) {
    const target = path.join(base, folder, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
  }
  return base;
}

/**
 * The problems of `changes` (path in the document's folder → content), of the
 * document in `folder` (from `root`). Files not changed are not judged.
 * `types: false` in the answer: they couldn't be checked, only the syntax was.
 */
export async function codeProblems(root: string, folder: string, changes: Record<string, string>): Promise<{ issues: FileIssue[]; types: boolean }> {
  folder = folder.replace(/^\/+|\/+$/g, "");
  const syntax = Object.entries(changes).flatMap(([file, content]) => {
    const issue = syntaxIssue(file, content);
    return issue ? [{ file, ...issue }] : [];
  });
  if (syntax.length) return { issues: syntax, types: true };

  const typed = Object.keys(changes).filter((f) => /\.tsx?$/.test(f));
  if (!typed.length) return { issues: [], types: true };

  const base = overlay(root, folder, changes);
  try {
    const run = async (project: "client" | "server") => {
      const files = typed.filter((f) => f.startsWith("client/") === (project === "client"));
      if (!files.length) return [];
      const config = path.join(base, `tsconfig.check-${project}.json`);
      const common = [`${root}/${TYPES}/globals.d.ts`, `${root}/${TYPES}/loose.d.ts`];
      fs.writeFileSync(config, JSON.stringify({
        extends: [`${root}/tsconfig.${project}.json`],
        include: [
          ...files.map((f) => `${folder}/${f}`), ...common,
          ...(project === "client" ? [`${root}/packages/loopar/src/client.d.ts`] : [`${root}/${TYPES}/**/*.d.ts`, `${root}/packages/loopar/core/loopar.ts`]),
        ],
        exclude: [],
      }));
      const proc = Bun.spawn([process.execPath, "check", "--no-script", "--no-pretty", "--all", "-p", config], {
        cwd: root, stdout: "pipe", stderr: "pipe", timeout: TIMEOUT,
        // Told apart from a person's terminal and from an agent's: one line per error.
        env: { ...process.env, AI_AGENT: "", AGENT: "", CLAUDECODE: "", NO_COLOR: "1" },
      });
      const [out, err, code] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
      const text = `${out}\n${err}`;
      if (code !== 0 && !text.split("\n").some((l) => ISSUE.test(l))) throw new Error(text.trim().slice(0, 500) || `bun check ended with ${code}`);
      return text.split("\n").flatMap((l) => {
        const [, file, row, column, id, message] = l.match(ISSUE) ?? [];
        const own = file && files.find((f) => path.resolve(root, file) === path.join(base, folder, f));
        return own && !IGNORED.has(id) ? [{ file: own, line: Number(row), column: Number(column), message }] : [];
      });
    };
    const found = await Promise.all([run("server"), run("client")]);
    return { issues: found.flat(), types: true };
  } catch (e) {
    // A server without what the check needs: the syntax is all there is.
    console.warn("[code-check] the types could not be checked:", e?.message || e);
    return { issues: [], types: false };
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
}
