/**
 * The design on the designer's canvas, for the assistant: it reads the entity
 * or page as it is there, saved or not, and what it proposes for it can be
 * loaded there, for the user to see, adjust and save — or take back.
 *
 * The browser sends the canvas and gets another one: nothing is written here.
 */
import { structureHash } from "loopar/core/global/definition-file";
import { Helpers } from "loopar";
import { applyFields, key, list, newDefinition, text, walk } from "./entity-spec.ts";
import type { EntitySpec } from "./entity-spec.ts";
import type { PageSpec, Plan } from "./plan-spec.ts";

export interface OpenDesign { name: string; structure: any[]; unsaved: boolean; /** It is being created, as an Entity or a Page Builder: it isn't in the site, and its name may be only ours. */ creating?: string }

const MAX = 3_000_000;
const newId = () => Helpers.randomString(12) as string;
const isField = (node: any) => fieldIsWritable(node) as boolean;

/** A canvas as the browser sends it: nodes and nothing else. */
export function canvasOf(raw: unknown): any[] | null {
  if (!Array.isArray(raw) || JSON.stringify(raw).length > MAX) return null;
  const clean = (nodes: any[]): any[] => nodes.filter((n) => n && typeof n === "object" && typeof n.element === "string").map((n) => ({
    ...(typeof n.node === "string" ? { node: n.node } : {}), element: n.element,
    data: n.data && typeof n.data === "object" && !Array.isArray(n.data) ? n.data : {},
    ...(Array.isArray(n.elements) ? { elements: clean(n.elements) } : {}),
  }));
  return clean(raw);
}

/** The canvas that goes with what the user says, when it is of the document they design. */
export function openDesign(ref: any, given: any): OpenDesign | null {
  const structure = ref ? canvasOf(given?.elements) : null;
  return structure && { name: ref.__NAME__, structure, unsaved: !!given.unsaved };
}

/** The same of one being created, which goes by the name it has in the form, or by "New Page". */
export function newDesign(given: any): OpenDesign | null {
  const creating = ["Entity", "Page Builder"].find((t) => t === given?.creating);
  const structure = creating ? canvasOf(given.elements) : null;
  return structure && { name: text(given.name, 100) || (creating === "Entity" ? "New Entity" : "New Page"), structure, unsaved: true, creating };
}
export const isOpen = (name: unknown, open: OpenDesign | null) => !!open && !!key(name) && key(name) === key(open.name);

/** The one entity or page a plan makes or changes, when it does nothing else: what can be seen in its designer. */
export function onlyChange(plan: Plan): { entity?: EntitySpec; page?: PageSpec } | null {
  const [entity, page] = [plan.entities[0], plan.pages[0]];
  if ([plan.apps, plan.modules, plan.requires, plan.code].some((l) => list(l).length) || plan.entities.length + plan.pages.length !== 1) return null;
  return { entity, page };
}

/** Every node with an id: the designer's own. */
export const withIds = (nodes: any[]): any[] => nodes.map((n) => ({ ...n, node: n.node ?? newId(), ...(n.elements ? { elements: withIds(n.elements) } : {}) }));

/** What says whether a design is another one: its elements and what is written in them. */
const said = (nodes: any[]): any[] => list(nodes).map((n) => ({
  element: n.element,
  data: Object.fromEntries(Object.entries(n.data ?? {}).filter(([k, v]) => !["id", "key"].includes(k) && v !== "" && v !== null && v !== undefined).map(([k, v]) => [k, String(typeof v === "object" ? JSON.stringify(v) : v)])),
  elements: said(n.elements),
}));
export const fingerprint = (structure: any[]): string => structureHash(said(structure));

/** The canvas with the change in it, and which of its elements are new or not as they were. */
export function intoDesign({ entity, page }: { entity?: EntitySpec; page?: PageSpec }, canvas: any[]) {
  const before = new Map([...walk(canvas)].map(({ node }) => [node.node, JSON.stringify(said([{ ...node, elements: [] }]))]));
  const { doc_structure = null, ...definition } = entity?.action === "create" ? newDefinition(entity, newId) as Record<string, any> : page?.action === "create" ? { name: page.name, module: page.module } : {};
  const elements = doc_structure ?? (entity ? applyFields(structuredClone(canvas), entity, newId, isField) : withIds(page!.elements));
  const added: string[] = [], changed: string[] = [];
  const left = new Set(before.keys());
  for (const { node, path } of walk(elements)) {
    const was = before.get(node.node);
    left.delete(node.node);
    // Inside something new, everything is.
    if (was === undefined) { if (!path.slice(0, -1).some((p) => added.includes(p.node.node))) added.push(node.node); }
    else if (was !== JSON.stringify(said([{ ...node, elements: [] }]))) changed.push(node.node);
  }
  // What a new one has besides its design goes in the form.
  return { elements, added, changed, removed: left.size, ...(Object.keys(definition).length ? { fields: definition } : {}) };
}
