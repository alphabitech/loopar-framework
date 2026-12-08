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
- Helpers come from `import { bootTestTenant, ADMIN, keepInstallersUntouched } from "loopar/testing";`
  — never from a relative path into the repo root.
- Run: `yarn test` (all), `yarn test core`, `yarn test erp`, `yarn test erp --unit`.
  The TUI (Tests tab) and the Debugger find the same files.

## Source files: TypeScript or JavaScript

The code is moving to TypeScript in phases. Until a part is migrated, both
coexist:

- Files the framework loads by convention (entity model and controller,
  `<entity>.api`, `installer`, `jobs`, migrations) may be `.ts` or `.js`.
  Resolve them with `findSource()` / `sourcePath()` from
  `packages/loopar/core/source-files.ts` (or `fileManage.importClass()` with
  a path WITHOUT extension) — never build `${name}.js` by hand.
- Client globs (`import.meta.glob`) take `{jsx,tsx}`.
- Import the framework from apps without extension: `loopar/core/...`,
  `loopar/bin/...`, `loopar/testing` (the `exports` of packages/loopar map
  them to the real file).
- New `.ts` code must run as written: Node strips types, nothing compiles
  it. No `enum`/`namespace`/parameter properties, `import type` for types,
  relative imports with their real extension (`./invoice.ts`).
  Classes declare the fields they assign with `declare` (`declare name: string;`),
  never as plain class fields: a plain field would reset what the base
  constructor set.
- `yarn typecheck` checks the `.ts`/`.tsx` files (it doesn't block running)
  with two projects: `tsconfig.server.json` (`loopar` = index.js) and
  `tsconfig.client.json` (`loopar` = src/loopar.jsx, Vite aliases).
- Runtime globals (element constants like `INPUT`, `fieldHasColumn`…) are
  typed in `packages/loopar/types/globals.d.ts`; regenerate it with
  `yarn types:globals` after adding an element.
- Migrated so far: `packages/db-env` (shared ORM types in
  `database/types.ts`) and `packages/loopar/core/` config, cache, redis,
  i18n, jobs, logging, realtime, testing, db-migration, auth, controller,
  server, backup, debug, document, loopar (the tenant class: Builder → Core →
  Console → Document → Loopar) and the core's root files (loopar, email,
  file-manage, HookManager, source-files) and `global` (helpers shared by
  server and client; the client project in `tsconfig.client.json` lists the
  shared ones by name, so a new browser-side global file must be added there).
  Shared server types (LooparRequest, EntityRef, TenantConfig,
  SessionUser, TenantEntry, RequestStore…) live in `packages/loopar/core/types.ts`; JS files that
  hand data to TS code describe it with JSDoc (`@returns {import(...)}`). A migrated core
  folder also gets its `./core/<folder>/*` → `.ts` entry in the `exports`
  of packages/loopar/package.json.
