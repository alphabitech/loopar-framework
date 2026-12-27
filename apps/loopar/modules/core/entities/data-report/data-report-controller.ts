'use strict';

import { BaseController, loopar, PermissionManager, reportResult, SCOPE } from 'loopar';

export default class DataReportController extends BaseController {
  // Each entity a report reads authorizes its figures, not the report: a
  // dashboard shows it to people who never open Data Report.
  // `keep` asks for the permission to change the report.
  freeActions = ['data', 'keep'];
  static postOnlyActions = ['keep'];

  constructor(props) {
    super(props);
  }

  /** `keep { name, chart, range, from, to, compare }`: what is being looked at becomes the report's. */
  async actionKeep() {
    const { name, chart, range, from, to, compare } = this.body || {};
    const doc = name && (await loopar.db.getAll("Data Report", ["name"], { name })).length ? await loopar.getDocument("Data Report", name) : null;
    const scope = PermissionManager.scope("Data Report", "update");
    if (!doc || !scope || (scope !== SCOPE.ALL && doc.__created_by__ !== loopar.auth.user())) return loopar.throw({ code: 403, message: "You can't change this report." });
    const report = loopar.utils.JSONparse(doc.definition, {});
    if (chart) report.chart = chart;
    if (report.period && range) report.period = { field: report.period.field, range, ...(range === "custom" ? { from, to } : {}), ...(compare && range !== "all" ? { compare } : {}) };
    doc.definition = JSON.stringify(report);
    await doc.save();
    return this.success("Report saved.");
  }

  /**
   * `Data Report/data?name=<report>` → its figures (core/document/report-data.ts).
   * `range` (with `from`, `to`) and `compare` look at another period without
   * changing the report.
   */
  async actionData() {
    const { name, range, from, to, compare } = { ...this.query, ...this.body } as Record<string, string>;
    const [row] = name ? await loopar.db.getAll("Data Report", ["title", "definition"], { name }) : [];
    if (!row) return loopar.throw({ code: 404, message: "That report doesn't exist." });
    const report = loopar.utils.JSONparse(row.definition, {});
    if (report.period && range) report.period = { ...report.period, range, from, to };
    if (report.period && compare !== undefined) report.period.compare = compare;
    if (report.period?.range === "all") report.period.compare = null;
    return { title: row.title, ...await reportResult(report, loopar.auth.user()) };
  }
}
