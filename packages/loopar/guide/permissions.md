# Who may do what
> Roles, a new action somebody else must be able to use, own records, customers in the portal, anything public.

- A permission is **entity + action**, with a reach: `all`, `own` (records they created) or `portal` (those of their customer). An `actionClose` is by itself the permission "close", granted in Desk › Permission Manager or by the app's roles.
- It is checked before the action runs, for the entity and the record of the URL. **What the action reads by itself with `loopar.db` isn't**: whoever may call it receives whatever it answers.
- The Administrator may do everything: try things with another user too.

```ts file=../../installer.ts
import { CoreInstaller } from 'loopar';

export default class Installer extends CoreInstaller {
  static roles = [
    {
      name: 'Night Guard',
      description: 'Opens and closes its own shifts.',
      is_system_role: 1,
      grants: [
        ...['view', 'list', 'search'].map((action) => ({ document: 'Guard Post', action, scope: 'all' })),
        ...['view', 'list', 'create', 'update', 'close', 'openOnes'].map((action) => ({ document: 'Night Shift', action, scope: 'own' })),
      ],
    },
  ];
}
```

Every app already gets "<App> Manager" (all of it) and "<App> User" (reads all, writes its own), new actions included. In `grants`, `document` may also be `App:<app>` or `Module:<module>`, and `action`, `*`. Roles arrive with an install or update of the app.

**In a controller**
| | |
|---|---|
| `static permissionAliases = { summary: 'view' }` | it goes with another permission |
| `static freeActions = ['mine']` | anyone signed in: the action itself must look only at what is theirs |
| `async publicActionX()` | anyone at all, robots included |
| `static postOnlyActions = ['close']` | what writes |
| `static restrictedActions = ['writeOff']` | `*` doesn't include it: it has to be granted by name |
| `static ownerField = 'employee_user'` | whose record it is, when it isn't who created it |

**In code**: `PermissionManager.can('Night Shift', 'close', loopar.auth.user())`.

**An action that answers several records** gives everybody's unless it narrows them. For its own entity, `ownerFilters()` is what this person may reach (null: all):
`loopar.db.getAll('Night Shift', ['name'], { ...await this.ownerFilters(), status: 'Open' })`.
`loopar.getList` narrows only the entity of the URL; for another one, `readScope(entity)` of `loopar` says how far it goes. To tell whether one record is theirs, `await this.isOwner(name)`.

**What is public** is where mistakes are paid: answer the fields by name, never the whole row; don't say whether an email or a number exists; whoever has a link proves it with a long random code, not with the record's number; compare it on the server.

**The portal**: an entity its customers see has the provider's field (`customer` with the erp) and grants of `scope: 'portal'`. Who they are is `await portalIdentity(user)` (`subjects`: their customers), never what the browser says.
