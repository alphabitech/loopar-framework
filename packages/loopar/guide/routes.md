# URLs, controllers and actions
> A button that does something on the server, a new URL, a public endpoint, or what an action answers.

There are no route files. **The URL names the entity and the action, and the action is a method of its controller.**

| URL | Runs |
|---|---|
| `/desk/Night Shift/list` | `NightShiftController.actionList()` |
| `/desk/Night Shift/update?name=NS-0001` | `actionUpdate()`, with `this.name === 'NS-0001'` |
| `POST /Night Shift/close?name=NS-0001` | `actionClose()`: what `loopar.call('Night Shift', 'close', …)` sends |
| `/prices` | the website's page with that link in the menu |
| `/portal/<Page>/<action>` | the same, for customers signed in |

`BaseController` already has list, create, update, view, delete, print, export, import, duplicate, history and search: a controller only adds what is its own. Overriding one to change a rule is almost always wrong: the rule goes in the model.

```ts file=night-shift/night-shift-controller.ts
import { BaseController, loopar } from 'loopar';
import { minutesOf } from '../../night.ts';

export default class NightShiftController extends BaseController {
  /** Refused over GET: a link must never change anything. */
  static postOnlyActions = ['close'];
  /** Answered with the permission of another action, instead of one of its own. */
  static permissionAliases = { summary: 'view' };

  constructor(props) {
    super(props);
  }

  async actionClose() {
    const shift = await loopar.getDocument('Night Shift', this.name);
    await shift.close();
    return await this.success(`Shift ${shift.name} closed.`, { status_now: shift.status });
  }

  async actionSummary() {
    const post = await loopar.db.getValue('Night Shift', 'guard_post', this.name);
    return { post, minutes: await minutesOf(post) };
  }

  /** Only the ones this person may see: a list of an action isn't narrowed by itself. */
  async actionOpenOnes() {
    return { rows: await loopar.db.getAll('Night Shift', ['name', 'guard_post'], { ...await this.ownerFilters(), status: 'Open' }) };
  }

  /** Anyone, without signing in: it says only what a visitor may know. */
  async publicActionAvailable() {
    return { open: await loopar.db.count('Night Shift', { status: 'Open' }) > 0 };
  }
}
```

**What it has**: `this.name` (the record), `this.data` (what was sent: form or JSON; `this.body` is the same), `this.query` (the URL's parameters), `this.action`, `this.document`, `loopar.auth.user()` (who asks). It all comes from outside: check it.

- **In an action, the data given to `newDocument` or `getDocument` counts as the client's**, even when your code wrote it: `readonly` fields in it are dropped, without an error. Set them after (`doc.status = 'Closed'`), or mark it: `newDocument('Night Shift', trustedInput({ status: 'Closed' }))`, from `loopar`.
- `loopar.getDocument('Night Shift', this.name, this.data)` puts what was sent on the record, already filtered. Never copy `this.data` field by field with `Object.assign`: that skips the filter.

**What it answers**: a plain object, that the browser receives as it is. Or `this.success(message, {…})`, which also shows a notice; `this.redirect(url)`; `this.render(doc)` for a screen. To refuse, `loopar.throw(message)`, never `{ success: false }`: `success` and `status` are the framework's.

**From the browser**
```ts
loopar.call('Night Shift', 'close', { query: { name }, body: { note }, success: (r) => loopar.refresh() });
const { minutes } = await loopar.call('Night Shift', 'summary', { query: { name } });
```
When the answer has a `message`, `success` and the promise receive that message, not the object: an action that answers data to be used returns it plain, without `this.success`.

- The name in the URL is the entity's, with its spaces. `loopar.call` always sends POST, with the session's CSRF token.
- A child entity has no URL, ever.
- An action nobody has granted answers "no permission", except to the Administrator: see permissions.
- A screen that isn't of an entity is a page, with its own controller (`PageController`): see pages.
