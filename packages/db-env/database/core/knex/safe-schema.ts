/**
 * Known Knex holes, closed for every connection of the process.
 *
 * Knex 3.3.0 writes some schema values into the SQL without escaping them, and
 * no release fixes it yet. Loopar doesn't use most of these calls, but nothing
 * stopped a model, a migration or an app from starting to: here an unsafe call
 * fails with a clear error instead of running (or is made safe, when it can be).
 *
 *   enu / enum values         CVE-2026-142190  refused when a value has ' or \
 *   …IfExists / …IfNotExists  CVE-2026-142191  names with a quote refused
 *   refreshMaterializedView   CVE-2026-142192  names with a quote refused
 *   createView & co.          knex #6562       refused: write the view with raw()
 *   json default as object    knex #6509       sent as text, which Knex escapes
 *
 * On a Knex upgrade: test/unit/safe-schema.test.ts has a test per hole that
 * runs plain Knex; one that fails there means Knex fixed it, so its entry here
 * can go. A method Knex renames or drops makes this module throw at import.
 *
 * Imported for its effect by whatever opens a connection (connector, the Bun
 * clients, server-connection).
 */
import SchemaBuilder from 'knex/lib/schema/builder.js';
import TableBuilder from 'knex/lib/schema/tablebuilder.js';
import ColumnBuilder from 'knex/lib/schema/columnbuilder.js';

const PATCHED = Symbol.for('loopar.safeSchema');

/** Replaces `proto[method]`, giving `make` the original. */
function patch(proto: any, method: string, make: (original: (...args: any[]) => any) => (...args: any[]) => any) {
  const original = proto[method];
  if (typeof original !== 'function') {
    throw new Error(`[safe-schema] Knex has no "${method}" any more: review packages/db-env/database/core/knex/safe-schema.ts`);
  }
  proto[method] = make(original);
}

const refuse = (what: string, why: string) => { throw new Error(`[safe-schema] ${what} refused: ${why}`); };

function patchKnex() {
  for (const method of ['enu', 'enum']) {
    patch(TableBuilder.prototype, method, (original) => function (this: any, name: string, values: unknown, ...rest: unknown[]) {
      const bad = (Array.isArray(values) ? values : []).find((v) => /['\\]/.test(String(v)));
      if (bad !== undefined) {
        refuse(`${method}("${name}")`, `Knex doesn't escape its values and ${JSON.stringify(bad)} has a quote or a backslash (CVE-2026-142190). Use a string column.`);
      }
      return original.call(this, name, values, ...rest);
    });
  }

  for (const method of ['createTableIfNotExists', 'dropTableIfExists', 'dropViewIfExists', 'dropMaterializedViewIfExists', 'refreshMaterializedView']) {
    patch(SchemaBuilder.prototype, method, (original) => function (this: any, name: unknown, ...rest: unknown[]) {
      if (/'/.test(`${this._schema ?? ''}${name}`)) {
        refuse(`${method}(${JSON.stringify(name)})`, `Knex doesn't escape a quote in the name on some engines (CVE-2026-142191, CVE-2026-142192).`);
      }
      return original.call(this, name, ...rest);
    });
  }

  for (const method of ['createView', 'createViewOrReplace', 'createMaterializedView']) {
    patch(SchemaBuilder.prototype, method, () => () =>
      refuse(`${method}()`, 'Knex writes the values of its query into the SQL (knex #6562). Write the view with raw().'));
  }

  for (const method of ['defaultTo', 'defaultsTo', 'default']) {
    patch(ColumnBuilder.prototype, method, (original) => function (this: any, value: any, ...rest: unknown[]) {
      const isJson = this._type === 'json' || this._type === 'jsonb';
      const plain = value !== null && typeof value === 'object' && !value.isRawInstance;
      return original.call(this, isJson && plain ? JSON.stringify(value) : value, ...rest);
    });
  }
}

// Once per process, however many copies of this module are loaded.
if (!(SchemaBuilder as any)[PATCHED]) {
  patchKnex();
  (SchemaBuilder as any)[PATCHED] = true;
}
