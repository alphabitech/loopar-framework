// Its features (suggestions, hover, find…) before anything starts the editor.
import "monaco-editor/features/register.all";
import * as monaco from "monaco-editor/editor";
import "monaco-editor/languages/definitions/typescript/register";
import "monaco-editor/languages/definitions/javascript/register";
import * as ts from "monaco-editor/languages/features/typescript/register";
// oxlint-disable-next-line import/default -- Vite gives `?worker` its default export.
import EditorWorker from "monaco-editor/editor/editor.worker?worker";
// oxlint-disable-next-line import/default
import TypeScriptWorker from "monaco-editor/languages/features/typescript/ts.worker?worker";
import loopar from "loopar";

/**
 * Monaco for the designer's "Code" tab: only TypeScript and JavaScript, the
 * checks of tsconfig.base.json, the site's colors, and the types each file
 * needs (core/document/code-types.ts). Loaded when the tab opens.
 */

(globalThis as any).MonacoEnvironment = {
  getWorker: (_id: string, label: string) =>
    (label === "typescript" || label === "javascript" ? new TypeScriptWorker() : new EditorWorker()),
};

/** Files are named by their path from the project's root. */
export const uriOf = (file: string) => monaco.Uri.parse(`file:///${file}`);

// tsconfig.base.json, for the TypeScript in the browser.
const compilerOptions = {
  target: ts.ScriptTarget.ESNext,
  module: ts.ModuleKind.ESNext,
  moduleResolution: 100 as ts.ModuleResolutionKind, // bundler: not in Monaco's own list
  jsx: ts.JsxEmit.ReactJSX,
  allowJs: true,
  checkJs: false,
  noEmit: true,
  allowImportingTsExtensions: true,
  erasableSyntaxOnly: true,
  verbatimModuleSyntax: true,
  isolatedModules: true,
  resolveJsonModule: true,
  esModuleInterop: true,
  skipLibCheck: true,
  strict: false,
  baseUrl: "file:///",
};

const LANGUAGES = [ts.typescriptDefaults, ts.javascriptDefaults];
for (const defaults of LANGUAGES) {
  defaults.setCompilerOptions(compilerOptions);
  defaults.setEagerModelSync(true);
}

/** Type errors are shown once the file's types are here: before, every import would be one. */
export function checkTypes(on: boolean) {
  ts.typescriptDefaults.setDiagnosticsOptions({ noSemanticValidation: !on, noSyntaxValidation: false, noSuggestionDiagnostics: !on });
  ts.javascriptDefaults.setDiagnosticsOptions({ noSemanticValidation: true, noSyntaxValidation: false, noSuggestionDiagnostics: true });
}
checkTypes(false);

/** What colors each language loads apart (load-code-editor.ts waits for it). */
export const languages = Promise.all(["typescript", "javascript"].map((name) => monaco.editor.colorize("", name, {})));

/**
 * Colors the first lines right away. Monaco leaves it for when the page is
 * idle, which behind a busy one takes seconds of plain text.
 */
export function colorNow(model: monaco.editor.ITextModel, lines = 150) {
  // Not in Monaco's public types.
  try { (model as any).tokenization.forceTokenization(Math.min(model.getLineCount(), lines)); } catch { /* left for later, as before */ }
}

export type CodeProject = "client" | "server";

/**
 * What the page already has of each project (code-types.ts): its files and
 * their hashes, and the file each module name stands for. Monaco holds one
 * project at a time — the same names and globals are other files in the other.
 */
const newProject = () => ({
  files: {} as Record<string, string>,
  known: {} as Record<string, string>,
  modules: {} as Record<string, string>,
});
const projects: Record<CodeProject, ReturnType<typeof newProject>> = { client: newProject(), server: newProject() };
let current: CodeProject | null = null;

function show(name: CodeProject) {
  current = name;
  const { files, modules } = projects[name];
  const libs = Object.entries(files).map(([path, content]) => ({ filePath: `file:///${path}`, content }));
  const paths = Object.fromEntries(Object.entries(modules).map(([module, path]) => [module, [`file:///${path}`]]));
  for (const defaults of LANGUAGES) {
    defaults.setCompilerOptions({ ...compilerOptions, paths });
    defaults.setExtraLibs(libs);
  }
}

/** Brings the types `content` needs that aren't here yet, or that changed on disk. */
export async function loadTypes(document: string, file: string, content: string, name: CodeProject) {
  const project = projects[name];
  const types = await loopar.call("Entity", "codeTypes", {
    query: { name: document },
    body: { file, content, known: project.known },
    freeze: false,
    notifyError: false,
  });

  for (const { path, content: text, hash } of types.files) {
    project.known[path] = hash;
    project.files[path] = text;
  }
  const renamed = Object.entries(types.modules).some(([module, path]) => project.modules[module] !== path);
  Object.assign(project.modules, types.modules);
  // Called when its types are ready to be used: the editor may be gone by now.
  return () => { if (current !== name || renamed || types.files.length) show(name); };
}

export type TypeIssue = { message: string; line: number; column: number };

/**
 * The type errors of a file as it is now, once it has been checked (Monaco
 * says when problems change, not when it is done). JavaScript has none: its
 * types are not checked.
 */
export async function typeErrors(model: monaco.editor.ITextModel): Promise<TypeIssue[]> {
  if (!/\.tsx?$/.test(model.uri.path)) return [];
  const worker = await (await ts.getTypeScriptWorker())(model.uri);
  const found = await worker.getSemanticDiagnostics(model.uri.toString());
  if (model.isDisposed()) return [];
  return found.filter((d) => d.category === 1).map((d) => {
    const { lineNumber, column } = model.getPositionAt(d.start ?? 0);
    const text = d.messageText;
    return { message: typeof text === "string" ? text : text.messageText, line: lineNumber, column };
  });
}

/** The module names a source imports: when they change, it may need other types. */
export const importsOf = (content: string) =>
  [...content.matchAll(/(?:\bfrom|\bimport)\s*\(?\s*['"]([^'"\n]+)['"]/g)].map((m) => m[1]).sort().join("\n");

/** A color of the site's palette (shadcn HSL triplets) as Monaco takes it: #rrggbb[aa]. */
function color(styles: CSSStyleDeclaration, name: string, fallback: string, alpha = "") {
  const [h, s, l] = styles.getPropertyValue(`--${name}`).trim().split(/[\s,/]+/).map(parseFloat);
  if (![h, s, l].every(Number.isFinite)) return fallback + alpha;
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const channel = (n: number) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, "0");
  };
  return `#${channel(0)}${channel(8)}${channel(4)}${alpha}`;
}

/** Monaco in the site's colors, light or dark as the page is now. */
export function applyTheme() {
  const root = document.documentElement;
  const dark = root.classList.contains("dark") || root.dataset.theme === "dark";
  const styles = getComputedStyle(root);
  const background = color(styles, "card", dark ? "#1e1e1e" : "#ffffff");
  const foreground = color(styles, "foreground", dark ? "#d4d4d4" : "#1f1f1f");
  const popover = color(styles, "popover", background);
  const border = color(styles, "border", dark ? "#3c3c3c" : "#d4d4d4");

  monaco.editor.defineTheme("loopar", {
    base: dark ? "vs-dark" : "vs",
    inherit: true,
    rules: [],
    colors: {
      "editor.background": background,
      "editor.foreground": foreground,
      "editorGutter.background": background,
      "editor.lineHighlightBorder": "#00000000",
      "editor.lineHighlightBackground": color(styles, "muted", background, "80"),
      "editor.selectionBackground": color(styles, "primary", "#3b82f6", "40"),
      "editorCursor.foreground": color(styles, "primary", foreground),
      "editorWidget.background": popover,
      "editorWidget.border": border,
      "editorHoverWidget.background": popover,
      "editorHoverWidget.border": border,
      "editorSuggestWidget.background": popover,
      "editorSuggestWidget.border": border,
      "editorSuggestWidget.selectedBackground": color(styles, "primary", "#3b82f6", "40"),
    },
  });
  monaco.editor.setTheme("loopar");
}

export { monaco };
