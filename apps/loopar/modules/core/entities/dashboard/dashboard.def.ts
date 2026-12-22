// The entity's definition, written by the Loopar designer.
export default defineEntity({
  name: "Dashboard",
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
  search_fields: "name,description",
  title_fields: "name",
  naming_series: "",
  resources: [],
  doc_structure: [
    {
      node: "db_r1",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "db_r1_c1",
          element: COL,
          data: {},
          elements: [
            {
              node: "db_name",
              element: INPUT,
              data: {
                name: "name",
                label: "Name",
                required: 1,
                in_list_view: 1,
                unique: 1,
                searchable: 1,
                write_policy: "create_only",
              },
            },
          ],
        },
        {
          node: "db_r1_c2",
          element: COL,
          data: {},
          elements: [
            {
              node: "db_module",
              element: CONNECTION,
              data: {
                name: "module",
                label: "Module",
                options: "Module",
                required: 1,
                in_list_view: 1,
                searchable: 1,
                description: "Its page lists the dashboard.",
              },
            },
          ],
        },
      ],
    },
    {
      node: "db_r2",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "db_r2_c1",
          element: COL,
          data: {},
          elements: [
            {
              node: "db_description",
              element: INPUT,
              data: { name: "description", label: "Description", in_list_view: 1 },
            },
          ],
        },
        {
          node: "db_r2_c2",
          element: COL,
          data: {},
          elements: [
            {
              node: "db_in_sidebar",
              element: SWITCH,
              data: { name: "in_sidebar", label: "Show in sidebar", in_list_view: 1 },
            },
          ],
        },
      ],
    },
    { node: "db_designer", element: DESIGNER, data: { name: "doc_structure", label: "Dashboard Designer" } },
  ],
  __ENTITY__: "Entity",
});
