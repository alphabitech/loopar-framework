// The entity's definition, written by the Loopar designer.
export default defineEntity({
  name: "Contact Form Builder",
  build: "Contact Form",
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
              node: "cfbrow1",
              element: ROW,
              data: {},
              elements: [
                {
                  node: "cfbcol1",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "cfbname",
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
                  node: "cfbcol2",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "cfbmodule",
                      element: CONNECTION,
                      data: {
                        label: "Module",
                        name: "module",
                        required: 1,
                        in_list_view: true,
                        searchable: true,
                        options: "Module",
                      },
                    },
                    {
                      node: "cfbseries",
                      element: INPUT,
                      data: {
                        label: "Naming series",
                        name: "naming_series",
                        description: "Optional. Numbers new records automatically, e.g. CLI-.#### gives CLI-0001. Parts are separated by dots: #### is the counter, YYYY, YY, MM and DD insert the date, anything else is literal text.",
                      },
                    },
                    {
                      node: "cfbDataKind01",
                      element: SELECT,
                      data: {
                        label: "Data kind",
                        name: "data_kind",
                        id: "selectCfbDataKind01",
                        options: `config:Configuration
master:Master data
transaction:Transaction`,
                        description: "What its submissions are, for Clear data (Tenant Manager): transactions are always cleared, master data only on request; empty means never cleared.",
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
              node: "cfbdesigner",
              element: DESIGNER,
              data: {
                label: "Form Structure",
                name: "doc_structure",
                description: "Design the form's fields. The submission envelope (status, spam score, app, IP, timestamps) is added automatically as hidden columns on save.",
              },
            },
          ],
        },
      ],
    },
    {
      node: "i18n_translations",
      element: TEXTAREA,
      data: { label: "Translations", name: "translations", id: "translations_cfb", hidden: 1 },
    },
  ],
  __ENTITY__: "Builder",
});
