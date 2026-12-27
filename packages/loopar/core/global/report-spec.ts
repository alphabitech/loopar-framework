'use strict';

/**
 * A data report: what the Data Report entity keeps and
 * core/document/report-data.ts answers. It is data, never code or SQL:
 *
 *   {
 *     entity: "Order Line", of: "Order",         each record is one row; a child entity says whose rows
 *     filters: { "parent.status.in": "Open,Paid" },   the operators of the lists (list-filters.ts)
 *     period: { field: "parent.order_date", range: "this_quarter", compare: "previous" },
 *     groups: [{ field: "item.category" }],       up to two; a date takes a grain
 *     values: [
 *       { key: "sales", label: "Sales", fn: "sum", field: "amount" },
 *       { key: "cost", label: "Cost", fn: "sum", field: "cost" },
 *       { key: "margin", label: "Margin", formula: "(sales - cost) / sales", format: "percent" },
 *     ],
 *     sort: { by: "sales", dir: "desc" }, limit: 20, chart: "bar",
 *   }
 *
 * A field is a path: links are followed to the record they point to
 * (`item.category`), and `parent` is the record a child row belongs to. Paths
 * only go from many to one, so no row is ever counted twice.
 */
import { isoDay, shiftDay, bucketOf, bucketDays, nextBucket, BUCKET_GRAINS } from './date-buckets.ts';

export const REPORT_FNS = Object.freeze(["count", "count_distinct", "sum", "avg", "min", "max"]);
export const DATA_REPORT_CHARTS = Object.freeze(["bar", "line", "area", "donut", "none"]);
export const REPORT_FORMATS = Object.freeze(["number", "currency", "percent"]);
export const REPORT_COMPARES = Object.freeze(["previous", "last_year"]);
export const REPORT_RANGES = Object.freeze([
  "today", "yesterday", "this_week", "last_week", "this_month", "last_month", "this_quarter", "last_quarter", "this_year", "last_year",
  "last_7_days", "last_30_days", "last_90_days", "last_12_months", "all", "custom",
]);
export const PARENT = "parent";
export const MAX_DATA_GROUPS = 2;
export const MAX_DATA_VALUES = 8;
export const MAX_DATA_ROWS = 1000;
const MAX_FILTERS = 20;
const MAX_LINKS = 3;

export interface ReportGroup { field: string; grain?: string | null }
export interface ReportValue { key: string; label?: string; fn?: string; field?: string; formula?: string; format?: string }
export interface ReportPeriod { field: string; range: string; from?: string; to?: string; compare?: string | null }
export interface DataReport {
  entity: string;
  of?: string;
  filters?: Record<string, string | number | boolean | (string | number)[]>;
  period?: ReportPeriod | null;
  groups: ReportGroup[];
  values: ReportValue[];
  sort?: { by: string; dir: "asc" | "desc" } | null;
  limit?: number | null;
  chart: string;
}

const PATH = /^[a-zA-Z_][a-zA-Z0-9_]*(\.[a-zA-Z_][a-zA-Z0-9_]*)*$/;
const KEY = /^[a-z][a-z0-9_]{0,40}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const list = (v: unknown): any[] => (Array.isArray(v) ? v : []);
const text = (v: unknown, max = 200) => String(v ?? "").trim().slice(0, max);
const isPath = (v: string) => PATH.test(v) && v.split(".").length <= MAX_LINKS + 1;
const realDay = (v: unknown) => DAY.test(String(v)) && !Number.isNaN(new Date(`${v}T00:00:00Z`).getTime()) && isoDay(new Date(`${v}T00:00:00Z`)) === v;

/**
 * The report in its own shape: unknown properties out, defaults in, and what
 * is wrong with it. Whether its fields exist is the server's to say.
 */
export function shapeReport(raw: any): { report: DataReport; problems: string[] } {
  const problems: string[] = [];
  const say = (m: string) => { problems.push(m); };
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};

  const report: DataReport = { entity: text(src.entity), groups: [], values: [], chart: "bar" };
  if (!report.entity) say("It has no `entity`.");
  if (text(src.of)) report.of = text(src.of);

  const filters: DataReport["filters"] = {};
  const entries = Object.entries(src.filters && typeof src.filters === "object" && !Array.isArray(src.filters) ? src.filters : {});
  if (entries.length > MAX_FILTERS) say(`At most ${MAX_FILTERS} filters.`);
  for (const [key, value] of entries.slice(0, MAX_FILTERS)) {
    if (!isPath(key)) { say(`Filter "${text(key)}": not a field.`); continue; }
    if (Array.isArray(value)) filters[key] = value.filter((v) => ["string", "number"].includes(typeof v)).slice(0, 100) as (string | number)[];
    else if (["string", "number", "boolean"].includes(typeof value)) filters[key] = value as string;
    else say(`Filter "${key}": its value is a text, a number or a list of them.`);
  }
  if (Object.keys(filters).length) report.filters = filters;

  if (src.period && typeof src.period === "object") {
    const p = src.period;
    const period: ReportPeriod = { field: text(p.field), range: text(p.range) || "this_month" };
    if (!isPath(period.field)) say("The period needs the date field it goes by.");
    if (!REPORT_RANGES.includes(period.range)) say(`There is no range "${period.range}": use one of ${REPORT_RANGES.join(", ")}.`);
    if (period.range === "custom") {
      if (!realDay(p.from) || !realDay(p.to) || p.from > p.to) say("A custom range needs `from` and `to`, as YYYY-MM-DD.");
      period.from = text(p.from, 10); period.to = text(p.to, 10);
    }
    if (p.compare) {
      period.compare = text(p.compare);
      if (!REPORT_COMPARES.includes(period.compare)) say(`compare is one of ${REPORT_COMPARES.join(", ")}.`);
      if (period.range === "all") say("All the time has nothing to compare with: choose a range.");
    }
    report.period = period;
  }

  const groups = list(src.groups);
  if (groups.length > MAX_DATA_GROUPS) say(`It groups by up to ${MAX_DATA_GROUPS} fields.`);
  for (const g of groups.slice(0, MAX_DATA_GROUPS)) {
    const field = text(typeof g === "string" ? g : g?.field);
    const grain = text(g?.grain) || null;
    if (!isPath(field)) { say(`Group "${field}": not a field.`); continue; }
    if (grain && !BUCKET_GRAINS.includes(grain)) say(`grain is one of ${BUCKET_GRAINS.join(", ")}.`);
    if (report.groups.some((x) => x.field === field)) { say(`It groups twice by ${field}.`); continue; }
    report.groups.push({ field, ...(grain ? { grain } : {}) });
  }

  const values = list(src.values);
  if (!values.length) values.push({ key: "records", fn: "count" });
  if (values.length > MAX_DATA_VALUES) say(`At most ${MAX_DATA_VALUES} values.`);
  let sortBy = src.sort;
  // A key only matters to the formulas: without them, one that can't be is written as it can.
  const free = !values.some((v) => text(v?.formula));
  const asKey = (v: string) => v.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, "_").replace(/^[^a-z]+|_+$/g, "").replace(/(_(before|total))+$/, "").slice(0, 40);
  for (const v of values.slice(0, MAX_DATA_VALUES)) {
    let key = text(v?.key);
    if (free && (!KEY.test(key) || /_(before|total)$/.test(key))) {
      const fixed = asKey(key) || "value";
      if (src.sort?.by === key) sortBy = { ...src.sort, by: fixed };
      key = fixed;
    }
    if (!KEY.test(key) || /_(before|total)$/.test(key)) { say(`Value "${key}": its key is snake_case, and doesn't end in _before or _total.`); continue; }
    if (report.values.some((x) => x.key === key)) { say(`Two values have the key ${key}.`); continue; }
    const value: ReportValue = { key, ...(text(v.label, 80) ? { label: text(v.label, 80) } : {}) };
    if (text(v.format)) {
      value.format = text(v.format);
      if (!REPORT_FORMATS.includes(value.format)) say(`Value ${key}: format is one of ${REPORT_FORMATS.join(", ")}.`);
    }
    if (text(v.formula, 500)) value.formula = text(v.formula, 500);
    else {
      value.fn = text(v.fn) || "count";
      if (!REPORT_FNS.includes(value.fn)) say(`Value ${key}: fn is one of ${REPORT_FNS.join(", ")}, or it has a formula.`);
      if (value.fn !== "count") {
        value.field = text(v.field);
        if (!isPath(value.field)) say(`Value ${key}: ${value.fn} needs a field.`);
      }
    }
    report.values.push(value);
  }
  if (report.values.length && report.values.every((v) => v.formula)) say("A formula works with other values: add the ones it uses.");

  if (sortBy?.by) {
    const by = text(sortBy.by);
    if (!report.values.some((v) => v.key === by) && !report.groups.some((g) => g.field === by)) say(`It sorts by "${by}", which is none of its values or groups.`);
    report.sort = { by, dir: sortBy.dir === "asc" ? "asc" : "desc" };
  }
  const limit = Math.floor(Number(src.limit));
  if (limit > 0) report.limit = Math.min(limit, MAX_DATA_ROWS);
  const chart = text(src.chart);
  if (chart && !DATA_REPORT_CHARTS.includes(chart)) say(`chart is one of ${DATA_REPORT_CHARTS.join(", ")}.`);
  report.chart = DATA_REPORT_CHARTS.includes(chart) ? chart : "bar";
  return { report, problems };
}

/* ------------------------------------------------------------------ periods */

export interface Days { from: string; to: string }

const daysBetween = ({ from, to }: Days) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
const before = (bucket: string, grain: string) => bucketOf(shiftDay(bucketDays(bucket, grain)![0], -1), grain);
/** The same day a year before; Feb 29 is Feb 28. */
const yearBefore = (day: string) => {
  const moved = `${Number(day.slice(0, 4)) - 1}${day.slice(4)}`;
  return realDay(moved) ? moved : `${moved.slice(0, 8)}28`;
};
const earlier = (a: string, b: string) => (a < b ? a : b);

/**
 * The days of a period, and those it is compared with. "This month" is the
 * whole of it, so what is due later counts; compared, both stop at the same
 * point (the 1st to today, and to the same day of the month before): a month
 * that has just started doesn't lose against a finished one.
 */
export function periodDays(period: ReportPeriod | null | undefined, today: string): { now: Days | null; before: Days | null } {
  if (!period || period.range === "all") return { now: null, before: null };
  const grain = /^(this|last)_(week|month|quarter|year)$/.exec(period.range);
  const compare = period.compare || null;
  let now: Days;
  let previous: Days | null = null;

  if (grain) {
    const current = bucketOf(today, grain[2]);
    const bucket = grain[1] === "this" ? current : before(current, grain[2]);
    const [from, to] = bucketDays(bucket, grain[2])!;
    now = { from, to: compare && grain[1] === "this" ? today : to };
    const [start, end] = bucketDays(before(bucket, grain[2]), grain[2])!;
    previous = { from: start, to: grain[1] === "this" ? earlier(shiftDay(start, daysBetween(now)), end) : end };
  } else if (period.range === "custom") now = { from: period.from!, to: period.to! };
  else if (period.range === "yesterday") now = { from: shiftDay(today, -1), to: shiftDay(today, -1) };
  else if (period.range === "last_12_months") now = { from: shiftDay(yearBefore(today), 1), to: today };
  else {
    const days = Number(/^last_(\d+)_days$/.exec(period.range)?.[1]) || 1;
    now = { from: shiftDay(today, 1 - days), to: today };
  }

  if (!compare) return { now, before: null };
  if (compare === "last_year") return { now, before: { from: yearBefore(now.from), to: yearBefore(now.to) } };
  return { now, before: previous ?? { from: shiftDay(now.from, -daysBetween(now) - 1), to: shiftDay(now.from, -1) } };
}

/** The buckets of some days, first to last; null when they are too many to draw. */
export function bucketsOf({ from, to }: Days, grain: string, max = 400): string[] | null {
  const out: string[] = [];
  const end = bucketOf(to, grain);
  for (let b = bucketOf(from, grain); b <= end; b = nextBucket(b, grain)) {
    if (out.length >= max) return null;
    out.push(b);
  }
  return out;
}

/** How much a value changed, as a ratio (0.12: 12% more). Null when there was nothing before. */
export const changeOf = (now: unknown, was: unknown): number | null => {
  if (now === null || now === undefined || was === null || was === undefined) return null;
  const a = Number(now), b = Number(was);
  return Number.isFinite(a) && Number.isFinite(b) && b !== 0 ? (a - b) / Math.abs(b) : null;
};
