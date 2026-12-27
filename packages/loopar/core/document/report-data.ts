'use strict';

/**
 * Answers a data report (global/report-spec.ts) as one user sees it: they must
 * be able to list every entity it reads, and an "own" scope narrows each to
 * their records. Only plain, readable fields take part (no secrets, nothing
 * hidden). Who wrote the report — a person or the assistant — never matters:
 * it is checked here each time it is asked for.
 */
import { Op } from 'db-env';
import { loopar } from '../loopar.ts';
import { fileManage } from '../file-manage.ts';
import { PermissionManager, SCOPE } from '../auth/PermissionManager.ts';
import { resolveColumnFormat } from '../global/element-definition.ts';
import { isAuditableEntity, CREATED_BY_COLUMN } from '../global/audit.ts';
import { isListableField } from '../global/list-settings.ts';
import { filterKind, normalizeFilter, parseFilterKey, isNumericField, filterKey, RANGE_SEPARATOR, SYSTEM_DATE_FIELDS } from '../global/list-filters.ts';
import { emptyGroup, mergeGroup, DEFAULT_GRAIN } from '../global/list-report.ts';
import { compileFormula, evaluateFormula, isVirtualField } from '../global/formula.ts';
import { parseOptionLines } from '../global/select-options.ts';
import { dayOf, bucketOf } from '../global/date-buckets.ts';
import { PARENT, MAX_DATA_ROWS, shapeReport, periodDays, bucketsOf } from '../global/report-spec.ts';
import type { DataReport, Days, ReportValue } from '../global/report-spec.ts';
import { __ } from '../global/i18n.ts';
import { operatorCondition } from './base-document.ts';
import { resolveTokens } from './dashboard.ts';

/** Groups read from the database; past it the rows are incomplete and it says so (the totals never are). */
const MAX_SQL_GROUPS = 50_000;
/** Different values looked at to count them. */
const MAX_DISTINCT = 200_000;
const KINDS = ["Entity", "Contact Form"];

interface Field { element: string; data: Record<string, any> }
interface Source { alias: string; entity: string; ref: any; link: string | null; from: Source | null }
interface Column { path: string; sql: string; field: Field; kind: string; source: Source }

const pad = (n: number) => String(n).padStart(2, "0");
const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const on = (v: unknown) => loopar.utils.trueValue(v);

/** The fields of an entity a report may use, by name. */
export function reportFields(ref: any): Map<string, Field> {
  const out = new Map<string, Field>();
  const walk = (nodes: any[]) => {
    for (const n of nodes || []) {
      // Hidden in the form and said to be of the list (the balance of an invoice): the form shows it its own way.
      const shown = on(n?.data?.in_list_view) ? { ...n, data: { ...n.data, hidden: 0 } } : n;
      if (isListableField(shown) && !isVirtualField(n.data)) out.set(n.data.name, { element: n.element, data: n.data });
      walk(n?.elements);
    }
  };
  walk(fileManage.getStructure(ref) || []);
  out.set("name", { element: INPUT, data: { name: "name", label: out.get("name")?.data.label || "Name" } });
  if (isAuditableEntity(ref)) for (const [name, label] of Object.entries(SYSTEM_DATE_FIELDS)) out.set(name, { element: DATE_TIME, data: { name, label } });
  return out;
}

/** The entity a link field points to; a link to several records isn't followed. */
export const linkTarget = (field: Field | undefined): any => {
  if (field?.element !== CONNECTION || on(field.data.multiple)) return null;
  const name = String(field.data.options ?? "").trim();
  return name && !name.includes("\n") ? loopar.getRef(name) : null;
};

/** The entities whose records have rows of this child entity. */
export const parentsOf = (child: string): string[] => (Object.values(loopar.getRefs()) as any[])
  .filter((ref) => KINDS.includes(ref.__TYPE__) && !Number(ref.is_child) && !Number(ref.is_single) && childTables(ref).includes(loopar.getRef(child)?.__NAME__))
  .map((ref) => ref.__NAME__);

export const childTables = (ref: any): string[] => {
  const out: string[] = [];
  const walk = (nodes: any[]) => { for (const n of nodes || []) { if (n?.element === FORM_TABLE && loopar.getRef(n.data?.options)) out.push(loopar.getRef(n.data.options)!.__NAME__); walk(n?.elements); } };
  walk(fileManage.getStructure(ref) || []);
  return out;
};

/** How far the user may read an entity in figures, or null. A portal's grant is for its own pages. */
export function readScope(entity: string, user: string | null = loopar.auth.user()) {
  const scope = PermissionManager.scope(entity, "list", user);
  return scope && scope !== SCOPE.PORTAL ? scope : null;
}

class Refused extends Error {}

/** A report resolved against the site: its sources, its columns and what is wrong. */
function resolve(raw: unknown, user: string | null) {
  const { report, problems } = shapeReport(raw);
  const denied = new Set<string>();
  const sources = new Map<string, Source>();
  const columns = new Map<string, Column>();
  const fields = new Map<string, Map<string, Field>>();
  const fieldsOf = (ref: any) => { if (!fields.has(ref.__NAME__)) fields.set(ref.__NAME__, reportFields(ref)); return fields.get(ref.__NAME__)!; };
  const say = (m: string) => { if (!problems.includes(m)) problems.push(m); };

  const base = loopar.getRef(report.entity) as any;
  const parent = report.of ? loopar.getRef(report.of) as any : null;
  if (report.entity && (!base || !KINDS.includes(base.__TYPE__))) say(`"${report.entity}" isn't an entity of this site.`);
  else if (base) {
    report.entity = base.__NAME__;
    if (Number(base.is_single) || Number(base.is_virtual)) say(`${base.__NAME__} keeps no records of its own in the database: a report can't read it.`);
    if (Number(base.is_child)) {
      if (!parent || !childTables(parent).includes(base.__NAME__)) say(`${base.__NAME__} are rows of other records: say whose with \`of\` (${parentsOf(base.__NAME__).join(", ") || "nobody uses it"}).`);
      else report.of = parent.__NAME__;
    } else if (report.of) say(`${base.__NAME__} isn't a child entity: it has no \`of\`.`);
  }
  if (problems.length || !base) return { report, problems, denied: [] as string[], sources, columns, base: null as Source | null };

  const add = (key: string, ref: any, link: string | null, from: Source | null): Source => {
    const source = { alias: `t${sources.size}`, entity: ref.__NAME__, ref, link, from };
    sources.set(key, source);
    // The rows of a record are as readable as the record.
    if (!Number(ref.is_child) && !readScope(ref.__NAME__, user)) denied.add(ref.__NAME__);
    return source;
  };
  const root = add("", base, null, null);
  // Always there: it says which rows count, and whether they were deleted with it.
  if (parent) add(PARENT, parent, PARENT, root);

  const column = (path: string): Column | null => {
    if (columns.has(path)) return columns.get(path)!;
    const steps = path.split(".");
    const name = steps.pop()!;
    let source = root;
    let key = "";
    try {
      for (const step of steps) {
        key = key ? `${key}.${step}` : step;
        let next = sources.get(key);
        if (!next) {
          const target = linkTarget(fieldsOf(source.ref).get(step));
          if (!target) throw new Refused(`${path}: ${step} isn't a link of ${source.entity}.`);
          if (!KINDS.includes(target.__TYPE__) || Number(target.is_single) || Number(target.is_virtual)) throw new Refused(`${path}: ${target.__NAME__} can't be read in a report.`);
          next = add(key, target, step, source);
        }
        source = next;
      }
      const field = fieldsOf(source.ref).get(name);
      if (!field) throw new Refused(`${path}: ${source.entity} has no field "${name}" a report can use.`);
      const found = { path, sql: `${source.alias}.${name}`, field, kind: filterKind(field), source };
      columns.set(path, found);
      return found;
    } catch (e) {
      if (!(e instanceof Refused)) throw e;
      say(e.message);
      return null;
    }
  };

  for (const g of report.groups) {
    const c = column(g.field);
    if (c && ["date", "datetime"].includes(c.kind)) g.grain ||= DEFAULT_GRAIN;
    else if (c && g.grain) delete g.grain;
  }
  for (const v of report.values) {
    if (v.formula) {
      const compiled = compileFormula(v.formula);
      if (compiled.error) { say(`Value ${v.key}: ${compiled.error}`); continue; }
      const known = new Set(report.values.filter((x) => !x.formula).flatMap((x) => [x.key, `${x.key}_total`, ...(report.period?.compare ? [`${x.key}_before`] : [])]));
      for (const name of compiled.fields) if (!known.has(name)) say(`Value ${v.key}: its formula reads "${name}", which isn't a value of the report${/_before$/.test(name) ? " (_before needs a period with compare)" : ""}.`);
      if (compiled.tables.length || compiled.refs.length) say(`Value ${v.key}: its formula only works with the other values (sales, sales_before, sales_total).`);
    } else if (v.field) {
      const c = column(v.field);
      if (!c) continue;
      if (v.fn !== "count_distinct" && !isNumericField(c.field)) say(`Value ${v.key}: ${v.field} isn't a number.`);
      // Its record would add up once per row that points to it.
      else if (["sum", "avg"].includes(v.fn!) && c.source !== root) say(`Value ${v.key}: ${v.field} is of ${c.source.entity}, and would add up once per ${root.entity}. Make the report of ${c.source.entity}, or use a field of ${root.entity}.`);
    }
  }
  const conditions: { filter: any; column: Column }[] = [];
  for (const [key, value] of Object.entries(report.filters || {})) {
    const { field: path, op } = parseFilterKey(key);
    const c = column(path);
    if (!c) continue;
    const kind = c.kind;
    const typed = Array.isArray(value) ? value.map((v) => resolveTokens(v, user)) : resolveTokens(value, user);
    // A list may hold values with commas: they stay whole.
    const filter = Array.isArray(typed) && kind !== "number"
      ? (["choice"].includes(kind) && ["in", "nin", null].includes(op) ? { field: c.sql, op: op || "in", value: typed.map(String) } : null)
      : normalizeFilter({ field: c.sql, op: op || (Array.isArray(typed) ? "in" : "eq"), value: Array.isArray(typed) ? typed.join(",") : typed, kind });
    if (!filter) say(`Filter "${key}": it doesn't fit ${c.path}, which is ${kind === "choice" ? "a choice" : `a ${kind}`}.`);
    else conditions.push({ filter, column: c });
    const allowed = kind === "choice" ? optionValues(c.field) : null;
    if (allowed && filter && ["eq", "ne", "in", "nin"].includes(filter.op)) {
      const unknown = [filter.value].flat().filter((v) => !allowed.has(String(v)));
      if (unknown.length) say(`Filter "${key}": ${unknown.join(", ")} isn't among its values (${[...allowed.keys()].slice(0, 30).join(", ")}).`);
    }
  }
  if (report.period) {
    const c = column(report.period.field);
    if (c && !["date", "datetime"].includes(c.kind)) say(`The period goes by ${report.period.field}, which isn't a date.`);
  }
  if (report.sort && !report.values.some((v) => v.key === report.sort!.by) && !report.groups.some((g) => g.field === report.sort!.by)) report.sort = null;
  return { report, problems, denied: [...denied], sources, columns, base: root, conditions };
}

/** { value: label } of a field with written options; null for a link or free text. */
export function optionValues(field: Field): Map<string, string> | null {
  if (![SELECT, RADIO_GROUP].includes(field.element) || typeof field.data.options !== "string") return null;
  const options = parseOptionLines(field.data.options);
  return options.length ? new Map(options.map((o: any) => [String(o.value), String(o.label ?? o.value)])) : null;
}

/** What is wrong with a report, for whoever writes it; [] when it can be asked for. */
export function checkReport(raw: unknown, user: string | null = loopar.auth.user()): { report: DataReport; problems: string[]; denied: string[] } {
  const { report, problems, denied } = resolve(raw, user);
  return { report, problems, denied };
}

/** A stored day as text on every database: a time of the day would make each record its own group. */
function dayColumn(sql: string) {
  const dialect = String(loopar.db.dialect || "").toLowerCase();
  if (dialect.includes("sqlite")) return loopar.db.knex.raw("substr(??, 1, 10)", [sql]);
  if (dialect.includes("postgres") || dialect === "pg") return loopar.db.knex.raw("to_char(??, 'YYYY-MM-DD')", [sql]);
  return loopar.db.knex.raw("date_format(??, '%Y-%m-%d')", [sql]);
}

type Plan = ReturnType<typeof resolve>;

/** The rows the report reads, joined and filtered, before grouping. */
function rowsOf(plan: Plan, days: Days | null, user: string | null) {
  const { report, sources, columns, base } = plan;
  const own = (s: Source) => !Number(s.ref.is_child) && readScope(s.entity, user) === SCOPE.OWN;
  const me = user ?? "__nobody__";
  let qb = loopar.db.qx()({ [base!.alias]: base!.entity });
  for (const s of sources.values()) {
    if (s === base) {
      if (own(s)) qb = qb.where(`${s.alias}.${CREATED_BY_COLUMN}`, me);
      if (isAuditableEntity(s.ref)) qb = qb.whereNull(`${s.alias}.__deleted_at__`);
    } else if (s.link === PARENT && s.from === base && report.of) {
      qb = qb.innerJoin({ [s.alias]: s.entity }, `${base!.alias}.parent_id`, `${s.alias}.id`).where(`${base!.alias}.parent_document`, s.entity);
      if (own(s)) qb = qb.where(`${s.alias}.${CREATED_BY_COLUMN}`, me);
      if (isAuditableEntity(s.ref)) qb = qb.whereNull(`${s.alias}.__deleted_at__`);
    } else {
      // A link to a record they may not see reads as empty; the row still counts.
      qb = qb.leftJoin({ [s.alias]: s.entity }, function () {
        this.on(`${s.from!.alias}.${s.link}`, `${s.alias}.name`);
        if (own(s)) this.andOnVal(`${s.alias}.${CREATED_BY_COLUMN}`, me);
      });
    }
  }
  const all: any[] = (plan.conditions || []).map(({ filter, column }) => {
    const condition = operatorCondition(filter, column.kind);
    // A switch never touched is off.
    return column.kind === "bool" && filter.op === "eq" && !filter.value ? { [Op.or]: [condition, { [column.sql]: null }] } : condition;
  }).filter(Boolean);
  if (days && report.period) {
    const c = columns.get(report.period.field)!;
    const filter = normalizeFilter({ field: c.sql, op: "between", value: `${days.from}${RANGE_SEPARATOR}${days.to}`, kind: c.kind });
    all.push(operatorCondition(filter, c.kind));
  }
  const where = all.length ? loopar.db.buildWhereCb({ [Op.and]: all }) : null;
  return where ? qb.where(where) : qb;
}

interface Group { keys: string[]; sums: ReturnType<typeof emptyGroup>; distinct: Record<string, Set<string>> }

/** Groups of one stretch of days, and its totals. */
async function read(plan: Plan, days: Days | null, user: string | null) {
  const { report, columns, base } = plan;
  const groups = report.groups.map((g) => ({ ...g, column: columns.get(g.field)! }));
  const numbers = [...new Set(report.values.filter((v) => v.field && v.fn !== "count_distinct").map((v) => v.field!))];
  const distinct = [...new Set(report.values.filter((v) => v.fn === "count_distinct").map((v) => v.field!))];
  const grouped = groups.map((g) => (g.grain && g.column.kind === "datetime" ? dayColumn(g.column.sql) : g.column.sql));

  const aggregated = (qb: any) => {
    qb = qb.count({ __count: `${base!.alias}.id` });
    numbers.forEach((path, i) => {
      const f = columns.get(path)!.sql;
      qb = qb.sum({ [`s${i}`]: f }).count({ [`n${i}`]: f }).min({ [`lo${i}`]: f }).max({ [`hi${i}`]: f });
    });
    return qb;
  };
  const partial = (row: any) => ({ count: row.__count, fields: Object.fromEntries(numbers.map((f, i) => [f, { sum: row[`s${i}`], n: row[`n${i}`], min: row[`lo${i}`], max: row[`hi${i}`] }])) });
  const selected = (qb: any) => { grouped.forEach((g, i) => { qb = typeof g === "string" ? qb.select({ [`g${i}`]: g }) : qb.select(loopar.db.knex.raw("? as ??", [g, `g${i}`])); }); return qb; };
  const keyOf = (row: any) => groups.map((g, i) => {
    const value = row[`g${i}`];
    if (value === null || value === undefined || value === "") return "";
    if (g.grain) { const day = dayOf(value); return day ? bucketOf(day, g.grain) : ""; }
    if (g.column.kind === "bool") return on(value) ? "1" : "0";
    return String(value instanceof Date ? value.toISOString() : value);
  });

  const found = new Map<string, Group>();
  const at = (keys: string[]) => {
    const id = JSON.stringify(keys);
    if (!found.has(id)) found.set(id, { keys, sums: emptyGroup(), distinct: Object.fromEntries(distinct.map((d) => [d, new Set<string>()])) });
    return found.get(id)!;
  };
  const totals: Group = { keys: [], sums: emptyGroup(), distinct: Object.fromEntries(distinct.map((d) => [d, new Set<string>()])) };
  let incomplete = false;

  const [whole] = await aggregated(rowsOf(plan, days, user));
  mergeGroup(totals.sums, partial(whole || {}));
  if (groups.length) {
    const rows = await selected(aggregated(rowsOf(plan, days, user))).groupBy(grouped).limit(MAX_SQL_GROUPS + 1);
    if (rows.length > MAX_SQL_GROUPS) { incomplete = true; rows.length = MAX_SQL_GROUPS; }
    for (const row of rows) mergeGroup(at(keyOf(row)).sums, partial(row));
  }
  for (const path of distinct) {
    const f = columns.get(path)!.sql;
    const rows = await selected(rowsOf(plan, days, user)).select({ __value: f }).whereNotNull(f).distinct().limit(MAX_DISTINCT + 1);
    if (rows.length > MAX_DISTINCT) { incomplete = true; rows.length = MAX_DISTINCT; }
    for (const row of rows) {
      if (row.__value === "") continue;
      const value = String(row.__value);
      totals.distinct[path].add(value);
      if (groups.length) at(keyOf(row)).distinct[path].add(value);
    }
  }
  return { groups: found, totals, incomplete };
}

/** The values of a group that come from the database; an empty group has none, but no sales are 0 sales. */
function plainValues(report: DataReport, group: Group | null): Record<string, number | null> {
  const out: Record<string, number | null> = {};
  for (const v of report.values) {
    if (v.formula) continue;
    if (v.fn === "count") { out[v.key] = group?.sums.count ?? 0; continue; }
    if (v.fn === "count_distinct") { out[v.key] = group?.distinct[v.field!]?.size ?? 0; continue; }
    const acc = group?.sums.fields[v.field!];
    out[v.key] = v.fn === "sum" ? acc?.sum ?? 0 : !acc?.n ? null : v.fn === "avg" ? acc.sum / acc.n : v.fn === "min" ? acc.min : acc.max;
    // Binary noise of adding decimals: 0.1 + 0.2.
    if (typeof out[v.key] === "number") out[v.key] = Math.round(out[v.key]! * 1e6) / 1e6;
  }
  return out;
}

const formatOf = (v: ReportValue, columns: Map<string, Column>) => {
  if (v.format) return v.format;
  return v.field && !["count", "count_distinct"].includes(v.fn!) && resolveColumnFormat(columns.get(v.field)?.field) === "currency" ? "currency" : "number";
};

const FN_LABEL: Record<string, (field: string) => string> = {
  count: () => __("Records"), count_distinct: (f) => __("Different {0}", [f]), sum: (f) => __("Sum of {0}", [f]),
  avg: (f) => __("Average of {0}", [f]), min: (f) => __("Min of {0}", [f]), max: (f) => __("Max of {0}", [f]),
};

export interface ReportRow { keys: string[]; labels: (string | null)[]; values: Record<string, number | null>; before?: Record<string, number | null> }
export interface ReportResult {
  entity: string;
  groups: { field: string; label: string; grain: string | null; kind: string }[];
  values: { key: string; label: string; format: string }[];
  rows: ReportRow[];
  /** The groups the limit left out, added up. */
  rest?: ReportRow & { count: number };
  totals: ReportRow;
  period: { field: string; range: string; now: Days | null; before: Days | null; compare: string | null } | null;
  chart: string;
  groupCount: number;
  incomplete: boolean;
  /** What it only reads of theirs: a 0 may not be a 0 for others. */
  own?: string[];
  /** The list with the records behind it, when a list can filter the same. */
  list?: { entity: string; params: Record<string, string> };
}

/** What a group's key reads as: an option's label, a record's title, Yes / No. */
async function labelsOf(column: Column, keys: string[]): Promise<Record<string, string>> {
  if (column.kind === "bool") return { "1": __("Yes"), "0": __("No") };
  const options = optionValues(column.field);
  if (options) return Object.fromEntries([...options].map(([value, label]) => [value, __(label)]));
  // The name of a record a link leads to is that record.
  const target = column.field.data.name === "name" ? column.source.ref : linkTarget(column.field);
  if (!target || !keys.length) return {};
  try {
    return await (await loopar.newDocument(target.__NAME__)).titlesFor(keys) || {};
  } catch (e) {
    console.warn(`[report] titles of ${target.__NAME__} failed:`, e?.message || e);
    return {};
  }
}

/** The filters of a list that show the same records, or null when it can't say them. */
function listOf(plan: Plan, days: Days | null) {
  const { report, columns } = plan;
  const paths = [...Object.keys(report.filters || {}).map((k) => parseFilterKey(k).field), ...report.groups.map((g) => g.field), ...(report.period ? [report.period.field] : [])];
  if (report.of || paths.some((p) => p.includes(".") || p === "name")) return undefined;
  const params: Record<string, string> = {};
  for (const { filter, column } of plan.conditions || []) {
    const key = filterKey(column.path, filter.op);
    if (key in params) return undefined;
    if ([filter.value].flat().some((v) => String(v).includes(","))) return undefined;
    params[key] = filter.op === "between" ? filter.value.join(RANGE_SEPARATOR) : [filter.value].flat().join(",");
  }
  if (days && report.period) {
    if (Object.keys(params).some((k) => parseFilterKey(k).field === report.period!.field)) return undefined;
    params[filterKey(columns.get(report.period.field)!.path, "between")] = `${days.from}${RANGE_SEPARATOR}${days.to}`;
  }
  return { entity: report.entity, params };
}

/**
 * The report's figures as `user` sees them.
 * → ReportResult | { denied: [entity] } | { issue }
 */
export async function reportResult(raw: unknown, user: string | null = loopar.auth.user()): Promise<ReportResult | { denied: string[] } | { issue: string }> {
  const plan = resolve(raw, user);
  const { report, problems, denied, columns } = plan;
  if (denied.length) return { denied };
  if (problems.length) return { issue: problems.slice(0, 5).join("\n") };

  const { now, before } = periodDays(report.period, localToday());
  const current = await read(plan, now, user);
  const past = before ? await read(plan, before, user) : null;

  // Along time, a day of now goes with the one in its place in the period before.
  const timeAt = report.period ? report.groups.findIndex((g) => g.grain && g.field === report.period!.field) : -1;
  const grain = timeAt >= 0 ? report.groups[timeAt].grain! : null;
  const buckets = grain && now ? bucketsOf(now, grain) : null;
  const pastBuckets = grain && before ? bucketsOf(before, grain) : null;
  const moved = new Map<string, Group>();
  for (const group of past?.groups.values() ?? []) {
    let keys = group.keys;
    if (grain) {
      const place = pastBuckets?.indexOf(group.keys[timeAt]) ?? -1;
      const bucket = place >= 0 ? buckets?.[place] : undefined;
      if (!bucket) continue;
      keys = keys.with(timeAt, bucket);
    }
    moved.set(JSON.stringify(keys), { ...group, keys });
  }

  const keys = new Map<string, string[]>();
  for (const g of [...current.groups.values(), ...moved.values()]) keys.set(JSON.stringify(g.keys), g.keys);
  // A day without sales is a 0, not a gap.
  if (buckets && report.groups.length === 1) for (const b of buckets) keys.set(JSON.stringify([b]), [b]);

  const totalNow = plainValues(report, current.totals);
  const totalBefore = past ? plainValues(report, past.totals) : null;
  const withFormulas = (values: Record<string, number | null>, was: Record<string, number | null> | null, whole: Record<string, number | null>) => {
    const scope: Record<string, number | null> = { ...values };
    for (const [k, v] of Object.entries(whole)) scope[`${k}_total`] = v;
    for (const [k, v] of Object.entries(was || {})) scope[`${k}_before`] = v;
    const out = { ...values };
    // What compares with the period before has nothing to say of that period itself.
    for (const v of report.values) if (v.formula && !was && compileFormula(v.formula).fields.some((f) => f.endsWith("_before"))) out[v.key] = null;
    else if (v.formula) { const n = Number(evaluateFormula(v.formula, scope)); out[v.key] = Number.isFinite(n) ? n : null; }
    return out;
  };
  const line = (k: string[], a: Group | null, b: Group | null): ReportRow => {
    const values = plainValues(report, a);
    const was = past ? plainValues(report, b) : null;
    return { keys: k, labels: [], values: withFormulas(values, was, totalNow), ...(was ? { before: withFormulas(was, null, totalBefore!) } : {}) };
  };

  let rows = [...keys].map(([id, k]) => line(k, current.groups.get(id) ?? null, moved.get(id) ?? null));
  const byKey = (a: string, b: string) => (a === b ? 0 : a === "" ? 1 : b === "" ? -1 : a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));
  const sort = report.sort ?? (report.groups[0]?.grain ? { by: report.groups[0].field, dir: "asc" as const } : { by: report.values[0].key, dir: "desc" as const });
  const place = report.groups.findIndex((g) => g.field === sort.by);
  const labels = await Promise.all(report.groups.map((g, i) => labelsOf(columns.get(g.field)!, [...new Set(rows.map((r) => r.keys[i]).filter(Boolean))].slice(0, 5000))));
  for (const r of rows) r.labels = r.keys.map((k, i) => labels[i][k] ?? null);
  const shown = (r: ReportRow, i: number) => (report.groups[i].grain ? r.keys[i] : r.labels[i] ?? r.keys[i]);
  rows.sort((a, b) => {
    let by = 0;
    if (place >= 0) by = byKey(shown(a, place), shown(b, place));
    else {
      const x = a.values[sort.by], y = b.values[sort.by];
      if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
      by = x - y;
    }
    if (by) return sort.dir === "desc" ? -by : by;
    for (let i = 0; i < report.groups.length; i++) { const r = byKey(shown(a, i), shown(b, i)); if (r) return r; }
    return 0;
  });

  const groupCount = rows.length;
  const limit = report.limit || MAX_DATA_ROWS;
  let rest: ReportResult["rest"];
  if (rows.length > limit && !current.incomplete) {
    const add = (from: Map<string, Group>, left: ReportRow[]) => {
      const sum: Group = { keys: [], sums: emptyGroup(), distinct: {} };
      for (const v of report.values) if (v.fn === "count_distinct") sum.distinct[v.field!] ??= new Set();
      for (const r of left) {
        const g = from.get(JSON.stringify(r.keys));
        if (!g) continue;
        mergeGroup(sum.sums, { count: g.sums.count, fields: g.sums.fields });
        for (const [f, set] of Object.entries(g.distinct)) for (const v of set) sum.distinct[f].add(v);
      }
      return sum;
    };
    const left = rows.slice(limit);
    rest = { ...line([], add(current.groups, left), past ? add(moved, left) : null), count: left.length };
  }
  if (rows.length > limit) rows = rows.slice(0, limit);

  const own = [...new Set([...plan.sources.values()].filter((s) => !Number(s.ref.is_child) && readScope(s.entity, user) === SCOPE.OWN).map((s) => s.entity))];
  const label = (path: string) => __(columns.get(path)?.field.data.label || path);
  return {
    entity: report.of || report.entity,
    groups: report.groups.map((g) => ({ field: g.field, label: label(g.field), grain: g.grain || null, kind: columns.get(g.field)!.kind })),
    values: report.values.map((v) => ({ key: v.key, label: v.label ? __(v.label) : v.formula ? v.key : FN_LABEL[v.fn!](v.field ? label(v.field) : ""), format: formatOf(v, columns) })),
    rows,
    ...(rest ? { rest } : {}),
    totals: { ...line([], current.totals, past?.totals ?? null), labels: [] },
    period: report.period ? { field: label(report.period.field), range: report.period.range, now, before, compare: report.period.compare || null } : null,
    chart: report.chart,
    groupCount,
    incomplete: current.incomplete || !!past?.incomplete,
    ...(own.length ? { own } : {}),
    list: listOf(plan, now),
  };
}
