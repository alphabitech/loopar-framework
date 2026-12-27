// The entity's definition, written by the Loopar designer.
export default defineEntity({
  name: "AI Provider",
  module: "AI",
  default_list_view: "List",
  is_single: 0,
  is_static: 0,
  is_virtual: 0,
  include_in_installer: 0,
  is_child: 0,
  is_builder: 0,
  enable_history: 0,
  enable_comments: 0,
  require_login_to_comment: 0,
  doc_structure: [
    {
      node: "row1_el48842131172",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "aklji4w2x",
          element: COL,
          data: {},
          elements: [
            {
              node: "input4_el51875600270",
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
            {
              node: "input_base_url",
              element: INPUT,
              data: { label: "Base URL", name: "base_url", in_list_view: 1 },
            },
          ],
        },
        {
          node: "7afr6w379",
          element: COL,
          data: {},
          elements: [
            {
              node: "password1_el349547879",
              element: PASSWORD,
              data: { label: "API Key", name: "api_key", required: 1 },
            },
          ],
        },
      ],
    },
    // Records of their own, that others point at: shown and added here, once the provider is saved.
    {
      node: "aip_models",
      element: RELATED_LIST,
      data: { label: "Models", entity: "AI Model", link_field: "ai_provider", fields: "model_id, input_price, output_price", limit: 50, empty_message: "No models yet." },
    },
  ],
  resources: [],
  __ENTITY__: "Entity",
});
