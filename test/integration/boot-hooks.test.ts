import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { bootTestTenant } from "loopar/testing";

// apps/<app>/boot.ts: what an app does when its tenant starts (core/loopar/boot-hooks.ts).
let t: Awaited<ReturnType<typeof bootTestTenant>>;
const runs = () => (globalThis as any).__bootRuns as { tenant: string; hasEntity: boolean }[] | undefined;

before(async () => {
  t = await bootTestTenant({
    entities: { "Probe Item": { fields: [] } },
    appFiles: {
      "boot.js": `import { loopar } from "loopar";
export default async function boot() {
  const runs = (globalThis.__bootRuns ??= []);
  runs.push({ tenant: loopar.tenantId, hasEntity: !!loopar.getRef("Probe Item") });
  if (runs.length === 1) throw new Error("first time fails");
}`,
    },
  });
});
after(() => t.teardown());

test("it runs in the ready tenant, again after a failure, and then not anymore", async () => {
  await t.run(async () => {
    const { loopar } = await import("loopar");
    await loopar.build();
    await loopar.build();
    const before = runs()!.length;
    assert.ok(before >= 2, "a failed hook is tried again, and doesn't stop the build");
    assert.equal(runs()!.at(-1)!.hasEntity, true);
    await loopar.build();
    assert.equal(runs()!.length, before, "once it worked, it doesn't run again");
  });
});
