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

- `db.getList` is one page of 10: to read all, `getAll`.
- A filter is `{ field: value }`, a list means any of them (`{ status: ['Open', 'Closed'] }`), and `Op` has the rest: `ne gt gte lt lte between in notIn like or and`. `{ [Op.or]: [{ a: 1 }, { b: 2 }] }`.
- A CONNECTION holds the `name` of the other record, not its `id`. Child rows hold the parent's `id` in `parent_id`, and its entity in `parent_document`: filter by both.
- `loopar.db` sees every record: it knows nothing of who is asking. In an action that answers a list, see permissions.
- Never one query per row: read the names first, then all the others with one `getAll` and a map.
- Values never go inside an SQL text: `query().where()`, or `rawQuery(sql, [values])`. It has to run on SQLite, MySQL and PostgreSQL.
- Dates are stored as wall time of the company, `YYYY-MM-DD` or `YYYY-MM-DD HH:mm:ss`, and read as that text in every engine: never the server's zone, never UTC.
  - Now and today, as stored: `loopar.dateUtils.getDateTime(new Date(), 'DB')`, and its first 10 characters. Not `toISOString()` nor `getHours()`: the server is usually in UTC.
  - To compare with an instant or send it out: `wallToInstant(value, currentTimeZone())`; back: `instantToWall(date, currentTimeZone())` (both from `loopar`).
  - Only `__created_at__`, `__updated_at__` and `__deleted_at__` are instants: `new Date(value)`.
