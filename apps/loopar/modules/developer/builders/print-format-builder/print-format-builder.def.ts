// The entity's definition, written by the Loopar designer.
export default defineEntity({
  name: "Print Format Builder",
  build: "Print Format",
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
              node: "pfb_row_1",
              element: ROW,
              data: {},
              elements: [
                {
                  node: "pfb_col_1a",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "pfb_name",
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
                  node: "pfb_col_1b",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "pfb_module",
                      element: CONNECTION,
                      data: { label: "Module", name: "module", options: "Module", required: 1, in_list_view: 1, searchable: 1 },
                    },
                  ],
                },
              ],
            },
            {
              node: "pfb_row_2",
              element: ROW,
              data: {},
              elements: [
                {
                  node: "pfb_col_2a",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "pfb_for_entity",
                      element: CONNECTION,
                      data: {
                        label: "Entity to print",
                        name: "for_entity",
                        options: "Entity",
                        required: 1,
                        in_list_view: 1,
                        searchable: 1,
                        description: "Records of this entity print with this format.",
                      },
                    },
                    {
                      node: "pfb_load_entity",
                      element: BUTTON,
                      data: {
                        name: "load_entity",
                        label: "Load entity",
                        action: "loadEntity",
                        variant: "secondary",
                        description: "Drop the entity's form layout into the designer as print elements.",
                        disabled: 1,
                      },
                    },
                  ],
                },
                {
                  node: "pfb_col_2b",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "pfb_letterhead",
                      element: CONNECTION,
                      data: {
                        label: "Letterhead",
                        name: "letterhead",
                        options: "Letterhead",
                        description: "Empty = the default letterhead.",
                      },
                    },
                  ],
                },
              ],
            },
            {
              node: "pfb_row_3",
              element: ROW,
              data: {},
              elements: [
                {
                  node: "pfb_col_3a",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "pfb_paper",
                      element: SELECT,
                      data: {
                        label: "Paper size",
                        name: "paper_size",
                        options: `
Letter
Legal
A4
Receipt 80mm
Receipt 58mm`,
                        description: "Empty = the size the user picks.",
                      },
                    },
                  ],
                },
                {
                  node: "pfb_col_3b",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "pfb_orientation",
                      element: SELECT,
                      data: {
                        label: "Orientation",
                        name: "orientation",
                        options: `
Portrait
Landscape`,
                      },
                    },
                  ],
                },
                {
                  node: "pfb_col_3c",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "pfb_default",
                      element: SWITCH,
                      data: { label: "Default for the entity", name: "is_default", in_list_view: 1 },
                    },
                    { node: "pfb_disabled", element: SWITCH, data: { label: "Disabled", name: "disabled" } },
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
              node: "pfb_designer",
              element: DESIGNER,
              data: { label: "Print Designer", name: "doc_structure" },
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
