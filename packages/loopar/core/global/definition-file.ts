/**
 * Entity definitions as code: `<entity>.def.ts`, next to its model and
 * controller. The file is the entity's only source — Loopar reads it here at
 * runtime and TypeScript reads it for the entity's types, on the server
 * (definition-types.ts) and in the client (definition-values.ts).
 *
 *   export default defineEntity({
 *     name: "Company",
 *     doc_structure: [{ element: INPUT, data: { name: "company_name" } }],
 *   });
 *
 * It is data and imports nothing: the element constants (INPUT, SELECT…) and
 * `defineEntity` are globals. So both projects can read it — the model
 * registers its entity in LooparDocuments, not the definition.
 *
 * The designer writes it (writeDefinition); readDefinition gives the same
 * shape a `<entity>.json` had, so the rest of Loopar reads both alike.
 */
import fs from "node:fs";
import { createHash } from "node:crypto";
import { elementsDict } from "./element-definition.ts";

export const DEFINITION_SUFFIX = ".def.ts";

// Global, like the element constants: definitions import nothing.
if (!(globalThis as any).defineEntity) {
  Object.defineProperty(globalThis, "defineEntity", {
    value: (definition) => definition,
    writable: false,
    configurable: false,
  });
}

/** `<base>.def.ts` (base: the definition's path without extension), if there is one. */
export function definitionFile(base: string): string | null {
  const file = base + DEFINITION_SUFFIX;
  return fs.existsSync(file) ? file : null;
}

/** The definition's export: what evaluate() returns. */
const DEFINITION = /^export\s+default\s+defineEntity\(/m;

const cache = new Map<string, { mtimeMs: number; data: Record<string, any> }>();

let transpiler: InstanceType<typeof Bun.Transpiler> | null = null;
const tsTranspiler = () => (transpiler ??= new Bun.Transpiler({ loader: "ts", trimUnusedImports: false }));

/**
 * Evaluates a definition's source. Not through import(): a module, once
 * loaded, is never read again, and a definition changes while the server
 * runs (the designer saves it, someone edits it).
 */
function evaluate(file: string, source: string) {
  if (!DEFINITION.test(source)) throw new Error(`${file}: expected \`export default defineEntity({ name, doc_structure, … })\`.`);
  const run = (code: string) => new Function(code.replace(DEFINITION, "return defineEntity("))();
  try {
    return run(source);
  } catch (e) {
    // Type annotations someone added by hand: strip them and try again.
    if (!(e instanceof SyntaxError)) throw e;
    return run(tsTranspiler().transformSync(source));
  }
}

/**
 * The definition at `<base>.def.ts`, shaped like a `<entity>.json`
 * (doc_structure as a JSON string) — or null when there is none.
 * `__DEF_HASH__` identifies its content (definition-sync.ts).
 */
export function readDefinition(base: string): Record<string, any> | null {
  const file = definitionFile(base);
  if (!file) return null;

  const { mtimeMs } = fs.statSync(file);
  const hit = cache.get(file);
  if (hit && hit.mtimeMs === mtimeMs) return structuredClone(hit.data);

  const definition = evaluate(file, fs.readFileSync(file, "utf8"));
  if (!definition || typeof definition !== "object" || !definition.name) {
    throw new Error(`${file}: expected \`export default defineEntity({ name, doc_structure, … })\`.`);
  }

  const data = { ...definition };
  // Controllers and other builders without a structure have none.
  if (definition.doc_structure !== undefined) {
    const structure = definition.doc_structure;
    data.doc_structure = typeof structure === "string" ? structure : JSON.stringify(structure);
  }
  data.__DEF_HASH__ = definitionHash(data);
  cache.set(file, { mtimeMs, data });
  return structuredClone(data);
}

/** Order-independent JSON of a value (keys sorted). */
function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${stable(value[k])}`).join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

/** The structure, parsed, whatever form it comes in. */
export function parseStructure(structure: unknown): any[] {
  if (Array.isArray(structure)) return structure;
  if (typeof structure !== "string" || !structure) return [];
  try { return JSON.parse(structure); } catch { return []; }
}

/** Hash of a structure: what the tenant must have applied to match it. */
export function structureHash(structure: unknown): string {
  return createHash("sha1").update(stable(parseStructure(structure))).digest("hex");
}

/** Hashes of whole definitions start with it: the ones from before covered the structure alone. */
export const DEFINITION_HASH_PREFIX = "def:";

/** Everything the file says: the structure and the entity's settings. */
function definitionHash(data: Record<string, any>): string {
  const settings = Object.fromEntries(Object.entries(data).filter(([k]) => k !== "id" && k !== "doc_structure" && !k.startsWith("__")));
  return DEFINITION_HASH_PREFIX + structureHash([settings, parseStructure(data.doc_structure)]);
}

// ---------------------------------------------------------------- writing

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;
const INLINE_MAX = 100;

/** INPUT for "input": the global constant naming the element, when there is one. */
function elementConstant(element: unknown): string | null {
  // Core elements only: an app's own elements have no declared constant.
  if (typeof element !== "string" || !elementsDict[element] || elementsDict[element].def.app) return null;
  const constant = element.toUpperCase();
  return (globalThis as any)[constant] === element ? constant : null;
}

function key(k: string) {
  return IDENTIFIER.test(k) ? k : JSON.stringify(k);
}

function string(value: string) {
  // Multi-line text (select options, descriptions) reads as written.
  if (value.includes("\n")) return "`" + value.replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\$\{/g, "\\${") + "`";
  return JSON.stringify(value);
}

function source(value: unknown, depth: number, name?: string): string {
  if (name === "element") {
    const constant = elementConstant(value);
    if (constant) return constant;
  }
  if (typeof value === "string") return string(value);
  if (value === null || typeof value !== "object") return JSON.stringify(value ?? null);

  const pad = "  ".repeat(depth + 1);
  const end = "  ".repeat(depth);

  if (Array.isArray(value)) {
    if (!value.length) return "[]";
    return `[\n${value.map((v) => pad + source(v, depth + 1)).join(",\n")},\n${end}]`;
  }

  const keys = Object.keys(value).filter((k) => value[k] !== undefined);
  if (!keys.length) return "{}";
  const entries = keys.map((k) => `${key(k)}: ${source(value[k], depth + 1, k)}`);
  const inline = `{ ${entries.join(", ")} }`;
  if (inline.length <= INLINE_MAX && !inline.includes("\n")) return inline;
  return `{\n${entries.map((e) => pad + e).join(",\n")},\n${end}}`;
}

/** The `.def.ts` source of a definition (doc_structure parsed or as a JSON string). */
export function definitionSource(data: Record<string, any>): string {
  const { __DEF_HASH__, ...definition } = data;
  if (definition.doc_structure !== undefined) definition.doc_structure = parseStructure(definition.doc_structure);
  return [
    "// The entity's definition, written by the Loopar designer.",
    `export default defineEntity(${source(definition, 0)});`,
    "",
  ].join("\n");
}

/** Writes `<base>.def.ts`. */
export function writeDefinition(base: string, data: Record<string, any>) {
  const file = base + DEFINITION_SUFFIX;
  fs.writeFileSync(file, definitionSource(data));
  cache.delete(file);
  return file;
}
