# Loopar monorepo — rules for agents

## Where tests live

Every app under `apps/` (except `apps/loopar`) has its own git repository and is
ignored by this monorepo. Its tests must travel with it:

- **An app's tests go in `apps/<app>/test/`** (integration tests at its root,
  pure-module tests in `apps/<app>/test/unit/`). Never put a test of `erp`,
  `staffing`, `gym`, `flooring`, `control`, `fiscal`, `pwl`… under the root `test/`.
- **The root `test/` is only for the framework** (`packages/*`, `apps/loopar`,
  `bin/`, the installer). A framework test never installs another app: when it
  needs entities, it declares them in the test and they live in a throwaway app
  for that run:

  ```js
  const t = await bootTestTenant({
    entities: { "Probe Item": { data_kind: "transaction", fields: [
      { name: "price", format: "decimal" },
      { name: "kind", element: "select", options: "A\nB" },
    ] } },
  });
  ```

  Entities can carry `files` (model, `.api.js`) and the app `appFiles` (hooks, its own
  `installer.js`) — see `test/README.md`.
- A test that checks a framework mechanism *and* an app's use of it is split:
  the mechanism in `test/` (with test entities), the app's behavior in
  `apps/<app>/test/`.
- Helpers come from `import { bootTestTenant, ADMIN } from "loopar/testing";`
  — never from a relative path into the repo root.
- Run: `bun run test` (the framework), `bun run test erp`, `bun run test erp --unit`,
  `bun run test --all` (framework and every app). Files run several at a time,
  one process each (`--jobs=1` or `LOOPAR_TEST_JOBS=1`: one by one), so a test
  names what it writes after its pid and never counts on a fixed port; one that
  must touch a file of a repo app says `// @test-alone` in its header.
  The TUI (Tests tab) and the Debugger find the same files.

## Layers: no contamination

framework (`packages/*`, `apps/loopar`, `bin/`, `test/`) ← `erp` ← verticals
(`staffing`, `flooring`, `gym`…). Each layer knows only the ones below it; an
app's layers are its installer.json `requires` (transitively). The framework
knows no app, and the erp knows no vertical: a change that exists to serve one
app goes in that app, through a generic mechanism (entity extension, app hooks
by convention, `loopar.api`).

- `bun run check guard` (framework), `bun run check guard erp`, `bun run check guard --all`
  check it (`bin/guard/layers.ts`); accepted exceptions, each with its reason,
  in `bin/guard/allow.json`. CI runs the framework check.
- The `framework-guardian` and `erp-guardian` agents (`.claude/agents/`)
  review a diff against this rule; run them before committing such a change.

## How an app is made: the guide

`packages/loopar/guide/`, one topic per file: read the one of what you are
about to write (model, routes, definition, client, permissions…). It is also
what Loopar Studio reads, from each Loopar of its own version, so:

- A change in how apps are written (a hook, a base action, a field setting, a
  convention) changes its topic in the same commit. Only what the code doesn't
  say by itself; under 8,000 characters each.
- Its examples with a file name are one app that `test/integration/guide.test.ts`
  installs, runs and type-checks. What it claims without an example gets a line there.
- An app may have its own `apps/<app>/guide/`, for the apps built on it.

## The `loopar` command

One for all the Loopars of a machine, each of its version, so it isn't here: it
is a project of its own (`loopar-studio`, with Loopar Studio as its plugin).
It knows a Loopar only from outside, so this keeps working as it does, and
only grows: the commands `serve`, `stop`, `restart`, `logs`, `verify`, `build`,
`backup create --all --local`, `supervisor install | uninstall` and `start`
(`bin/cli`); the supervisor's socket (`stats`, `delete`), `supervisor.pid` and
the names of the logs; `listReleases` and `activateRelease`
(`bin/releases.ts`); and in the files, `packageManager`, `config/core.json` and
`sites/*/config.json`.

Its screen looks like this terminal (`packages/tui`) and opens it with
`LOOPAR_BACK`, the name of where leaving goes back to: what changes in the look
of one changes in the other.

## Loopar Studio

A project of its own, one program for every Loopar of a machine, each of its
own version. It asks this one through `packages/loopar/bin/agent.ts`, and its
contract (`bin/agent/contract.ts`) only grows. The guide it reads as files. Nothing here depends on it.

## Dates: one rule, three engines

A `date_time` is the Company's wall time, kept and read as text (`guide/data.md`).
The server's zone never counts. The ORM translates, for every statement and every
engine, in one place: `packages/db-env/database/core/knex/business-clock.ts`. Fix
it there, not in the model or the controller that showed it. What touches it is run on SQLite, PostgreSQL and
MySQL, each with the server and the Company in different zones:
`test/integration/business-clock.test.ts` has the combinations and how to run it.
A fix that is tried on one engine, or with both in the same zone, proves nothing.

## Source files: TypeScript

All the code is TypeScript (`.ts` / `.tsx`): the framework, the root `bin/`
and `test/`, and every app under `apps/` (server, `client/`, `elements/`,
tests). New files are TypeScript too; the framework writes new models,
controllers, installers and migrations as `.ts`.

- Loopar runs on Bun only (`engines.bun` in packages/loopar/package.json):
  Bun installs (`bun install`, `bun.lock`), runs and tests it, and provides
  its SQLite and password hashing. Never run it with Node, Yarn or npm.
- Four entry points stay `.js` on purpose, because they must load on any
  runtime to tell the user what to install: `packages/loopar/bin/check-runtime.js`,
  `packages/loopar/bin/core.js` (the supervisor's script), `bin/cli/index.js`
  (the CLI) and `packages/tui/src/index.js` (`bun run start`). The last three
  import check-runtime first and load every `.ts` module dynamically after it.
- Files the framework loads by convention (entity model and controller,
  `<entity>.api`, `installer`, `jobs`, migrations, app hooks like `hr`,
  `fiscal`, `portal`, `badges`, `clear-data`) are resolved with `findSource()`
  / `sourcePath()` from `packages/loopar/core/source-files.ts` (or
  `fileManage.importClass()` with a path WITHOUT extension) — never build
  `${name}.ts` / `${name}.js` by hand. A `.js` file is still accepted there.
- Client globs (`import.meta.glob`) take `{jsx,tsx}`.
- Import the framework from apps without extension: `loopar/core/...`,
  `loopar/bin/...`, `loopar/testing` (the `exports` of packages/loopar map
  them to the real file). Client imports go without extension too.
- `.ts` code must run as written: Bun runs it directly, nothing compiles it.
  No `enum`/`namespace`/parameter properties, `import type` for types,
  relative server imports with their real extension (`./invoice.ts`).
  Classes declare the fields they assign with `declare` (`declare name: string;`),
  never as plain class fields: a plain field would reset what the base
  constructor set.
- Processes (the core, build-watch) are kept running by Loopar's own
  supervisor (`packages/loopar/bin/supervisor/`, driven through
  `loopar/bin/process-manager`), not pm2: its socket, pid and logs live in
  `<root>/.loopar/`. Child processes are started with `process.execPath`
  (the running Bun), never a hard-coded `node`/`bun`.
- `bun run check` runs the three checks (none blocks running): `types` (two
  projects: `tsconfig.server.json`, `loopar` = index.ts; `tsconfig.client.json`,
  `loopar` = src/loopar.tsx), `lint` and `guard`. One alone: `bun run check
  types`. Typing is loose on purpose (`strict: false`); both projects must stay
  at 0 errors. CI runs each on every push (`.github/workflows/tests.yml`).
- `package.json` has only what any project has (start, build, test, check). A
  command about a Loopar server goes in the CLI, `bun loopar <command>`, in its
  group of `HELP` (`bin/cli/commands.ts`).
- `bun run check lint` (`bun lint`, built into Bun; rules in `.oxlintrc.json`): errors
  fail CI and must stay at 0, warnings don't. ESLint is not used.
- Every entity, builder, page, form, report and controller is defined as code:
  `modules/<module>/<type>/<name>/<name>.def.ts`, its only source (no `.json`).
  The designer writes it (`core/global/definition-file.ts`). It is data and
  imports nothing — `export default defineEntity({ name, doc_structure, … })`,
  with the element constants (`INPUT`, `SELECT`…) and `defineEntity` as
  globals — so both projects read it: the server for the models, the client
  for the forms. Loopar reads the file at runtime and re-reads it when it
  changes. A tenant applies a changed definition the first time it uses the
  entity (table, entity record, refs — `core/document/definition-sync.ts`), in
  dev; with the source lock on, app installs and updates do it. The model takes
  its fields from it and registers itself in `LooparDocuments` under the name
  the definition declares, so `loopar.getDocument("Invoice")` gives the model
  (`FieldsOf` is a global type of the server project, `types/definitions.d.ts`).
  Both lines are the same in every model; the designer writes them:

  ```ts
  import type definition from './invoice.def.ts';

  export default interface Invoice extends FieldsOf<typeof definition> {}
  declare global { interface LooparDocuments extends Record<(typeof definition)["name"], Invoice> {} }

  export default class Invoice extends BaseDocument { … }
  ```

  A field's type comes from where Loopar reads it
  (`core/global/element-definition.ts`): its column format (`data.format`,
  else its element's `format`), whose `kind` says how the value reads
  (numbers are `number | string`: a form sends strings) — or the element's
  `value` rule when it has one (checkbox: flag; select: the union of up to 30
  options; connection: a record name; form_table: rows). Each column format
  declares everything it means in one place: column (`sql`), input
  (`inputType`), `kind`, its check (`validate`) and how it prints (`print`),
  which every field with it gets (no regex in models). An element that reads
  or prints its own way declares it (`value`, `print`) and wins over its format. A field's `type` is not a format: only `format`
  sets the column. A new element when the interface changes; a new format
  when the stored value changes. A contact form model passes `ContactFormOwnFields` as the second
  argument (its base class declares those). `CoreDocument` has no
  `[field: string]: any`: a property that is not a field of the entity is
  declared in the class (`declare __ACTOR__?: string;`). An entity without a
  model is not in `LooparDocuments` (`getDocument` gives `any`).
- In the client, an entity's form gives its definition to the form hooks, and
  field names and values are checked (`core/global/definition-values.ts`,
  client-safe: values only, no getters):

  ```tsx
  import type definition from '../invoice.def.ts';

  const { getValue, setValue } = useForm<typeof definition>();
  getValue('status');                                   // its type
  useFieldEvent<typeof definition>('customer', 'change', …);
  ```

  An extension's form also takes the extended entity's fields
  (`<extends_field>__<field>`). Without the generic, the hooks stay untyped.
- Client aliases (`@<file>`, `@@<dir>`, `@loopar/*`, `@global`, `@services`…)
  have one source: `clientAliases()` in `packages/vite-env/aliases.ts`, used by
  `vite.config.ts`. `bun run check types` writes the same map to
  `tsconfig.aliases.json` (generated, extended by the client project);
  `bun run check` regenerates it first.
- Ambient types: `packages/loopar/src/client.d.ts` (browser only: Window
  props, React CSS custom properties, `vite/client`),
  `packages/loopar/types/loose.d.ts` (both: `Object.values/entries` of loose
  data yield `any`) and `packages/loopar/types/globals.d.ts` (runtime globals
  like `INPUT`, `fieldHasColumn`…; regenerate it with `bun loopar generate globals`
  after adding an element).
- `core/global` holds the helpers shared by server and client; the client
  project in `tsconfig.client.json` lists the shared ones by name, so a new
  browser-side global file must be added there.
- Shared server types (LooparRequest, EntityRef, TenantConfig, SessionUser,
  TenantEntry, RequestStore, DocumentProps…) live in
  `packages/loopar/core/types.ts`.
