/** The kinds of record the assistant may prepare, and the fields a person can give it: those a file can import (global/list-import.ts). */
import { loopar, fileManage, PermissionManager, childTables, linkTarget, optionValues, __ } from "loopar";
import { isImportableField } from "loopar/core/global/list-import";
import { filterKind } from "loopar/core/global/list-filters";

export interface WritableField { name: string; label: string; kind: string; element: string; required: boolean; main: boolean; default: string; link: string | null; options: Map<string, string> | null }
export interface Writable { entity: string; title: string | null; /** Its name is typed: no series gives it. */ typed: boolean; fields: WritableField[] }

const isTrue = (v: unknown) => loopar.utils.trueValue(v) as boolean;
const same = (a: unknown, b: unknown) => String(a ?? "").toLowerCase().replace(/[\s_-]/g, "") === String(b ?? "").toLowerCase().replace(/[\s_-]/g, "");

/** Records of the site's own business: not the system's, nor what is made of rows or steps (it has its own form, or its own action). */
export function writableRef(name: unknown, action: "create" | "import" = "create") {
  const ref = loopar.getRef(String(name ?? "")) as any;
  if (!ref || ref.__TYPE__ !== "Entity" || ["loopar", "core"].includes(ref.__APP_KEY__) || ["is_single", "is_child", "is_virtual", "read_only", "is_builder", "is_static"].some((k) => Number(ref[k]))) return null;
  if (ref.is_submittable || (ref.data_kind === "transaction" && childTables(ref).length)) return null;
  return PermissionManager.can(ref.__NAME__, "create") && (action === "create" || PermissionManager.can(ref.__NAME__, "import")) ? ref : null;
}
export const writableNames = (action?: "create" | "import") => (Object.values(loopar.getRefs()) as any[]).filter((r) => writableRef(r.__NAME__, action)).map((r) => r.__NAME__ as string).sort();

export async function writable(name: string): Promise<Writable> {
  const doc = await loopar.newDocument(name) as any;
  const nodes = new Map<string, any>();
  const walk = (list: any[]) => { for (const n of list || []) { if (n?.data?.name && !nodes.has(n.data.name)) nodes.set(n.data.name, n); walk(n?.elements); } };
  walk(fileManage.getStructure(loopar.getRef(name)) || []);
  const typed = !doc.__ENTITY__.naming_series && !isTrue(nodes.get("name")?.data?.hidden);
  const fields: WritableField[] = [];
  for (const [field, n] of nodes) {
    if (!isImportableField(n) || (field === "name" && !typed) || isTrue(n.data.hidden) || n.element === "file_input") continue;
    const link = n.element === "connection" ? (linkTarget(n) as any)?.__NAME__ ?? null : null;
    const options = link ? null : optionValues(n);
    fields.push({
      name: field, label: __(String(n.data.label || field)), kind: filterKind(n), element: n.element, required: isTrue(n.data.required), main: isTrue(n.data.in_list_view),
      default: n.data.default_value === undefined || n.data.default_value === null ? "" : String(n.data.default_value), link, options: options ? new Map([...options].map(([v, t]) => [v, __(t)])) : null,
    });
  }
  const title = doc.getFieldSelectLabels().map((f: string) => f.trim()).find((f: string) => f && f !== "name") ?? null;
  return { entity: name, title, typed, fields };
}

export const fieldOf = (w: Writable, name: unknown) => w.fields.find((f) => same(f.name, name)) ?? w.fields.find((f) => same(f.label, name));

/** A code from a title: "Piso de Roble 3/4" → PISO-DE-ROBLE-3-4. */
export const codeOf = (title: unknown) => String(title ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
export const calledAs = (name: string) => __(name);
