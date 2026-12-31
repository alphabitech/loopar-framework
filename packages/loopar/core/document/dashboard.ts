'use strict';

/**
 * Dashboards: desk pages made of blocks that show the system's data
 * (shortcuts, number cards, quick lists, charts, module cards…), designed by
 * dragging them. They come from two places and render the same way:
 *
 *   - an app's own (Dashboard Builder): files of the app
 *     (apps/<app>/modules/<module>/dashboards/<name>/), the same on every
 *     tenant. One per app can be its home: what the app opens with.
 *   - a site's own (the Dashboard entity): records people create in the desk.
 *
 * This file serves the data of their elements, whichever they belong to.
 */
import { loopar } from '../loopar.ts';
import { businessClock } from '../global/date-utils.ts';
import { fileManage } from '../file-manage.ts';
import { PermissionManager, SCOPE } from '../auth/PermissionManager.ts';
import { isAuditableEntity, CREATED_BY_COLUMN } from '../global/audit.ts';
import { matchRecords, operatorCondition } from './base-document.ts';
import { Op } from 'db-env';
import { parseFilterKey, normalizeFilter, matchFilter, filterKind, SYSTEM_DATE_FIELDS } from '../global/list-filters.ts';
import { setupChecklist, recentDocuments, deskGreeting, systemStats, activityFeed } from './desk-home.ts';

export const DASHBOARD_TYPE = "Dashboard";

/** Elements that read data through DashboardController (see deskElementData). */
export const DESK_DATA_ELEMENTS = new Set(["shortcut", "number_card", "quick_list", "setup_checklist", "recent_documents",
  "desk_greeting", "system_stats", "activity_feed"]);

const truthy = (v) => loopar.utils.trueValue(v);

function readPage(ref): Record<string, any> | null {
  const cfg = fileManage.getConfigFile(ref.__NAME__, ref.__ROOT__);
  if (!cfg) return null;
  return { ...cfg, name: cfg.name || ref.__NAME__, __APP__: ref.__APP__ };
}

export function listAppDashboards(app = null) {
  return Object.values(loopar.getRefs() || {})
    .filter(ref => ref.__TYPE__ === DASHBOARD_TYPE && (!app || loopar.utils.compare(ref.__APP__, app)))
    .map(readPage)
    .filter(Boolean);
}

/** { [app]: pageName } — the page each app opens as its home. */
export function deskHomes() {
  const homes = {};
  for (const page of listAppDashboards()) {
    if (truthy(page.is_home) && !homes[page.__APP__]) homes[page.__APP__] = page.name;
  }
  return homes;
}

function findNode(nodes, key) {
  for (const node of nodes || []) {
    if (node?.node === key) return node;
    const found = findNode(node?.elements, key);
    if (found) return found;
  }
  return null;
}

/** The structure of an app's dashboard, as its file has it (never what the client sends). */
export function appDashboardStructure(name) {
  const ref = loopar.getRef(name);
  if (!ref || ref.__TYPE__ !== DASHBOARD_TYPE) return null;
  return (fileManage.getConfigFile(ref.__NAME__, ref.__ROOT__) || {}).doc_structure;
}

const pad = (n) => String(n).padStart(2, "0");
const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** "@today", "@month_start", "@year_start" (the business's dates), each with an optional "+N" / "-N" days. */
const DATE_TOKEN = /@(today|month_start|year_start)([+-]\d+)?/g;

function dateToken(_, base, shift) {
  const now = businessClock();
  const d = base === "today" ? now : new Date(now.getFullYear(), base === "month_start" ? now.getMonth() : 0, 1);
  if (shift) d.setDate(d.getDate() + parseInt(shift, 10));
  return isoDay(d);
}

/** A filter's value with its tokens (@me, @today…) resolved. */
export const resolveTokens = (value, user = loopar.auth.user()) =>
  value === "@me" ? user : typeof value === "string" ? value.replace(DATE_TOKEN, dateToken) : value;

/** How a field of `ref` compares (global/list-filters.ts), or null when it can't be filtered. */
function deskFieldKind(ref, field) {
  if (["id", "name", CREATED_BY_COLUMN, "__document_status__"].includes(field)) return "text";
  if (SYSTEM_DATE_FIELDS[field]) return "datetime";
  if (!(ref.__FIELDS__ || []).includes(field)) return null;
  const meta = ref.__FIELD_META__?.[field];
  return meta ? filterKind({ element: meta.element, data: { format: meta.format } }) : "text";
}

/**
 * Filter written in the element editor: a JSON object of `field: value`
 * (equal) and `"field.op": value` with the operators of the list filters
 * (global/list-filters.ts: `"status.in": "Sent,Overdue"`,
 * `"invoice_date.gte": "@month_start"`, `"due_date.between": "@today..@today+7"`).
 * Values may use tokens: "@me" (current user), "@today", "@month_start",
 * "@year_start", the dates with "+N" / "-N" days. Unknown fields and
 * operators that don't fit the field are dropped.
 *
 * → { equal: { field: value }, ops: [{ filter, kind }] }
 */
export function parseDeskFilter(raw, ref) {
  const parsed = typeof raw === "object" && raw ? raw : loopar.utils.JSONparse(raw, {});
  const out = { equal: {}, ops: [] };
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return out;

  for (const [key, value] of Object.entries(parsed)) {
    if (value !== null && typeof value === "object") continue;
    const { field, op } = parseFilterKey(key);
    const kind = deskFieldKind(ref, field);
    if (!kind) continue;
    const typed = resolveTokens(value);
    if (!op) {
      out.equal[field] = typed;
      continue;
    }
    const filter = normalizeFilter({ field, op, value: typed, kind });
    if (filter) out.ops.push({ filter, kind });
  }
  return out;
}

/** The desk filter as a condition of the query builder. */
export function deskCondition(raw, ref) {
  const { equal, ops } = parseDeskFilter(raw, ref);
  return ops.length ? { ...equal, [Op.and]: ops.map(({ filter, kind }) => operatorCondition(filter, kind)) } : equal;
}

/** Records (of a virtual entity) that pass the desk filter. */
function matchDeskFilter(rows, raw, ref) {
  const { equal, ops } = parseDeskFilter(raw, ref);
  return matchRecords(rows, equal).filter((row) => ops.every(({ filter, kind }) => matchFilter(row[filter.field], filter, kind)));
}

/**
 * Query of `entity` as `user` sees it: null when the user can't list it;
 * narrowed to the user's records when their list scope is "own".
 */
export function scopedQuery(entity, filter, user) {
  const ref = loopar.getRef(entity);
  // Records with a table of their own: entities and contact forms.
  if (!ref || ref.is_single || ref.is_child || !["Entity", "Contact Form"].includes(ref.__TYPE__)) return null;

  const scope = PermissionManager.scope(ref.__NAME__, "list", user);
  if (!scope) return null;

  const where = deskCondition(filter, ref);
  // Desk figures are for staff: a 'portal' grant doesn't count here.
  if (scope === SCOPE.PORTAL) return null;
  if (scope === SCOPE.OWN) where[CREATED_BY_COLUMN] = user ?? "__nobody__";

  let qb = loopar.db.qx()(ref.__NAME__);
  const cb = loopar.db.buildWhereCb(where);
  if (cb) qb = qb.where(cb);
  if (isAuditableEntity(ref)) qb = qb.whereNull("__deleted_at__");
  return { qb, ref };
}

/**
 * Rows of a virtual entity (no table) as `user` sees them: asked to its
 * document, which reads its source. null when `entity` isn't virtual;
 * { denied } without the list grant.
 */
async function virtualRows(entity, filter, user) {
  const ref = loopar.getRef(entity);
  if (!ref?.is_virtual) return null;
  const scope = PermissionManager.scope(ref.__NAME__, "list", user);
  if (!scope || scope === SCOPE.PORTAL) return { denied: true };
  try {
    const doc = await loopar.newDocument(ref.__NAME__);
    return { ref, doc, rows: matchDeskFilter(await doc.virtualRecords(), filter, ref) };
  } catch (e) {
    // Its source didn't answer: say so instead of showing a made-up figure.
    return { issue: e?.message || `${ref.__NAME__} is not available` };
  }
}

/** One figure of an entity (count / sum / avg / min / max) as `user` sees it. */
export async function aggregate(data, user) {
  // Just dropped in the designer: it says what it needs instead of showing nothing.
  if (!data.entity) return { issue: "Choose an entity" };
  const virtual = await virtualRows(data.entity, data.filter, user);
  if (virtual) {
    if (virtual.denied || virtual.issue) return virtual;
    if (data.aggregate && data.aggregate !== "count") return { issue: `${virtual.ref.__NAME__} is virtual: only count is available` };
    return { value: virtual.rows.length };
  }

  const q = scopedQuery(data.entity, data.filter, user);
  if (!q) return { denied: true };

  const fn = ["sum", "avg", "min", "max"].includes(data.aggregate) ? data.aggregate : "count";
  if (fn !== "count" && !(q.ref.__FIELDS__ || []).includes(data.field)) {
    return { issue: `Field "${data.field || ""}" is not in ${q.ref.__NAME__}` };
  }

  const row = await q.qb[fn]({ value: fn === "count" ? "id" : data.field }).first();
  return { value: Number(row?.value || 0) };
}

async function quickList(data, user) {
  if (!data.entity) return { issue: "Choose an entity" };
  const virtual = await virtualRows(data.entity, data.filter, user);
  if (virtual) {
    if (virtual.denied || virtual.issue) return virtual;
    const known = new Set(virtual.ref.__FIELDS__ || []);
    const fields = String(data.fields || "").split(",").map(f => f.trim()).filter(f => f && known.has(f));
    const limit = Math.min(Math.max(parseInt(data.limit, 10) || 5, 1), 50);
    const titleFields = String(virtual.doc.__ENTITY__?.title_fields || "").split(",").map(f => f.trim()).filter(Boolean);
    const rows = virtual.rows.slice(0, limit);
    const titles = Object.fromEntries(rows.map(row => [row.name, titleFields.map(f => row[f]).filter(Boolean).join(" ") || row.name]));
    return { entity: virtual.ref.__NAME__, fields, rows, titles, labels: {} };
  }

  const q = scopedQuery(data.entity, data.filter, user);
  if (!q) return { denied: true };

  const known = new Set(q.ref.__FIELDS__ || []);
  const fields = String(data.fields || "")
    .split(",").map(f => f.trim()).filter(f => f && known.has(f));
  const limit = Math.min(Math.max(parseInt(data.limit, 10) || 5, 1), 50);

  // "due_date" or "due_date desc": a field of the entity; else the newest first.
  const [sortField, sortDir] = String(data.sort || "").trim().split(/\s+/);
  const sorted = sortField && deskFieldKind(q.ref, sortField)
    ? q.qb.orderBy(sortField, String(sortDir).toLowerCase() === "desc" ? "desc" : "asc").orderBy("id", "desc")
    : q.qb.orderBy("id", "desc");
  const rows = await sorted
    .select(["name", ...fields.filter(f => f !== "name")])
    .limit(limit);

  // Titles instead of codes: each row's own title and the title of the
  // record a link field points to. Links keep using `name`.
  const doc = await loopar.newDocument(q.ref.__NAME__);
  const titles = await doc.titlesFor(rows.map(row => row.name)) || {};
  const linked = await doc.linkTitles(rows);
  const links = doc.linkedFields();
  const labels = {};
  for (const field of fields) {
    if (links[field] && linked[links[field]]) labels[field] = linked[links[field]];
  }

  return { entity: q.ref.__NAME__, fields, rows, titles, labels };
}

/**
 * Data of one element of a dashboard, found by node key in its stored
 * `structure` (the client only says which element) and filtered by the user's
 * permissions on the entity it reads.
 */
export async function deskElementData(structure, nodeKey, user = loopar.auth.user()) {
  const node = findNode(loopar.utils.JSONparse(structure, []), nodeKey);
  if (!node || !DESK_DATA_ELEMENTS.has(node.element)) return { issue: "Element not found" };

  const data = node.data || {};

  if (node.element === "shortcut") {
    if (!truthy(data.show_count) || !data.target) return {};
    return await aggregate({ entity: data.target, filter: data.filter }, user);
  }
  if (node.element === "number_card") return await aggregate(data, user);
  if (node.element === "quick_list") return await quickList(data, user);
  if (node.element === "setup_checklist") return await setupChecklist(user);
  if (node.element === "recent_documents") return await recentDocuments(data, user);
  if (node.element === "desk_greeting") return await deskGreeting(user);
  if (node.element === "system_stats") return await systemStats(user);
  if (node.element === "activity_feed") return await activityFeed(data, user);
  return {};
}
