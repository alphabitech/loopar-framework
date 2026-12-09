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
  with two projects: `tsconfig.server.json` (`loopar` = index.ts) and
  `tsconfig.client.json` (`loopar` = src/loopar.tsx).
- Client aliases (`@<file>`, `@@<dir>`, `@loopar/*`, `@global`, `@services`…)
  have one source: `clientAliases()` in `packages/vite-env/aliases.js`, used by
  `vite.config.js`. `yarn types:aliases` writes the same map to
  `tsconfig.aliases.json` (generated, extended by the client project);
  `yarn typecheck` regenerates it first. Client imports go without extension.
- Browser-only ambient types (Window props, React CSS custom properties,
  `vite/client`) live in `packages/loopar/src/client.d.ts`.
- Runtime globals (element constants like `INPUT`, `fieldHasColumn`…) are
  typed in `packages/loopar/types/globals.d.ts`; regenerate it with
  `yarn types:globals` after adding an element.
- Migrated so far: `packages/db-env` (shared ORM types in
  `database/types.ts`), `packages/markdown`, `packages/tui`,
  `packages/vite-env` (the Vite config is `vite.config.ts`) and all of `packages/loopar` outside `src/`: `core/`
  (including `global`, the helpers shared by server and client — the client
  project in `tsconfig.client.json` lists the shared ones by name, so a new
  browser-side global file must be added there), `bin/`, `apps/core`,
  `services/` (client-side, also in the client project), `index.ts` and
  `testing.ts`; and the server side of `apps/loopar` (models, controllers,
  `.api`, hooks, migrations, installer, jobs) and the whole client:
  `packages/loopar/src`, `app/` (entries, router), the `client/` views of
  `apps/loopar` and `packages/loopar/apps/core`, and `apps/loopar/modules/debug/ui`.
  Other apps' `client/` views are still `.jsx`; they import framework client
  files through the aliases, without extension. Three entry points stay `.js` on purpose: `bin/check-node.js`
  (it must run on an old Node to tell the user to upgrade), `bin/core.js`
  (PM2's script) and `packages/tui/src/index.js` (`yarn start`); both run
  check-node before loading any TS.
  Shared server types (LooparRequest, EntityRef, TenantConfig,
  SessionUser, TenantEntry, RequestStore…) live in `packages/loopar/core/types.ts`; JS files that
  hand data to TS code describe it with JSDoc (`@returns {import(...)}`).
  `loopar/core/*`, `loopar/bin/*` and `loopar/apps/*` resolve to `.ts` (the
  `exports` of packages/loopar/package.json).
