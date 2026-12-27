'use strict';

import { BaseDocument, checkReport, loopar, __ } from 'loopar';
import type definition from './data-report.def.ts';

/**
 * A report of the site's records (global/report-spec.ts): only its question is
 * kept. The figures are read each time, as whoever looks at them may see them.
 */
export default interface DataReport extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], DataReport> {} }

export default class DataReport extends BaseDocument {
  constructor(props) {
    super(props);
  }

  async validate(options?) {
    await super.validate(options);
    if (loopar.installing) return;

    const raw = loopar.utils.JSONparse(this.definition, null);
    if (!raw) loopar.throw({ code: 400, message: __("The definition isn't valid JSON.") });
    const { report, problems } = checkReport(raw);
    if (problems.length) loopar.throw({ code: 400, message: problems.slice(0, 10).join("\n") });
    this.definition = JSON.stringify(report, null, 2);
    this.entity = report.of || report.entity;
  }
}
