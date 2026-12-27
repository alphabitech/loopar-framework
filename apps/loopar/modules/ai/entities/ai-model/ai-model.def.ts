// The entity's definition, written by the Loopar designer.
export default defineEntity({
  name: "AI Model",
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
      node: "row1_el984941124069",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "61fnqs9s3",
          element: COL,
          data: {},
          elements: [
            {
              node: "input6_el383912493429",
              element: INPUT,
              data: {
                label: "Name",
                name: "name",
                required: 1,
                unique: 1,
                in_list_view: 1,
                searchable: 1,
                write_policy: "create_only",
              },
            },
            {
              node: "select5_el152508250409",
              element: CONNECTION,
              data: {
                label: "Ai Provider",
                name: "ai_provider",
                in_list_view: 1,
                searchable: 1,
                options: "AI Provider",
              },
            },
          ],
        },
        {
          node: "be0f6wclf",
          element: COL,
          data: {},
          elements: [
            {
              node: "input_model_id",
              element: INPUT,
              data: {
                label: "Model ID",
                name: "model_id",
                in_list_view: 1,
                placeholder: "deepseek-chat, gpt-5.1... (empty = use Name)",
              },
            },
          ],
        },
      ],
    },
    {
      node: "aim_prices",
      element: ROW,
      data: { layout: "[33.33,33.33,33.33]" },
      elements: [
        {
          node: "aim_price1",
          element: COL,
          data: {},
          elements: [
            { node: "aim_in", element: INPUT, data: { name: "input_price", label: "Price of what is sent", format: "decimal", description: "USD per million tokens. For the cost in AI Comparison." } },
          ],
        },
        {
          node: "aim_price2",
          element: COL,
          data: {},
          elements: [
            { node: "aim_out", element: INPUT, data: { name: "output_price", label: "Price of what it answers", format: "decimal", description: "USD per million tokens." } },
          ],
        },
        {
          node: "aim_price3",
          element: COL,
          data: {},
          elements: [
            { node: "aim_cached", element: INPUT, data: { name: "cached_price", label: "Price of what it had read", format: "decimal", description: "USD per million tokens sent again (cache). Empty: as the rest." } },
          ],
        },
      ],
    },
    {
      node: "form_table1_el157243471796",
      element: FORM_TABLE,
      data: {
        label: "Attributes",
        name: "attributes",
        id: "form_table2_el342285525391",
        options: "AI Attribute",
      },
    },
  ],
  resources: [],
  __ENTITY__: "Entity",
});
