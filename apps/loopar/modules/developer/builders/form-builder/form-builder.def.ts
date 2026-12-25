// The entity's definition, written by the Loopar designer.
export default defineEntity({
  name: "Form Builder",
  build: "Form",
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
              node: "row1_el216908378128",
              element: ROW,
              data: {},
              elements: [
                {
                  node: "col1_el989184298689",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "input45_el442267296571",
                      element: INPUT,
                      data: {
                        label: "Name",
                        name: "name",
                        required: 1,
                        in_list_view: 1,
                        unique: 1,
                        searchable: 1,
                        id: "input9_el27995433452",
                        write_policy: "create_only",
                      },
                    },
                  ],
                },
                {
                  node: "col3_el351029029178",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "select44_el727354779373",
                      element: CONNECTION,
                      data: {
                        label: "Module",
                        name: "module",
                        id: "select18_el50553202942",
                        required: 1,
                        in_list_view: true,
                        searchable: true,
                        options: "Module",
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
              node: "designer11_el1140212860257",
              element: DESIGNER,
              data: { label: "Form Structure", name: "doc_structure", id: "designer8_el266475675650" },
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
