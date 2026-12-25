// The entity's definition, written by the Loopar designer.
export default defineEntity({
  name: "View Builder",
  build: "View",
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
              node: "row1_el802800936513",
              element: ROW,
              data: {},
              elements: [
                {
                  node: "col3_el74104322929",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "select40_el206646013929",
                      element: SELECT,
                      data: {
                        label: "Module",
                        name: "module",
                        id: "select9_el163666166544",
                        required: 1,
                        in_list_view: 1,
                        searchable: 1,
                      },
                    },
                  ],
                },
                { node: "col7_el94536324139", element: COL, data: {} },
              ],
            },
            {
              node: "i6ot0ni65",
              element: ROW,
              data: {},
              elements: [
                {
                  node: "bth434bs0",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "5ezhe3hkx",
                      element: INPUT,
                      data: {
                        label: "Name",
                        name: "name",
                        required: 1,
                        in_list_view: 1,
                        unique: 1,
                        searchable: 1,
                        id: "input5_el45523885163",
                        write_policy: "create_only",
                      },
                    },
                  ],
                },
                {
                  node: "v59f34u6t",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "h3m1use6o",
                      element: CONNECTION,
                      data: {
                        label: "Entity",
                        name: "entity",
                        id: "select10_el143729861963",
                        required: 1,
                        in_list_view: 1,
                        searchable: 1,
                        options: "Entity",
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
              node: "1gbtw9vbj",
              element: DESIGNER,
              data: { label: "View Designer", name: "doc_structure", id: "designer4_el171269310658" },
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
