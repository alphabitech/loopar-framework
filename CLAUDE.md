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
  `packages/loopar/core/source-files.js` (or `fileManage.importClass()` with
  a path WITHOUT extension) — never build `${name}.js` by hand.
- Client globs (`import.meta.glob`) take `{jsx,tsx}`.
- Import the framework from apps without extension: `loopar/core/...`,
  `loopar/bin/...`, `loopar/testing` (the `exports` of packages/loopar map
  them to the real file).
- New `.ts` code must run as written: Node strips types, nothing compiles
  it. No `enum`/`namespace`/parameter properties, `import type` for types,
  relative imports with their real extension (`./invoice.ts`).
  `yarn typecheck` checks the `.ts`/`.tsx` files (it doesn't block running).
