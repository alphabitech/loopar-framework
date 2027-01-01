# Reading and writing records
> Queries, filters, sums, related records, and doing it fast with many of them.

```ts file=night.ts
import { loopar, Op } from 'loopar';

/** Minutes walked per post since a day. */
export async function minutesByPost(since: string) {
  const shifts = await loopar.db.getAll('Night Shift', ['name', 'guard_post', 'total_minutes'], { status: 'Closed', starts_at: { [Op.gte]: since } });
  const total: Record<string, number> = {};
  for (const s of shifts) total[s.guard_post] = (total[s.guard_post] || 0) + Number(s.total_minutes || 0);
  return total;
}

/** The same, added up by the database: for tables that grow. */
export async function minutesOf(post: string) {
  const row = await loopar.db.query('Night Shift').where({ guard_post: post, status: 'Closed' }).whereNull('__deleted_at__').sum({ minutes: 'total_minutes' }).first();
  return Number(row?.minutes || 0);
}
```

**With its rules** (hooks, validation, formulas): to write, almost always.
```ts
const doc = await loopar.getDocument('Guard Post', name);      // throws when there is none
const maybe = await loopar.getDocument('Guard Post', name, null, { ifNotFound: null });
doc.phone = '617-555-0100'; await doc.save();
await (await loopar.newDocument('Guard Post', { name: 'North gate' })).save();
await loopar.deleteDocument('Guard Post', name);
```

**Only data**: `loopar.db`, without hooks.
| | |
|---|---|
| `getAll(entity, [fields], filter)` | every row |
| `getRow(entity, name or filter, [fields])` | one, or null |
| `getValue(entity, field, name or filter)` | one value, or null |
| `count(entity, filter)` | how many; an empty filter counts them all |
| `setValue(entity, field, value, name or filter)` | writes one field, without `beforeSave` |
| `query(entity)` | Knex on that table: sums, joins, groups. It also brings the deleted ones: add `.whereNull('__deleted_at__')` |

- A single entity (`is_single`) has one record and no name to give: `getValue('Guard Settings', 'phone')`, `setValue('Guard Settings', 'phone', value)`, `getDocument('Guard Settings')`. It has no table: its values are one row of `Single`, as JSON (`data`), each with its type. All of them as stored: `db.singleValues(entity)`, null when it was never saved. In SQL: `query('Single').where({ name: 'Guard Settings' }).whereJsonPath('data', '$.port', '>=', 500)`.
- `db.getList` is one page of 10: to read all, `getAll`.
- A filter is `{ field: value }`, a list means any of them (`{ status: ['Open', 'Closed'] }`), and `Op` has the rest: `ne gt gte lt lte between in notIn like or and`. `{ [Op.or]: [{ a: 1 }, { b: 2 }] }`.
- A CONNECTION holds the `name` of the other record, not its `id`. Child rows hold the parent's `id` in `parent_id`, and its entity in `parent_document`: filter by both.
- `loopar.db` sees every record: it knows nothing of who is asking. In an action that answers a list, see permissions.
- Never one query per row: read the names first, then all the others with one `getAll` and a map.
- Values never go inside an SQL text: `query().where()`, or `rawQuery(sql, [values])`. It has to run on SQLite, MySQL and PostgreSQL.
- Dates are the Company's: a date_time is kept and read as its wall time (`YYYY-MM-DD HH:mm:ss`), a date as `YYYY-MM-DD`, in every engine. Never the server's zone, never UTC.
  - The ORM translates, whoever asks (a model, `loopar.db`, `qx()`, raw SQL). Give it the moment itself, to write or to filter: `{ sent_at: new Date() }`, `.where('sent_at', '>', new Date(Date.now() - DAY))`. Raw SQL takes a Date, not an ISO.
  - It can't mend a text already wrong: today is `loopar.dateUtils.getDateTime(new Date(), 'DB').slice(0, 10)`, not `toISOString().slice(0, 10)`, which in the evening is tomorrow. Nor `getHours()`: the server is usually in UTC.
  - To compute with one or send it out: `wallToInstant(value, currentTimeZone())` → Date; back: `instantToWall(date, currentTimeZone())` (both from `loopar`).
  - `__created_at__`, `__updated_at__` and `__deleted_at__` are instants: `new Date(value)`.
