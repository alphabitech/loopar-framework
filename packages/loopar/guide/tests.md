# Testing an app
> Proving that something works, or that it won't break again.

They go in the app, `apps/<app>/test/*.test.ts` (functions alone, in `test/unit/`), never in the root `test/`. Each file starts a site of its own, empty, with the apps it asks for, and takes it away.

```ts file=../../test/night-shift.test.ts
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { loopar } from 'loopar';
import { bootTestTenant } from 'loopar/testing';

let t: Awaited<ReturnType<typeof bootTestTenant>>;
before(async () => {
  t = await bootTestTenant({ apps: ['night'] });
  await t.run(async () => { await (await loopar.newDocument('Guard Post', { name: 'North gate', phone: '617-555-0100' })).save(); });
});
after(async () => { await t?.teardown(); });

test('closing a shift drops the rounds nobody walked', () => t.run(async () => {
  const shift = await loopar.newDocument('Night Shift', {
    guard_post: 'North gate', starts_at: '2026-01-10 22:00:00',
    rounds: [{ area: 'Yard', minutes: 20 }, { area: 'Roof', minutes: 0 }],
  });
  await shift.save();
  await (await loopar.getDocument('Night Shift', shift.name)).close();

  const saved = await loopar.getDocument('Night Shift', shift.name);
  assert.equal(saved.status, 'Closed');
  assert.deepEqual((await saved.rounds).map((r) => r.area), ['Yard']);
  assert.equal(Number(saved.total_minutes), 20);
}));

test('a post has one open shift at most', () => t.run(async () => {
  const shift = (hour: number) => loopar.newDocument('Night Shift', { guard_post: 'North gate', starts_at: `2026-01-11 ${hour}:00:00` });
  await (await shift(20)).save();
  await assert.rejects(async () => (await shift(22)).save(), /already has an open shift/);
}));
```

- Everything that touches the site goes inside `t.run(() => …)`.
- Save, and read it again with `getDocument`: what matters is what was stored.
- `bun run test <app>` runs the app's; one alone, `bun test --timeout=120000 ./apps/<app>/test/<file>`. Types and layers: `bun run check types`, `bun run check guard <app>`.
- One test per rule, with the numbers written by hand, not computed the same way the code does.
