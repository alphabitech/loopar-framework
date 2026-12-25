// The entity's definition, written by the Loopar designer.
export default defineEntity({
  name: "Dashboard Builder",
  build: "Dashboard",
  module: "developer",
  include_in_installer: 1,
  enabled_history: 0,
  enable_comments: 0,
  doc_structure: [
    {
      node: "document_tabs",
      element: TABS,
      data: { name: "document_tabs" },
      elements: [
        {
          node: "definition_tab",
          element: TAB,
          data: { name: "definition_tab", label: "Definition" },
          elements: [
            {
              node: "dpb_row_1",
              element: ROW,
              data: {},
              elements: [
                {
                  node: "dpb_col_1a",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "dpb_name",
                      element: INPUT,
                      data: {
                        label: "Name",
                        name: "name",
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
                  node: "dpb_col_1b",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "dpb_module",
                      element: CONNECTION,
                      data: { label: "Module", name: "module", options: "Module", required: 1, in_list_view: 1, searchable: 1 },
                    },
                  ],
                },
              ],
            },
            {
              node: "dpb_row_2",
              element: ROW,
              data: {},
              elements: [
                {
                  node: "dpb_col_2a",
                  element: COL,
                  data: {},
                  elements: [
                    { node: "dpb_icon", element: ICON_INPUT, data: { label: "Icon", name: "icon" } },
                  ],
                },
                {
                  node: "dpb_col_2b",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "dpb_home",
                      element: SWITCH,
                      data: {
                        label: "App home",
                        name: "is_home",
                        in_list_view: 1,
                        description: "The page the app opens from the desk sidebar. One per app.",
                      },
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
          node: "designer_tab",
          element: TAB,
          data: { name: "designer_tab", label: "Designer", keep_mounted: 1 },
          elements: [
            {
              node: "dpb_designer",
              element: DESIGNER,
              data: { label: "Dashboard Designer", name: "doc_structure" },
            },
          ],
        },
      ],
    },
    {
      node: "i18n_translations",
      element: TEXTAREA,
      data: { label: "Translations", name: "translations", id: "textarea_i18n_translations", hidden: 1 },
    },
  ],
  __ENTITY__: "Builder",
});
