/**
 * Entities as the assistant (assistant.ts) sees them: a plain list of fields
 * instead of the designer's tree. It reads one from a definition, checks a
 * plan of several and turns each into the definition the Entity model saves.
 *
 * The plan comes from a model or a browser: `checkPlan` rebuilds it from the
 * properties it knows, and nothing else reaches a definition. No option is
 * removed and no field changes its type; a field is removed only when the
 * plan names it in `remove`, which the user confirms apart.
 */

import { namingSeriesError } from "loopar";
import { compileFormula } from "loopar/core/global/formula";

export type FieldType = keyof typeof FIELD_TYPES;

export interface FieldSpec {
  name: string;
  label?: string;
  type?: FieldType;
  /** select: its values. */
  options?: string[];
  /** link / table: the entity it points to. */
  entity?: string;
  required?: boolean;
  unique?: boolean;
  in_list?: boolean;
  read_only?: boolean;
  default?: string;
  description?: string;
  /** Computed from other fields (core/global/formula.ts). */
  formula?: string;
  /** Title of the panel it goes in (new entities). */
  section?: string;
  /** The field it goes next to (existing entities). */
  after?: string;
}

/** Rows of fields, under a panel with that title when it has one. */
export interface Arrange { title?: string; rows: string[][] }

export interface EntitySpec {
  action: "create" | "edit";
  name: string;
  module?: string;
  purpose?: string;
  is_child?: boolean;
  is_single?: boolean;
  data_kind?: string;
  /** How a record gets its name: typed by the user, by the system, or numbered ("INV-.####"). */
  naming?: "typed" | "auto" | "series";
  naming_series?: string;
  title_field?: string;
  fields: FieldSpec[];
  /** edit: fields to take away. */
  remove?: string[];
  /** edit: fields to put side by side, wherever they are now. */
  arrange?: Arrange[];
}

export interface EntityPlan { entities: EntitySpec[] }

/** What the plan is checked against: the site's entities and modules. */
export interface PlanContext {
  entity(name: string): { name: string; type: string; is_child: boolean; is_single: boolean; structure: any[] } | null;
  module(name: string): string | null;
}

const T = (element: string, format?: string, extra: Record<string, any> = {}) => ({ element, format, wide: false, ...extra });

/** The types a field may be asked with, and the designer element of each. */
export const FIELD_TYPES = {
  text: T("input"),
  long_text: T("textarea", undefined, { wide: true }),
  rich_text: T("markdown_input", undefined, { wide: true }),
  email: T("input", "email"),
  phone: T("input", "phone"),
  url: T("input", "url"),
  integer: T("input", "int"),
  decimal: T("input", "decimal"),
  currency: T("input", "currency"),
  percent: T("input", "percent"),
  date: T("date"),
  datetime: T("date_time"),
  time: T("time"),
  yes_no: T("switch"),
  select: T("select"),
  link: T("connection"),
  table: T("form_table", undefined, { wide: true }),
  file: T("file_input"),
  image: T("image_input"),
  color: T("color_picker"),
};

export const DATA_KINDS = ["config", "master", "transaction"];
const MAX_ENTITIES = 20;
const MAX_FIELDS = 80;
/** Written by the framework on every record: an entity never declares them. */
const RESERVED = new Set(["name", "id", "parent_id", "parent_document", "created_at", "updated_at", "deleted_at", "created_by", "updated_by", "translations"]);

export const on = (v: unknown) => [1, "1", true, "true"].includes(v as any);
export const text = (v: unknown, max = 500) => String(v ?? "").replace(/<[^>]*>/g, "").trim().slice(0, max);
export const key = (name: unknown) => String(name ?? "").toLowerCase().replace(/[\s_-]/g, "");
export const list = (v: unknown): any[] => (Array.isArray(v) ? v : []);
const titled = (name: string) => name.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

/** Every node of a structure with the path of arrays that leads to it. */
export function* walk(nodes: any[], parents: { list: any[]; index: number; node: any }[] = []): Generator<{ node: any; path: typeof parents }> {
  for (const [index, node] of list(nodes).entries()) {
    const path = [...parents, { list: nodes, index, node }];
    yield { node, path };
    yield* walk(node?.elements, path);
  }
}

const typeOf = (node: any): FieldType | null => {
  const format = node.data?.format || undefined;
  const all = Object.entries(FIELD_TYPES).filter(([, t]) => t.element === node.element);
  return ((all.find(([, t]) => t.format === format) ?? all.find(([, t]) => !t.format))?.[0] as FieldType) ?? null;
};

/** The options of a select, without their labels (`value:Label`). */
const optionValues = (options: unknown) => String(options ?? "").split("\n").map((o) => o.split(":")[0].trim()).filter(Boolean);

/** The fields of a definition, as the assistant reads them. */
export function readFields(structure: any[], isField: (node: any) => boolean) {
  const fields = [];
  for (const { node } of walk(structure)) {
    const d = node?.data ?? {};
    if (!d.name || !isField(node)) continue;
    const type = typeOf(node);
    fields.push({
      name: d.name,
      label: d.label || undefined,
      type: type ?? `other (${node.element})`,
      ...(type === "select" ? { options: optionValues(d.options) } : {}),
      ...(type === "link" || type === "table" ? { entity: optionValues(d.options)[0] } : {}),
      ...(on(d.required) ? { required: true } : {}),
      ...(on(d.unique) ? { unique: true } : {}),
      ...(on(d.in_list_view) ? { in_list: true } : {}),
      ...(on(d.read_only) ? { read_only: true } : {}),
      ...(on(d.hidden) ? { hidden: true } : {}),
      ...(d.formula ? { formula: String(d.formula) } : {}),
      ...(d.description ? { description: text(d.description, 200) } : {}),
    });
  }
  return fields;
}

const FLAGS = ["required", "unique", "in_list", "read_only"] as const;

/**
 * The plan as it can be built, and everything that prevents it — said so the
 * model that wrote it can correct it.
 */
export function checkEntities(given: any[], ctx: PlanContext): { entities: EntitySpec[]; problems: string[] } {
  const problems: string[] = [];
  const entities: EntitySpec[] = [];
  if (given.length > MAX_ENTITIES) problems.push(`A plan has at most ${MAX_ENTITIES} entities: split it.`);

  const planned = new Map<string, any>();
  for (const e of given.slice(0, MAX_ENTITIES)) {
    if (planned.has(key(e?.name))) problems.push(`${text(e?.name)}: it is twice in the plan.`);
    planned.set(key(e?.name), e);
  }

  /** What `name` will be once the plan is built. */
  const target = (name: string) => {
    const existing = ctx.entity(name);
    if (existing) return existing;
    const e = planned.get(key(name));
    return e ? { name: text(e.name), is_child: on(e.is_child), is_single: on(e.is_single) } : null;
  };

  for (const e of given.slice(0, MAX_ENTITIES)) {
    const name = text(e?.name, 100);
    const say = (message: string) => problems.push(`${name || "An entity without name"}: ${message}`);
    const existing = ctx.entity(name);
    const edit = e?.action === "edit";
    if (!edit && e?.action !== "create") say('its action is "create" or "edit".');

    const spec: EntitySpec = { action: edit ? "edit" : "create", name: edit ? existing?.name ?? name : name, purpose: text(e?.purpose) || undefined, fields: [] };

    if (edit) {
      if (!existing) say("it doesn't exist: it can't be edited.");
      else if (existing.type !== "Entity") say(`it is made with ${existing.type}, not a plain entity: it is changed in its designer.`);
    } else {
      if (existing) say(`it already exists ("${existing.name}", ${existing.type}): edit it or use another name.`);
      if (name.length < 3 || name.length > 64 || !/^[A-Z][a-zA-Z0-9]*( [A-Z][a-zA-Z0-9]*)*$/.test(name)) {
        say("its name is 3 to 64 letters and digits, singular, each word starting with a capital (Night Shift).");
      }
      const module = ctx.module(String(e?.module ?? ""));
      if (!module) say(`the module "${text(e?.module)}" doesn't exist: use one of list_modules.`);
      else spec.module = module;
      if (on(e.is_child)) spec.is_child = true;
      if (on(e.is_single)) spec.is_single = true;
      if (spec.is_child && spec.is_single) say("a child entity can't be single.");
      if (!spec.is_child && !spec.is_single) {
        if (e.data_kind && !DATA_KINDS.includes(e.data_kind)) say(`data_kind is one of ${DATA_KINDS.join(", ")}.`);
        else if (e.data_kind) spec.data_kind = e.data_kind;
        spec.naming = ["typed", "auto", "series"].includes(e.naming) ? e.naming : "typed";
        if (spec.naming === "series") {
          spec.naming_series = text(e.naming_series, 60);
          const issue = spec.naming_series ? namingSeriesError(spec.naming_series) : "it needs a pattern";
          if (issue) say(`naming_series, like "INV-.####": ${issue}`);
        }
      }
    }

    const before = new Map<string, any>();
    if (edit && existing) for (const { node } of walk(existing.structure)) if (node?.data?.name) before.set(node.data.name, node);

    const fields = list(e?.fields);
    if (!edit && !fields.length) say("it has no fields.");
    if (fields.length > MAX_FIELDS) say(`at most ${MAX_FIELDS} fields.`);
    const names = new Set<string>();
    for (const f of fields.slice(0, MAX_FIELDS)) {
      const fname = text(f?.name, 100);
      const sayField = (message: string) => say(`field ${fname || "(no name)"}: ${message}`);
      if (!/^[a-z][a-z0-9_]{1,63}$/.test(fname)) { sayField("its name is snake_case, 2 to 64 characters."); continue; }
      if (RESERVED.has(fname)) { sayField("the framework adds it itself: leave it out."); continue; }
      if (names.has(fname)) { sayField("it is twice."); continue; }
      names.add(fname);

      const old = before.get(fname);
      const oldType = old && typeOf(old);
      const type = (f.type || oldType || "") as FieldType;
      if (!old && !Object.hasOwn(FIELD_TYPES, type)) { sayField(`its type is one of ${Object.keys(FIELD_TYPES).join(", ")}.`); continue; }
      if (old && f.type && f.type !== oldType) sayField(`it is ${oldType ?? old.element} and its type isn't changed here: its data could be lost. Add another field, or leave it.`);

      const field: FieldSpec = { name: fname };
      if (!old) { field.type = type; field.label = text(f.label, 100) || titled(fname); }
      else if (f.label) field.label = text(f.label, 100);
      for (const flag of FLAGS) if (f[flag] !== undefined && f[flag] !== null) field[flag] = on(f[flag]);
      if (f.description) field.description = text(f.description);
      if (f.formula) {
        field.formula = String(f.formula).trim().slice(0, 500);
        field.read_only = true;
        const { error, fields: reads = [], tables = [] } = compileFormula(field.formula);
        if (error) sayField(`its formula: ${error}.`);
        // A name it doesn't know counts as 0, without a word.
        const declared = new Set([...before.keys(), ...fields.map((x) => x?.name)]);
        const unknown = [...reads, ...tables].filter((n) => !declared.has(n) && n !== "name");
        if (unknown.length) sayField(`its formula reads ${unknown.join(", ")}, not a field of this entity.`);
        for (const table of tables) {
          const child = fields.find((x) => x?.name === table)?.entity ?? optionValues(before.get(table)?.data?.options)[0];
          const own = [...list(planned.get(key(child))?.fields).map((x) => x?.name), ...[...walk(ctx.entity(child)?.structure ?? [])].map((h) => h.node?.data?.name)];
          for (const [, column] of field.formula.matchAll(new RegExp(`\\b${table}\\.(\\w+)`, "g"))) if (!own.includes(column)) sayField(`its formula reads ${table}.${column}, not a field of ${child}.`);
        }
      }
      if (f.default !== undefined && f.default !== null && f.default !== "") field.default = text(f.default, 200);

      if (type === "select" && (!old || f.options)) {
        // A line break or a colon would be read as another option or its label.
        field.options = [...new Set(list(f.options).map((o) => text(o, 100).replace(/[\n:]+/g, " ").trim()).filter(Boolean))];
        if (!field.options.length) sayField("a select needs its options.");
        const gone = old ? optionValues(old.data?.options).filter((o) => !field.options!.includes(o)) : [];
        if (gone.length) sayField(`records may have ${gone.map((o) => `"${o}"`).join(", ")}: keep the options it has and add yours.`);
        if (field.default && !field.options.includes(field.default)) sayField(`its default "${field.default}" is not one of its options.`);
      }
      if ((type === "link" || type === "table") && !old) {
        const to = target(String(f.entity ?? ""));
        if (!to) sayField(`the entity "${text(f.entity)}" doesn't exist and isn't in the plan.`);
        else {
          field.entity = to.name;
          if (type === "table" && !to.is_child) sayField(`a table holds a child entity, and ${to.name} isn't one: use a link, or create a child entity for its rows.`);
          if (type === "table" && spec.is_child) sayField("a child entity has no tables of its own.");
          if (type === "link" && (to.is_child || to.is_single)) sayField(`${to.name} is ${to.is_child ? "a child" : "a single"} entity: its records can't be linked to.`);
        }
      }
      // In a table, a required field that isn't a column can only be filled by opening the row.
      if (!edit && spec.is_child && field.required && field.in_list === undefined) field.in_list = true;
      if (!edit && f.section) field.section = text(f.section, 80);
      if (edit && !old && f.after) {
        if (before.has(f.after) || names.has(f.after)) field.after = f.after;
        else sayField(`after: "${text(f.after)}" is not one of its fields.`);
      }
      // An edit that repeats a field as it is changes nothing.
      if (!old || Object.keys(field).length > 1) spec.fields.push(field);
    }
    if (edit && existing) {
      const remove = [...new Set(list(e.remove).map((n) => text(n, 100)))];
      for (const gone of remove) {
        if (RESERVED.has(gone) || !before.has(gone)) say(`remove: "${gone}" is not one of its fields.`);
        else if (names.has(gone)) say(`remove: "${gone}" is also in fields.`);
        // A formula left without one of its fields would count it as 0.
        for (const [other, node] of before) {
          const formula = spec.fields.find((f) => f.name === other)?.formula ?? node.data?.formula;
          if (!remove.includes(other) && formula && new RegExp(`\\b${gone}\\b`).test(String(formula))) say(`remove: "${gone}" is in the formula of ${other}: change that formula or remove it too.`);
        }
      }
      if (remove.length) spec.remove = remove;
      const placed = new Set<string>();
      const arrange = list(e.arrange).map((g) => ({
        ...(g?.title ? { title: text(g.title, 80) } : {}),
        rows: list(g?.rows).map((row) => list(row).map((n) => text(n, 100)).filter(Boolean)).filter((row) => row.length),
      })).filter((g) => g.rows.length);
      for (const row of arrange.flatMap((g) => g.rows)) {
        if (row.length > 4) say("arrange: a row has at most 4 fields.");
        for (const n of row) {
          if (placed.has(n)) say(`arrange: "${n}" is twice.`);
          else if (remove.includes(n) || !(before.has(n) || names.has(n))) say(`arrange: "${n}" is not one of its fields.`);
          placed.add(n);
        }
      }
      if (arrange.length) spec.arrange = arrange;
      if (!spec.fields.length && !remove.length && !arrange.length) say("the plan changes nothing in it.");
    }

    if (!edit && e?.title_field && e.title_field !== "name") {
      if (spec.fields.some((f) => f.name === e.title_field)) spec.title_field = e.title_field;
      else say(`title_field "${text(e.title_field)}" is not one of its fields.`);
    }
    entities.push(spec);
  }

  return { entities, problems };
}

/** The plan's entities, each after the ones it points to (in a circle, as they come). */
export function buildOrder(plan: EntityPlan): EntitySpec[] {
  const byKey = new Map(plan.entities.map((e) => [key(e.name), e]));
  const done = new Set<EntitySpec>();
  const visit = (e: EntitySpec, open = new Set<EntitySpec>()) => {
    if (done.has(e) || open.has(e)) return;
    open.add(e);
    // A table needs its child entity saved; a link reads better with it there.
    const points = [...e.fields].sort((a, b) => Number(b.type === "table") - Number(a.type === "table"));
    for (const f of points) { const to = f.entity && byKey.get(key(f.entity)); if (to) visit(to, open); }
    done.add(e);
  };
  for (const e of plan.entities) visit(e);
  return [...done];
}

/** The designer data of a field: only what the spec says. */
function fieldData(f: FieldSpec) {
  const data: Record<string, any> = {};
  if (f.label !== undefined) data.label = f.label;
  if (f.options) data.options = f.options.join("\n");
  if (f.entity) data.options = f.entity;
  if (f.required !== undefined) data.required = f.required ? 1 : 0;
  if (f.unique !== undefined) data.unique = f.unique ? 1 : 0;
  if (f.in_list !== undefined) data.in_list_view = f.in_list ? 1 : 0;
  if (f.read_only !== undefined) data.read_only = f.read_only ? 1 : 0;
  if (f.default !== undefined) data.default_value = f.default;
  if (f.description !== undefined) data.description = f.description;
  if (f.formula !== undefined) data.formula = f.formula;
  return data;
}

type NewNode = (element: string, data: Record<string, any>, elements?: any[]) => any;

const fieldNode = (f: FieldSpec, node: NewNode) => {
  const t = FIELD_TYPES[f.type!];
  return node(t.element, { name: f.name, ...(t.format ? { format: t.format } : {}), ...fieldData(f) });
};
const isWide = (f: FieldSpec) => FIELD_TYPES[f.type!].wide;

/** Two fields per row; texts and tables across it. */
function layout(fields: FieldSpec[], node: NewNode) {
  const out: any[] = [];
  let pair: FieldSpec[] = [];
  const flush = () => {
    if (pair.length) out.push(node("row", { layout: "[50,50]" }, [0, 1].map((i) => node("col", {}, pair[i] ? [fieldNode(pair[i], node)] : []))));
    pair = [];
  };
  for (const f of fields) {
    if (isWide(f)) { flush(); out.push(fieldNode(f, node)); continue; }
    pair.push(f);
    if (pair.length === 2) flush();
  }
  flush();
  return out;
}

/** The definition of a new entity, for `newDocument("Entity", …)`. */
export function newDefinition(spec: EntitySpec, newId: () => string) {
  const node: NewNode = (element, data, elements) => ({ node: newId(), element, data, ...(elements ? { elements } : {}) });
  const structure: any[] = [];
  // Hidden, a new record names itself (core-document.ts); visible, the model adds it.
  if (spec.is_child || spec.naming === "auto" || spec.naming === "series") {
    const shown = spec.naming === "series" ? { in_list_view: 1, searchable: 1 } : {};
    structure.push(node("input", { name: "name", label: "Name", required: 1, unique: 1, hidden: 1, ...shown, write_policy: "create_only" }));
  }
  if (spec.is_child) structure.push(...spec.fields.map((f) => fieldNode(f, node)));
  else {
    // Sections in the order they first appear; the fields without one, first.
    const sections = new Map<string, FieldSpec[]>([["", []]]);
    for (const f of spec.fields) sections.set(f.section ?? "", [...(sections.get(f.section ?? "") ?? []), f]);
    for (const [title, fields] of sections) {
      if (!fields.length) continue;
      const rows = layout(fields, node);
      structure.push(...(title ? [node("panel", { label: title, title }, rows)] : rows));
    }
  }
  return {
    name: spec.name,
    module: spec.module,
    default_list_view: "List",
    is_child: spec.is_child ? 1 : 0,
    is_single: spec.is_single ? 1 : 0,
    is_virtual: 0,
    is_builder: 0,
    ...(spec.data_kind ? { data_kind: spec.data_kind } : {}),
    ...(spec.naming_series ? { naming_series: spec.naming_series } : {}),
    enable_history: spec.is_child ? 0 : 1,
    title_fields: spec.title_field ?? "name",
    search_fields: [...new Set(["name", ...(spec.title_field ? [spec.title_field] : [])])].join(","),
    doc_structure: structure,
  };
}

/** Takes the group's fields from where they are and puts them in rows, where the first of them was. */
function arrange(structure: any[], group: Arrange, node: NewNode, find: (name?: string) => { node: any; path: { list: any[]; index: number; node: any }[] } | null) {
  const names = group.rows.flat();
  const first = find(names[0]);
  if (!first) return;
  // The outermost row it is in: a row goes under it, not inside one of its columns.
  const place = first.path.find((p) => p.node.element === "row") ?? first.path[first.path.length - 1];
  const mark = { element: "row", data: {} } as any;
  place.list.splice(place.index, 0, mark);
  const taken = new Map<string, any>();
  for (const name of names) {
    const hit = find(name);
    if (!hit) continue;
    const at = hit.path[hit.path.length - 1];
    at.list.splice(at.index, 1);
    taken.set(name, hit.node);
    // The row it leaves with nothing in it goes too.
    const row = hit.path.findLast((p) => p.node.element === "row");
    if (row && !list(row.node.elements).some((col) => list(col?.elements).length)) row.list.splice(row.list.indexOf(row.node), 1);
  }
  const rows = group.rows.map((row) => row.map((name) => taken.get(name)).filter(Boolean)).filter((row) => row.length)
    .map((row) => (row.length === 1 ? row[0] : node("row", { layout: `[${row.map((_, i) => Math.floor(100 / row.length) + (i < 100 % row.length ? 1 : 0)).join(",")}]` }, row.map((field) => node("col", {}, [field])))));
  place.list.splice(place.list.indexOf(mark), 1, ...(group.title ? [node("panel", { label: group.title, title: group.title }, rows)] : rows));
}

/** Adds, changes and removes the spec's fields in an existing structure (in place). */
export function applyFields(structure: any[], spec: EntitySpec, newId: () => string, isField: (node: any) => boolean) {
  const node: NewNode = (element, data, elements) => ({ node: newId(), element, data, ...(elements ? { elements } : {}) });
  const find = (name?: string) => {
    for (const hit of walk(structure)) if (hit.node?.data?.name === name && isField(hit.node)) return hit;
    return null;
  };
  for (const gone of spec.remove ?? []) {
    const hit = find(gone);
    const at = hit?.path[hit.path.length - 1];
    if (at) at.list.splice(at.index, 1);
  }
  let previous: string | undefined;
  for (const f of spec.fields) {
    const old = find(f.name);
    if (old) { Object.assign(old.node.data, fieldData(f)); continue; }

    // Next to the field it names, the last one added, or the last one people see.
    let anchor = find(f.after ?? previous);
    if (!anchor) for (const hit of walk(structure)) if (isField(hit.node) && hit.node.data?.name && !on(hit.node.data.hidden)) anchor = hit;
    previous = f.name;
    const added = fieldNode(f, node);
    if (!anchor) { structure.push(added); continue; }
    // A text or a table doesn't fit in a column: after the whole row.
    const row = anchor.path.find((p) => p.node.element === "row");
    const at = isWide(f) && row ? row : anchor.path[anchor.path.length - 1];
    at.list.splice(at.index + 1, 0, added);
  }
  for (const group of spec.arrange ?? []) arrange(structure, group, node, find);
  return structure;
}
