/**
 * Test helpers shared by the framework's tests (test/ at the repo root) and
 * every app's own tests (apps/<app>/test/):
 *
 *   import { bootTestTenant } from "loopar/testing";
 *
 *   const t = await bootTestTenant({ apps: ["erp"] });   // fresh SQLite tenant
 *   await t.run(() => loopar.db.getAll("App"));         // inside its request context
 *   await t.teardown();                                 // closes the DB, removes sites/<name>
 *
 * Framework tests never install another app: the entities they need are
 * declared in the test (`entities`) and live in a throwaway app that exists
 * only for that run (apps/loopar-test-<pid>/, removed by teardown()).
 *
 * Must run from the repo root (the framework resolves apps/ and sites/ from cwd).
 */
import fs from "node:fs";
import path from "node:path";
import { findSource, stripSourceExtension } from "../source-files.ts";
import { writeDefinition } from "../global/definition-file.ts";
import {
  loopar,
  tenant,
  getOrCreateTenantInstance,
  evictTenantInstance,
  requestContext,
} from "loopar";

/**
 * A field of a test entity: a full element node ({ element, data, elements })
 * or the shorthand { name, element = "input", ...data }.
 */
export interface TestField {
  name?: string;
  element?: string;
  data?: Record<string, any>;
  elements?: TestField[];
  [prop: string]: any;
}

/** A test entity: its fields, extra files of its folder, and entity JSON props. */
export interface TestEntity {
  fields?: TestField[];
  doc_structure?: unknown;
  /** Extra files of the entity's folder: { "probe-item.api.ts": "export const …" }. */
  files?: Record<string, string>;
  data_kind?: string;
  is_child?: number | boolean;
  [prop: string]: any;
}

export interface BootOptions {
  name?: string;
  /** Apps to install after `loopar` (from apps/). */
  apps?: string[];
  /** Entities of a throwaway app for this run. */
  entities?: Record<string, TestEntity> | null;
  /** Files of the throwaway app's folder (hooks, its own installer). */
  appFiles?: Record<string, string> | null;
}

export interface TestTenant {
  name: string;
  /** Run `fn` inside the tenant (its request context); returns what `fn` returns. */
  run<T>(fn: () => T): T;
  /** Name of the throwaway app holding `entities` (null without them). */
  app: string | null;
  teardown(): Promise<void>;
}

export const ADMIN = Object.freeze({
  company: "Loopar Test",
  email: "admin@loopar.test",
  password: "Test-Password-123!",   // meets the installer's password policy
});

// Names of test artifacts and the sweep of the ones a run left (leftovers.ts).
export { TEST_APP_PATTERN, TEST_TENANT_PATTERN, sweepTestLeftovers } from "./leftovers.ts";

/** Name of the throwaway app of this test process (bootTestTenant({ entities })). */
export const testAppName = () => `loopar-test-${process.pid}`;

const toFolder = (name: string) => String(name).trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

/**
 * Turn a field list into an entity doc_structure. A field is either a full
 * element node ({ element, data, elements }) or a shorthand
 * { name, element = "input", ...data }. A `name` field is added first unless
 * the list declares one; a child entity (`isChild`) also gets the
 * parent_id / parent_document columns its rows are saved with.
 */
export function entityStructure(fields: TestField[] = [], { isChild = false } = {}) {
  let n = 0;
  const node = (f: TestField): TestField => {
    if (f && f.data) return { node: `t${++n}`, ...f, elements: (f.elements || []).map(node) };
    const { element = "input", elements, ...data } = f;
    return { node: `t${++n}`, element, data: { label: data.name, ...data }, ...(elements ? { elements: elements.map(node) } : {}) };
  };
  const has = (field: string, list: TestField[] = fields): boolean => list.some((f) => (f.data?.name ?? f.name) === field || has(field, f.elements || []));
  const list: TestField[] = [
    ...(isChild && !has("parent_id") ? [{ name: "parent_id", format: "int", hidden: 1 }] : []),
    ...(isChild && !has("parent_document") ? [{ name: "parent_document", hidden: 1 }] : []),
    ...(has("name") ? [] : [{ name: "name", label: "Name", required: 1, unique: 1, in_list_view: 1, searchable: 1, ...(isChild ? { hidden: 1 } : {}) }]),
    ...fields,
  ];
  return list.map(node);
}

/**
 * Write a throwaway app holding `entities` ({ "Probe Item": { fields, files, ...entityProps } })
 * under apps/<name>/. Entity props are the entity JSON's own (data_kind,
 * is_child, naming_series, …); `files` are extra files of the entity's folder
 * ({ "probe-item.api.js": "export const …" }, or .ts); `appFiles` go to the app's own
 * folder ({ "clear-data.js": "…" }, or an "installer.js"/"installer.ts" of its own). Returns the app name.
 */
export function writeTestApp(root: string, name: string, entities: Record<string, TestEntity> | null, appFiles: Record<string, string> = {}): string {
  const appDir = path.join(root, "apps", name);
  fs.rmSync(appDir, { recursive: true, force: true });
  const documents: Record<string, Record<string, unknown>> = {
    "Entity:Module": { __app__: "loopar" },
    "Entity:App": { __app__: "loopar" },
    [`App:${name}`]: { name, description: "Throwaway app of a test run", version: "0.0.1", autor: ADMIN.email, has_website: 0 },
    [`Module:${name}`]: { name, description: "Test entities", app_name: name, icon: "FlaskConical", in_sidebar: 0 },
  };

  for (const [entityName, def] of Object.entries(entities || {})) {
    const { fields = [], doc_structure, files = {}, ...props } = def || {};
    const folder = toFolder(entityName);
    const dir = path.join(appDir, "modules", name, "entities", folder);
    fs.mkdirSync(dir, { recursive: true });
    writeDefinition(path.join(dir, folder), {
      name: entityName,
      module: name,
      is_single: 0, is_static: 0, is_virtual: 0, is_child: 0, is_builder: 0,
      include_in_installer: 0,
      ...props,
      doc_structure: doc_structure || entityStructure(fields, { isChild: !!Number(props.is_child) }),
      __ENTITY__: "Entity",
    });
    for (const [file, content] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
      fs.writeFileSync(path.join(dir, file), content);
    }
    documents[`Entity:${entityName}`] = { __root__: `/apps/${name}/modules/${name}/entities/${folder}` };
  }

  fs.writeFileSync(path.join(appDir, "installer.json"), JSON.stringify({
    App: { name, version: "0.0.1", requires: [] },
    documents,
    postInstaller: {},
  }, null, 2));
  // A plain installer unless the test brings its own (e.g. with `static roles`).
  const ownInstaller = Object.keys(appFiles || {}).some((f) => stripSourceExtension(f) === "installer");
  if (!ownInstaller) {
    fs.writeFileSync(path.join(appDir, "installer.js"),
      "import { CoreInstaller } from 'loopar';\n\nexport default class installer extends CoreInstaller {}\n");
  }
  for (const [file, content] of Object.entries(appFiles || {})) {
    fs.mkdirSync(path.dirname(path.join(appDir, file)), { recursive: true });
    fs.writeFileSync(path.join(appDir, file), content);
  }
  return name;
}

/**
 * The test tenant's database: SQLite, or PostgreSQL / MySQL to run a suite against it —
 *   LOOPAR_TEST_DIALECT=postgres LOOPAR_TEST_PG='{"host":…,"port":…,"user":…,"password":…}'
 *   LOOPAR_TEST_DIALECT=mysql LOOPAR_TEST_MYSQL='{…}'
 * (one database per test file, `db_<tenant>`, created by the installer).
 */
function testDbConfig(name: string) {
  if (process.env.LOOPAR_TEST_DIALECT === "postgres") {
    if (!process.env.LOOPAR_TEST_PG) throw new Error("[test] LOOPAR_TEST_DIALECT=postgres needs LOOPAR_TEST_PG (connection JSON)");
    return { dialect: "postgres", connection: JSON.parse(process.env.LOOPAR_TEST_PG), database: `db_${name}`.toLowerCase() };
  }
  if (process.env.LOOPAR_TEST_DIALECT === "mysql") {
    if (!process.env.LOOPAR_TEST_MYSQL) throw new Error("[test] LOOPAR_TEST_DIALECT=mysql needs LOOPAR_TEST_MYSQL (connection JSON)");
    return { dialect: "mysql", connection: JSON.parse(process.env.LOOPAR_TEST_MYSQL), database: `db_${name}`.toLowerCase() };
  }
  return { dialect: "sqlite", connection: {}, database: `db_${name}` };
}

/**
 * A Postgres test tenant's database goes with it (SQLite's file goes with
 * sites/<name>). Its name is the one the install wrote in db.config.json (it
 * generates one): read before sites/<name> is removed.
 */
function testDatabaseOf(site: string): string | null {
  try {
    const config = JSON.parse(fs.readFileSync(path.join(site, "config", "db.config.json"), "utf8"));
    return /postgres/i.test(config.dialect || "") && /^[A-Za-z_][A-Za-z0-9_]{0,62}$/.test(config.database || "") ? config.database : null;
  } catch {
    return null;
  }
}

async function dropTestDatabase(database: string | null) {
  if (!database || !process.env.LOOPAR_TEST_PG) return;
  const { SQL } = await import("bun");
  const sql = new SQL({ ...JSON.parse(process.env.LOOPAR_TEST_PG), database: "postgres", max: 1 });
  try {
    await sql.unsafe(`drop database if exists "${database}" with (force)`);
  } catch (e) {
    console.warn(`[test] database ${database} not dropped: ${(e as Error).message}`);
  } finally {
    await sql.close();
  }
}

/**
 * Boot a fresh tenant (SQLite unless LOOPAR_TEST_DIALECT says otherwise) with the `loopar` app installed through its
 * Installer (the same path a new site takes), then the extra `apps` the test
 * needs, then — when given — a throwaway app with the test's own `entities`
 * (and `appFiles` in its folder, e.g. an app hook such as clear-data.js).
 *
 * One tenant per test file (node:test runs files in separate processes, so
 * the names carry the pid).
 */
export async function bootTestTenant({ name = `__loopar_test_${process.pid}__`, apps = [], entities = null, appFiles = null }: BootOptions = {}): Promise<TestTenant> {
  const root = process.cwd();
  const site = path.join(root, "sites", name);
  if (!findSource(path.join(root, "apps", "loopar", "installer"))) {
    throw new Error(`[test] run tests from the repo root (cwd is ${root})`);
  }

  const testApp = entities ? writeTestApp(root, testAppName(), entities, appFiles || {}) : null;

  fs.rmSync(site, { recursive: true, force: true });
  await tenant.saveTenant({ NAME: name, status: "active" });
  fs.mkdirSync(path.join(site, "config"), { recursive: true });
  fs.writeFileSync(
    path.join(site, "config", "db.config.json"),
    JSON.stringify(testDbConfig(name)),
  );

  const run = <T,>(fn: () => T): T => requestContext.run({ tenant: { name } }, fn);

  const cleanup = () => {
    // Retries: SQLite may still be releasing its journal right after destroy().
    // Backups the tests made (pre-update snapshots of reinstalls, restores).
    const dirs = [path.join(root, "backups", name), site];
    if (testApp) dirs.push(path.join(root, "apps", testApp));
    for (const dir of dirs) {
      try {
        fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
      } catch (e) {
        console.warn(`[test] could not remove ${dir}: ${e.message}`);
      }
    }
  };
  const close = async () => {
    try { await run(async () => loopar.db?.knex?.destroy?.()); } catch { /* not loaded */ }
    evictTenantInstance(name);
  };

  try {
    await getOrCreateTenantInstance(name);
    await run(async () => {
      const { default: Installer } = await import(findSource(path.join(root, "apps", "loopar", "installer")));
      await new Installer({
        app_name: "loopar",
        company: ADMIN.company,
        email: ADMIN.email,
        admin_password: ADMIN.password,
        confirm_password: ADMIN.password,
      }).install();
      for (const app of [...apps, ...(testApp ? [testApp] : [])]) {
        const { default: AppInstaller } = await import(findSource(path.join(root, "apps", app, "installer")));
        await new AppInstaller({ app_name: app }).install();
      }
      await keepRepoInstallers(testApp);
    });
  } catch (e) {
    // A failed boot leaves nothing behind (the test's after() has no tenant to tear down).
    const database = testDatabaseOf(site);
    await close();
    cleanup();
    await dropTestDatabase(database);
    throw e;
  }

  return {
    name,
    run,
    /** Name of the throwaway app holding `entities` (null without them). */
    app: testApp,
    async teardown() {
      const database = testDatabaseOf(site);
      await close();
      cleanup();
      await dropTestDatabase(database);
    },
  };
}

/**
 * Saving a record an app ships (include_in_installer + app: a Role, a
 * Letterhead…) bumps that app and rewrites apps/<app>/installer.json from the
 * tenant's database. A test tenant must never do that to the repo's apps: the
 * test's records would ship to every site. Only the throwaway test app, which
 * lives and dies with the run, keeps bumping.
 */
async function keepRepoInstallers(testApp: string | null) {
  const App = (await loopar.newDocument("App")).constructor;
  const bump = App.prototype.bump;
  App.prototype.bump = async function (this: { name: string }, type: string) {
    return this.name === testApp ? bump.call(this, type) : true;
  };
}
