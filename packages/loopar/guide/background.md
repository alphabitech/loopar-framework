# Scheduled work, migrations, email and notices
> Something that runs by itself, data that has to change with an update, sending an email or a notice.

**Jobs**
```ts file=../../jobs.ts
import { loopar, Op } from 'loopar';

export default [
  {
    name: 'forgotten-shifts',
    label: 'Shifts nobody closed',
    schedule: { every: 'daily', at: '08:00' },
    run: async () => {
      const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 19).replace('T', ' ');
      const open = await loopar.db.getAll('Night Shift', ['name', '__created_by__'], { status: 'Open', starts_at: { [Op.lt]: yesterday } });
      for (const s of open) {
        await loopar.notifications.send({ users: s.__created_by__, subject: `Shift ${s.name} is still open`, document: 'Night Shift', documentName: s.name });
      }
      return `${open.length} still open`;
    },
  },
];
```
- `every`: minutes (with `interval`), hourly (`minute`), daily (`at`), weekly (`at`, `on: 'mon'`). It runs once per site that has the app, without a user: `loopar.auth.user()` is null.
- It may run late, or twice after a failure: doing it again must do no harm. One record that fails is noted, and the rest go on.
- Work asked for by a person that takes long isn't a job: it is the action itself, or split.

**Migrations**: only for what the definition can't say: a renamed field, values that change. New fields and tables need none.
```ts file=../../migrations/0001-default-status.ts
export const description = 'Night Shift: the ones without a status are Open';

export async function up({ loopar, knex, migrate, log }: Record<string, any>) {
  if (!(await migrate.hasColumn('Night Shift', 'status'))) return;
  const n = await knex('Night Shift').whereNull('status').update({ status: 'Open' });
  log(`${n} shift(s)`);
}
```
- `NNNN-<slug>.ts`, the next number. It runs once per site, when the app is updated there; never on a new install. Once shipped it isn't edited: another one corrects it.
- `await migrate.renameColumn('Entity', 'old', 'new')` moves the values of a renamed field.

**Email**: `await loopar.mail.queue({ to, subject, html })` (it is tried again if it fails), or `loopar.mail.send({…})` to know the result now. What a person wrote is escaped before it goes in `html`.

**Notice in the desk**: `loopar.notifications.send({ users, subject, message, document, documentName })`: `users`, names of users that exist (`__created_by__` holds one). The bell shows it at once.

**A comment in the history of a record**: `loopar.comments.add({ document, documentName, comment })`.

Any of them failing must not undo a save: they go after it, in a `try` that writes `console.warn`.
