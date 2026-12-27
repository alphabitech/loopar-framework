// The entity's definition, written by the Loopar designer.
export default defineEntity({
  name: "AI",
  module: "AI",
  default_list_view: "List",
  is_single: 1,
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
      node: "input_ai_name",
      element: INPUT,
      data: {
        label: "Name",
        name: "name",
        required: 1,
        unique: 1,
        in_list_view: 1,
        searchable: 1,
        hidden: 1,
        write_policy: "create_only",
      },
    },
    {
      node: "row_ai_settings",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "col_ai_1",
          element: COL,
          data: {},
          elements: [
            {
              node: "select_ai_model",
              element: CONNECTION,
              data: { label: "Model for building", name: "ai_model", options: "AI Model", description: "Who proposes entities, pages and code: a capable one. It also translates." },
            },
          ],
        },
        {
          node: "col_ai_2",
          element: COL,
          data: {},
          elements: [
            {
              node: "ai_help_model",
              element: CONNECTION,
              data: {
                name: "help_model",
                label: "Model for reports and help",
                options: "AI Model",
                description: "Who answers the people who aren't developers: a quick and cheap one is usually enough. Empty: the model for building. On a control plane it is also the AI its plans include: it needs its prices.",
              },
            },
            {
              node: "ai_daily_questions",
              element: INPUT,
              data: {
                name: "daily_questions",
                label: "Questions a day",
                format: "int",
                default_value: 30,
                description: "How many each person can ask about reports and help. 0: as many as they want.",
              },
            },
          ],
        },
      ],
    },
  ],
  resources: [],
  __ENTITY__: "Entity",
});
