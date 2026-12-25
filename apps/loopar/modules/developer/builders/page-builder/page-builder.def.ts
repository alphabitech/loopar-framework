// The entity's definition, written by the Loopar designer.
export default defineEntity({
  name: "Page Builder",
  build: "Page",
  module: "developer",
  include_in_installer: 1,
  enabled_history: 1,
  enable_comments: 1,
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
              node: "c69rh4w5r",
              element: ROW,
              data: { name: "name_and_status_container", hidden: 1, layout: "[50,50]" },
              elements: [
                { node: "2uc3bp97v", element: COL, data: {} },
                { node: "4k3chxkty", element: COL, data: {} },
              ],
            },
            {
              node: "row1_el1784383324",
              element: ROW,
              data: { layout: "[50,50]" },
              elements: [
                {
                  node: "col1_el90244034952",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "ucs5yyg05",
                      element: INPUT,
                      data: {
                        name: "name",
                        label: "Name",
                        required: 1,
                        in_list_view: 1,
                        unique: 1,
                        searchable: 1,
                        id: "input4_el533178825617",
                        write_policy: "create_only",
                      },
                    },
                  ],
                },
                {
                  node: "col3_el35677175386",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "select4_el622893655320",
                      element: CONNECTION,
                      data: {
                        label: "Module",
                        name: "module",
                        id: "select8_el54008044",
                        required: 1,
                        in_list_view: 1,
                        searchable: 1,
                        options: "Module",
                      },
                    },
                    {
                      node: "switch2_el475973796737",
                      element: SWITCH,
                      data: { animation_duration: 1000, label: "Enable history", name: "enable_history" },
                    },
                    {
                      node: "switch4_el328124192706",
                      element: SWITCH,
                      data: { animation_duration: 1000, label: "Enable comments", name: "enable_comments" },
                    },
                    {
                      node: "pb_share_accept",
                      element: INPUT,
                      data: {
                        label: "Receives shares",
                        name: "share_accept",
                        description: "Kiosk pages: the file types it receives from the phone's Share menu once installed (e.g. image/*). Empty: none.",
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
              node: "designer2_el1229499977434",
              element: DESIGNER,
              data: { label: "Page Builder", name: "doc_structure", id: "designer3_el566733536467" },
            },
          ],
        },
      ],
    },
    {
      node: "pb_translations",
      element: TEXTAREA,
      data: { label: "Translations", name: "translations", id: "translations_pb", hidden: 1 },
    },
    { node: "pb_seo", element: TEXTAREA, data: { label: "SEO", name: "seo", id: "seo_pb", hidden: 1 } },
  ],
  __ENTITY__: "Builder",
});
