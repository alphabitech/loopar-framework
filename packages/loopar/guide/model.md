# The model (<entity>.ts)
> Rules and calculations of a record, what happens when it is saved or deleted, rows of its tables.

What must always hold goes here: every way of saving goes through it (form, API, import, another app). The form is only a help.

```ts file=night-shift/night-shift.ts
import { BaseDocument, loopar, __ } from 'loopar';
import type definition from './night-shift.def.ts';

const LONG_ROUND = 45;

export default interface NightShift extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], NightShift> {} }

export default class NightShift extends BaseDocument {
  constructor(props) {
    super(props);
  }

  async beforeSave() {
    if (this.ends_at && new Date(this.ends_at) < new Date(this.starts_at)) loopar.throw(__('The shift ends before it starts.'));
    if (this.__IS_NEW__ && await loopar.db.count('Night Shift', { guard_post: this.guard_post, status: 'Open' })) {
      loopar.throw(__('{0} already has an open shift.', [this.guard_post]));
    }
  }

  async afterSave() {
    await loopar.db.setValue('Guard Post', 'last_shift', this.name, this.guard_post);
  }

  async delete(options?) {
    if (this.status === 'Closed') loopar.throw(__('A closed shift is not deleted.'));
    await super.delete(options);
  }

  /** Closes the shift, dropping the rounds that weren't walked. */
  async close(at = new Date()) {
    if (this.status === 'Closed') loopar.throw(__('It is already closed.'));
    const rounds = await this.rounds;
    this.rounds = rounds.filter((r) => Number(r.minutes) > 0);
    this.ends_at = at.toISOString().slice(0, 19).replace('T', ' ');
    this.status = 'Closed';
    await this.save();
  }

  /** Virtual field `late_rounds`: asked once for all the records of a page. */
  static async getLateRounds(rows) {
    const ids = await loopar.db.getAll('Night Shift', ['id', 'name'], { name: rows.map((r) => r.name) });
    const rounds = await loopar.db.getAll('Shift Round', ['parent_id', 'minutes'], { parent_document: 'Night Shift', parent_id: ids.map((r) => r.id) });
    return Object.fromEntries(ids.map((s) => [s.name, rounds.filter((r) => r.parent_id === s.id && Number(r.minutes) > LONG_ROUND).length]));
  }
}
```

**The three lines at the top** (the type import, `interface`, `declare global`) are the same in every model: keep them. Its fields are then properties of `this`, typed.

**What `save()` does, in order**: name of the series → formulas → `beforeSave()` → formulas again → validation (required, formats, options, links that exist) → in one transaction, the record and its child rows → files → `afterSave()`.
- `beforeSave` sets and checks; it doesn't save `this`. `this.name` of a numbered record isn't there yet: it is in `afterSave`.
- `afterSave` updates others. `this.save()` there goes round forever: use `loopar.db.setValue`.
- `loopar.throw("…")` refuses with that message for the person; what was written in the transaction goes back. `{ code: 403, message }` for another code.
- Saving over a record somebody changed meanwhile is refused (`__version__`).

**Values**
- A FORM_TABLE is a promise when read, plain rows when written: `const rows = await this.rounds; this.rounds = [...]`. Assigning `[]` leaves it empty; not assigning it leaves the rows as they are.
- Amounts may come as text from a form: `Number(this.total) || 0`. An empty field reads as `""`, a checkbox as 0 or 1.
- Money is rounded when it is computed: `Math.round(x * 100) / 100`.

**Names it can't use.** A field `total` gives each document `total` and `getTotal`: a method called like either is refused when the record loads. A property that isn't a field is declared: `declare __FROM_SHIFT__?: boolean;`, never as a plain class field (it would erase what the base set).

**Other hooks**: `onLoad()`, `afterDelete()`; of submittable records and workflows, see workflow. A delete leaves the record marked (`__deleted_at__`), and is refused while others point to it.

**Several records together**: `await loopar.db.withTransaction(async () => { … })`: all or nothing; inside another it joins it. Emails, payments and calls to other services go after it, not inside.
