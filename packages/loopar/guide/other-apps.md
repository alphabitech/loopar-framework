# Working with other apps
> Using or adding to what another app has (a customer, an invoice, an employee), or offering something to others.

framework ← erp ← the rest. An app knows only itself and what it `requires`; `bun run check guard <app>` checks it. The other's files are never changed, nor imported by path. In order of preference:

1. **Link to it**: a CONNECTION to "Customer", instead of a table of customers of your own.
2. **Ask it**: `loopar.api('<Entity>')`, what that entity offers in its `<entity>.api.ts`. Read that file to know what there is.
3. **Add fields to it**: an entity of yours that extends it.
4. **Answer when it asks**: hooks that the other calls on your record (its models say which: look for "generator").
5. If nothing of that is enough, the other app is missing something generic: say what, don't work around it.

**Offering something**
```ts file=night-shift/night-shift.api.ts
import { loopar } from 'loopar';

/** Opens a shift at a post, now. */
export async function openShift(guard_post: string, starts_at: string) {
  const shift = await loopar.newDocument('Night Shift', { guard_post, starts_at });
  await shift.save();
  return shift.name;
}
```
```ts
const { openShift } = await loopar.api('Night Shift');   // found by the entity's name; 404 when its app isn't installed
```

**Extending an entity** (a worker is an employee with a badge): your entity says `extends_entity: "Employee"`, `extends_field: "employee"` (its CONNECTION to it) and `extension_label`. Its form shows both, in tabs, and saves them together; the other app never learns of it. In its model, `async beforeBaseSave(base, { isNew })` may write in the base record before it is saved.

**Found by name in the app's folder**
| File | What for |
|---|---|
| `jobs.ts` | scheduled work (see background) |
| `boot.ts` | `export default async function boot()`: once, when the site starts |
| `badges.ts` | `export default async ({ user }) => ({ count, label })`: the number on its tile of the desk |
| `portal.ts` | who a customer signed in is |
| `leads.ts` | turning a message of the website into a record |
| `clear-data.ts` | `after({ entities, masters })`: what to recompute after "Clear data" |
| `assistant.ts` | what the desk's AI assistant knows and can prepare |

An app that may or may not be there is asked for: `if (loopar.getRef('Invoice'))`, and only when it isn't in your `requires`.
