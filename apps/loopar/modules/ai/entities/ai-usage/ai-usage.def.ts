// The entity's definition, written by the Loopar designer.
export default defineEntity({
  name: "AI Usage",
  module: "AI",
  default_list_view: "List",
  data_kind: "transaction",
  is_single: 0,
  is_static: 0,
  is_virtual: 0,
  read_only: 1,
  include_in_installer: 0,
  is_child: 0,
  is_builder: 0,
  enable_history: 0,
  enable_comments: 0,
  require_login_to_comment: 0,
  search_fields: "owner_user",
  title_fields: "name",
  doc_structure: [
    // Its person, day and kind: one record of each.
    { node: "aiu_name", element: INPUT, data: { name: "name", label: "Name", required: 1, unique: 1, hidden: 1, write_policy: "create_only" } },
    {
      node: "aiu_row",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "aiu_col1",
          element: COL,
          data: {},
          elements: [
            { node: "aiu_user", element: CONNECTION, data: { name: "owner_user", label: "User", options: "User", in_list_view: 1, searchable: 1 } },
            { node: "aiu_day", element: DATE, data: { name: "day", label: "Day", in_list_view: 1, searchable: 1 } },
            { node: "aiu_kind", element: SELECT, data: { name: "kind", label: "Kind", options: "build:Build\nhelp:Reports and help", in_list_view: 1, searchable: 1 } },
          ],
        },
        {
          node: "aiu_col2",
          element: COL,
          data: {},
          elements: [
            { node: "aiu_questions", element: INPUT, data: { name: "questions", label: "Questions", format: "int", in_list_view: 1 } },
            { node: "aiu_in", element: INPUT, data: { name: "input_tokens", label: "Tokens sent", format: "long_int", in_list_view: 1 } },
            { node: "aiu_out", element: INPUT, data: { name: "output_tokens", label: "Tokens received", format: "long_int", in_list_view: 1 } },
          ],
        },
      ],
    },
  ],
  resources: [],
  __ENTITY__: "Entity",
});
