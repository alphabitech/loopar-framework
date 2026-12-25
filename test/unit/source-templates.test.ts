/**
 * The source files Loopar writes for a document
 * (packages/loopar/core/source-templates.ts): one place, one style.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { classTemplate, formTemplate, pageTemplate } from "loopar/core/source-templates";
import { syntaxIssue } from "loopar/core/document/entity-code";

const MODEL = classTemplate({ name: "CashShift", imports: { BaseDocument: "loopar" }, extend: "BaseDocument", fieldsOf: "cash-shift" });

test("a model takes its fields from its definition and registers itself", () => {
  assert.equal(MODEL, `import { BaseDocument } from 'loopar';
import type definition from './cash-shift.def.ts';

export default interface CashShift extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], CashShift> {} }

export default class CashShift extends BaseDocument {
  constructor(props) {
    super(props);
  }
}
`);
});

test("a controller has no definition; a class of its own takes its props", () => {
  const controller = classTemplate({ name: "CashShiftController", imports: { BaseController: "loopar" }, extend: "BaseController" });
  assert.ok(!controller.includes("definition"));
  assert.match(classTemplate({ name: "Plain" }), /Object\.assign\(this, props\);/);
  assert.match(classTemplate({ name: "Installer", imports: { Base: "./base.ts" }, defaultImports: true, extend: "Base" }), /^import Base from '\.\/base\.ts';/);
});

test("every template parses, in the same style", () => {
  for (const [file, source] of [["m.ts", MODEL], ["f.tsx", formTemplate("cash-shift")], ["p.tsx", pageTemplate("role-permission-manager")]]) {
    assert.equal(syntaxIssue(file, source), null, file);
    assert.match(source, /^import /);
    assert.ok(source.endsWith("}\n") && !/\n\n\n| {4}constructor/.test(source), file);
  }
  assert.match(formTemplate("cash-shift"), /from '\.\.\/cash-shift\.def\.ts';[^]*function CashShiftForm\(/);
  assert.match(pageTemplate("role-permission-manager"), /function RolePermissionManagerPage\(/);
});
