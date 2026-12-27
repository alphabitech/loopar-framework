// The entity's definition, written by the Loopar designer.
export default defineEntity({
  name: "Data Report",
  module: "core",
  default_list_view: "List",
  is_single: 0,
  is_static: 0,
  is_virtual: 0,
  include_in_installer: 0,
  is_child: 0,
  is_builder: 0,
  enable_history: 1,
  enable_comments: 0,
  require_login_to_comment: 0,
  search_fields: "title,description,entity",
  title_fields: "title",
  doc_structure: [
    {
      node: "drp_name",
      element: INPUT,
      data: { name: "name", label: "Name", required: 1, unique: 1, hidden: 1, write_policy: "create_only", set_only_time: 1 },
    },
    {
      node: "drp_row",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "drp_col1",
          element: COL,
          data: {},
          elements: [
            { node: "drp_title", element: INPUT, data: { name: "title", label: "Title", required: 1, in_list_view: 1, list_order: 1, searchable: 1 } },
          ],
        },
        {
          node: "drp_col2",
          element: COL,
          data: {},
          elements: [
            { node: "drp_entity", element: INPUT, data: { name: "entity", label: "About", in_list_view: 1, read_only: 1, searchable: 1, description: "The records it reads." } },
          ],
        },
      ],
    },
    { node: "drp_description", element: TEXTAREA, data: { name: "description", label: "Description", in_list_view: 1 } },
    {
      node: "drp_definition",
      element: TEXTAREA,
      data: {
        name: "definition",
        label: "Definition",
        format: "longtext",
        required: 1,
        rows: 16,
        description: "What it asks for, as JSON: entity, filters, period, groups, values, sort, limit and chart. The assistant writes it from your words.",
      },
    },
  ],
  resources: [],
  __ENTITY__: "Entity",
});
