# The app and its files
> Where each thing of an app goes, what is written by hand and what Loopar writes.

```
apps/<app>/                      its own git repository
  installer.json                 what it ships. Written by Loopar: never by hand
  installer.ts                   its roles, and what an install or update has to do
  jobs.ts boot.ts badges.ts portal.ts leads.ts clear-data.ts assistant.ts    optional, found by name
  migrations/0001-<slug>.ts      what to do with existing data
  translations/<language>.json   English text → its translation
  test/  test/unit/              its tests
  modules/<module>/
    *.ts                         code shared by its entities (plain functions)
    entities/<entity>/
      <entity>.def.ts            fields and settings: the only source of both
      <entity>.ts                the model: rules, on the server
      <entity>-controller.ts     actions of its URL, on the server (child entities have none)
      <entity>.api.ts            what other apps may call
      client/<entity>-form.tsx   its form · -list.tsx its list · -view.tsx · -print.tsx (all optional)
    pages/<page>/  dashboards/<name>/  controllers/<name>/  print-formats/<name>/    same shape as an entity
```

- Folder and file are the name in kebab-case: "Night Shift" → `night-shift/night-shift.ts`; the class is `NightShift`, its controller `NightShiftController`. Loopar finds them by that name: a file named otherwise is never loaded, without an error.
- **A new entity, module or page is not made by writing its files.** It also needs its record, its table and its line in installer.json, which the desk (or a plan of the assistant) writes. A `.def.ts` that appears by itself is not an entity: it has no table and can't be opened. Fields of an entity that exists are added in its `.def.ts`, and the table follows by itself in development.
- Server code (`.ts` outside `client/`) is read once, when the server starts: a change needs a restart. `client/` and `.def.ts` don't.
- The code of an app names only itself and the apps in its `requires`. What another app needs from this one is offered, never known: see other-apps.
- Bun runs the TypeScript as it is: no `enum`, `namespace` or parameter properties; `import type` for types; relative server imports with extension (`./rates.ts`), framework ones without (`loopar/core/...`). Types are loose (`strict: false`): don't add annotations nobody needs.
- Texts are in English, wrapped in `__()` when they are shown and not a label: `import { __ } from 'loopar'`, `__("{0} is closed", [name])`. The Spanish goes in `translations/es.json`.
