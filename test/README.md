# Tests

Two kinds of owners, one runner:

- **`test/` (this folder) — the framework only**: `packages/*`, `apps/loopar`, `bin/`, the installer.
  These tests never install another app.
- **`apps/<app>/test/` — each app's own tests**, versioned in the app's repository
  (apps are ignored by this monorepo). Integration tests at its root, pure-module
  tests in `apps/<app>/test/unit/`.

```bash
bun run test                                                      # the framework only (test/)
bun run test erp gym                                              # those apps only (core: the framework)
bun run test --all                                                # everything found: framework + installed apps
bun run test erp --unit                                           # one suite of an owner (--unit | --integration)
bun run test --unit                                               # the framework's unit tests
bun run test --jobs=1                                             # one file after another (default: one per CPU at a time)
bun run test -- --test-name-pattern=invoice                       # after `--`: flags for bun test
bun test --timeout=120000 ./test/integration/permissions.test.ts  # one file
```

Built on `node:test` (no extra dependencies), run by `bun test`. Run from the repo root.

Each file has its own process and several run at once (one per CPU, one per GB of
memory at most; `LOOPAR_TEST_JOBS` or `--jobs` change it). What a test writes under
`sites/`, `apps/` or `backups/` carries its pid in the name, and ports are random:
two files never meet. A file that has to change something every test reads (a file of a
repo app, e.g. a migration) says `// @test-alone` in its header: it runs by itself, last.

Besides the console, the same files run from:

- the **TUI** — `bun start`, then `T` (Tests tab): `a` all · `c` framework · `o` the app of the file under the cursor · `u` unit · `i` integration · `f` re-run failed;
- the **Debugger** page in the desk (Tests tab) and its API, `POST /api/Debugger/runTests?suite=unit&app=core&wait=120` with a `run`-scope token — development mode only.

All of them use `packages/loopar/core/debug/test-runner.ts` (`listTestFiles()` finds `test/**` and `apps/*/test/**`): one `bun test` process per file, whose JUnit report is parsed into counts, per-file results and failures. After a run it removes any `sites/__loopar_test_*__` tenant and `apps/loopar-test-*` app the run left behind.

## Helpers — `loopar/testing`

`bootTestTenant()` creates `sites/__loopar_test_<pid>__` with SQLite, installs the
`loopar` app through its Installer (the same path a new site takes) and removes it
in `teardown()`. Code that touches the tenant runs inside `t.run(() => …)`.

```js
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { loopar } from "loopar";
import { bootTestTenant } from "loopar/testing";

let t;
before(async () => { t = await bootTestTenant(); });
after(async () => { await t?.teardown(); });

test("…", () => t.run(async () => {
  assert.equal(await loopar.db.count("App", { name: "loopar" }), 1);
}));
```

- **An app's test** installs what it needs: `bootTestTenant({ apps: ["erp", "gym"] })`.
- **A framework test that needs entities** declares them; they live in a throwaway
  app (`apps/loopar-test-<pid>/`) that exists only for that run:

  ```js
  const t = await bootTestTenant({
    entities: {
      "Probe Item": {
        data_kind: "transaction",              // any entity JSON prop
        fields: [
          { name: "price", format: "decimal" },               // input by default
          { name: "kind", element: "select", options: "A\nB" },
          { name: "parent_item", element: "connection", options: "Probe Item" },
        ],
      },
    },
  });
  // t.app → "loopar-test-<pid>"
  ```

  A `name` field is added unless declared (and `parent_id` / `parent_document` for `is_child: 1`).
  Full element nodes (`{ element, data, elements }`) are accepted too; `entityStructure(fields)`
  builds the doc_structure alone. More of the throwaway app:
  - `files` of an entity go to its folder — its model (`"probe-node.js"`, e.g. static getters of
    virtual fields) or its api (`"probe-node.api.js"`);
  - `appFiles` go to the app's folder — a hook (`"clear-data.js"`) or an `"installer.js"` of its
    own (`static roles`, `moduleRoles`); `testAppName()` gives its name before the boot;
  - a workflow, settings or records are created in the test like any other document.
- A test tenant never rewrites a repo app's `apps/<app>/installer.json`: saving a record an
  app ships (a Role, a Letterhead…) doesn't bump that app. Only the throwaway test app bumps.

A test about a framework mechanism *and* an app's use of it is split: the mechanism here
(with test entities), the app's behavior in `apps/<app>/test/`.

CI: `.github/workflows/tests.yml` runs `bun run test` on every push and pull request — on the
monorepo alone, that is the framework's tests.
