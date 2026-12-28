// The entity's definition, written by the Loopar designer.
export default defineEntity({
  name: "AI Agent",
  module: "AI",
  default_list_view: "List",
  data_kind: "config",
  is_single: 0,
  is_static: 0,
  is_virtual: 0,
  include_in_installer: 0,
  is_child: 0,
  is_builder: 0,
  enable_history: 1,
  enable_comments: 0,
  require_login_to_comment: 0,
  search_fields: "description",
  doc_structure: [
    {
      node: "aiag_row1",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "aiag_col1",
          element: COL,
          data: {},
          elements: [
            { node: "aiag_name", element: INPUT, data: { name: "name", label: "Name", required: 1, unique: 1, in_list_view: 1, searchable: 1, list_order: 1, description: "How people see it when they choose who answers." } },
            { node: "aiag_description", element: INPUT, data: { name: "description", label: "What it is for", in_list_view: 1, list_order: 2, format: "text", description: "One sentence, for the person who chooses it." } },
          ],
        },
        {
          node: "aiag_col2",
          element: COL,
          data: {},
          elements: [
            { node: "aiag_model", element: CONNECTION, data: { name: "ai_model", label: "Model", options: "AI Model", in_list_view: 1, list_order: 4, description: "Empty: the one of the site. Its provider receives what people write to this agent." } },
            { node: "aiag_disabled", element: SWITCH, data: { name: "disabled", label: "Not offered", in_list_view: 1, list_order: 5 } },
          ],
        },
      ],
    },
    { node: "aiag_slot_base", element: SLOT, data: { name: "base", label: "Based on" } },
    { node: "aiag_kind", element: SELECT, data: { name: "kind", label: "Where", options: "help:Reports and help\nbuild:Build", default_value: "help", in_list_view: 1, searchable: 1, list_order: 3, hidden: 1 } },
    { node: "aiag_based_on", element: INPUT, data: { name: "based_on", label: "Based on", hidden: 1 } },
    { node: "aiag_instructions", element: TEXTAREA, data: { name: "instructions", label: "Instructions", format: "longtext", rows: 8, description: "How it works, in your words: what it looks at first, how it writes, what your business does its own way. They are sent to the AI provider with every question: no passwords nor people's private data." } },
    { node: "aiag_slot_skills", element: SLOT, data: { name: "abilities", label: "What it knows and can prepare" } },
    { node: "aiag_all_skills", element: CHECKBOX, data: { name: "all_skills", label: "Everything", default_value: 1, hidden: 1 } },
    { node: "aiag_skills", element: TEXTAREA, data: { name: "skills", label: "What it may use", format: "longtext", hidden: 1 } },
    { node: "aiag_roles", element: TEXTAREA, data: { name: "roles", label: "Roles", format: "longtext", hidden: 1 } },
  ],
  resources: [],
  __ENTITY__: "Entity",
});
