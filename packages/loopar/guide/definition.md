# Entities and fields (.def.ts)
> Adding or changing a field, its type, options, formula, or a setting of the entity.

The definition is data: no imports, element names (`INPUT`, `SELECT`…) and `defineEntity` are globals. It makes the table, the form, the list and the types.

```ts file=night-shift/night-shift.def.ts
export default defineEntity({
  name: "Night Shift",
  module: "night",
  is_single: 0,
  is_child: 0,
  data_kind: "transaction",
  naming_series: "NS-.####",
  search_fields: "guard_post",
  title_fields: "guard_post",
  enable_history: 1,
  doc_structure: [
    { node: "ns_name", element: INPUT, data: { name: "name", label: "Name", required: 1, unique: 1, hidden: 1, write_policy: "create_only" } },
    {
      node: "ns_row",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "ns_col1",
          element: COL,
          data: {},
          elements: [
            { node: "ns_post", element: CONNECTION, data: { name: "guard_post", label: "Post", options: "Guard Post", required: 1, in_list_view: 1, searchable: 1 } },
            { node: "ns_status", element: SELECT, data: { name: "status", label: "Status", options: "Open\nClosed", default_value: "Open", write_policy: "readonly", in_list_view: 1 } },
          ],
        },
        {
          node: "ns_col2",
          element: COL,
          data: {},
          elements: [
            { node: "ns_start", element: DATE_TIME, data: { name: "starts_at", label: "Starts", required: 1, in_list_view: 1 } },
            { node: "ns_end", element: DATE_TIME, data: { name: "ends_at", label: "Ends", required_on: "status = 'Closed'" } },
          ],
        },
      ],
    },
    { node: "ns_rounds", element: FORM_TABLE, data: { name: "rounds", label: "Rounds", options: "Shift Round" } },
    { node: "ns_minutes", element: INPUT, data: { name: "total_minutes", label: "Minutes walked", format: "int", formula: "sum(rounds.minutes)" } },
    { node: "ns_phone", element: INPUT, data: { name: "post_phone", label: "Phone of the post", format: "phone", formula: "guard_post.phone", virtual: 1 } },
    { node: "ns_late", element: INPUT, data: { name: "late_rounds", label: "Long rounds", format: "int", virtual: 1 } },
  ],
});
```

**Nodes.** Every element has a `node`: an id unique in the file. Keep the ones there are; a new element gets a new one. Fields go inside `row > col` (layout in percentages), `panel` (a titled box), `tabs > tab`, or alone.

**Elements.** INPUT with `format`: data (default), email, phone, url, int, decimal, currency, percent. Others: TEXTAREA, MARKDOWN_INPUT, DATE, DATE_TIME, TIME, SELECT, RADIO_GROUP, CONNECTION, CHECKBOX, SWITCH, FORM_TABLE, FILE_INPUT, IMAGE_INPUT, COLOR_PICKER, RATING, PASSWORD. For money, `currency`; never a plain input.

**Data of a field**
- `options`: SELECT, one per line (`value` or `value:Label`), as a string. CONNECTION, the entity it points to; FORM_TABLE, the child entity of its rows.
- `required`, `unique`, `default_value`, `description`, `hidden`, `searchable`, `in_list_view` (a column of the list; in a child, of the table), `translatable`.
- `display_on` / `required_on`: a condition, `status = 'Closed' and total > 0`. A field that isn't shown isn't required.
- `parent` + `parent_filter` on a CONNECTION: only the records of what another field says (the addresses of the chosen customer).
- `write_policy`, the server's rule: `editable` (default), `create_only`, `readonly` (only server code: states, totals), `display_only` (the browser computes it), `protected`, `system`. `readonly: 1` only greys it out: a request can still write it.
- `formula`: other fields, `+ - * / %`, comparisons, `and or not`, `if() round() min() max() abs() coalesce()`, `sum(table.field)`, `count(table)`, `link.field` (one level). Computed in the form and again on every save; what a client sends is ignored. Prefer it to code. With `fetch_if_empty: 1` it only fills an empty field.
- `virtual: 1`: no column. Its value is the formula's, or the model's (see model). It can't be filtered, sorted or summed in a list, and in code a document has it only after `await doc.values()`.

**Settings of the entity**: `naming_series` ("INV-.YYYY.-.####"; without it whoever creates the record types its unique `name`), `title_fields` (what is shown instead of `name`), `search_fields`, `data_kind` (config, master or transaction: what "Clear data" empties), `is_single` (one record: settings), `read_only` (records only made by code), `is_submittable` (see workflow), `extends_entity` (see other-apps).

**A child entity** (`is_child: 1`) holds the rows of a FORM_TABLE. It has `parent_id` and `parent_document`, no controller and no form, and is read and written with its parent.

**A storage entity** (`is_storage: 1`) is only a table: no controller, form, list, grants nor links to it, and `loopar.db` refuses it by its name. Others keep their data in it, behind functions of their own that use `loopar.db.query('Its Name')`; what is asked is them, never the table. `Single`, where every `is_single` entity is kept, is one.

```ts file=shift-round/shift-round.def.ts
export default defineEntity({
  name: "Shift Round",
  module: "night",
  is_child: 1,
  doc_structure: [
    { node: "sr_pid", element: INPUT, data: { name: "parent_id", label: "Parent ID", format: "int", hidden: 1 } },
    { node: "sr_pdoc", element: INPUT, data: { name: "parent_document", label: "Parent document", hidden: 1 } },
    { node: "sr_name", element: INPUT, data: { name: "name", label: "Name", required: 1, unique: 1, hidden: 1 } },
    { node: "sr_area", element: INPUT, data: { name: "area", label: "Area", required: 1, in_list_view: 1 } },
    { node: "sr_min", element: INPUT, data: { name: "minutes", label: "Minutes", format: "int", in_list_view: 1 } },
  ],
});
```

**Every record already has** `id`, `name`, `__created_at__`, `__updated_at__`, `__created_by__`, `__deleted_at__`, `__version__`. Don't add your own.

**Renaming a field** in the file leaves its values behind in the old column: it also needs a migration (see background) and changing its name in the code. Removing one leaves its column, with its data.
