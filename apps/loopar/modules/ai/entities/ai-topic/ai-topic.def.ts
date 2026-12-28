// The entity's definition, written by the Loopar designer.
export default defineEntity({
  name: "AI Topic",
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
      node: "aitp_row1",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "aitp_col1",
          element: COL,
          data: {},
          elements: [
            { node: "aitp_name", element: INPUT, data: { name: "name", label: "Name", required: 1, unique: 1, in_list_view: 1, searchable: 1, list_order: 1, placeholder: "Credit policy" } },
            { node: "aitp_used_in", element: SELECT, data: { name: "used_in", label: "For", options: "help:Reports and help\nbuild:Build\nboth:Both", default_value: "help", in_list_view: 1, searchable: 1, list_order: 3 } },
          ],
        },
        {
          node: "aitp_col2",
          element: COL,
          data: {},
          elements: [
            { node: "aitp_slot", element: SLOT, data: { name: "completes", label: "Completes" } },
            { node: "aitp_adds_to", element: INPUT, data: { name: "adds_to", label: "Completes", hidden: 1 } },
            { node: "aitp_only", element: SWITCH, data: { name: "only_named", label: "Only for the agents that have it chosen" } },
            { node: "aitp_disabled", element: SWITCH, data: { name: "disabled", label: "Not used", in_list_view: 1, list_order: 4 } },
          ],
        },
      ],
    },
    { node: "aitp_description", element: INPUT, data: { name: "description", label: "When it is needed", format: "text", in_list_view: 1, list_order: 2, description: "In the words people use: \"how many days of credit, who can have it, what to do when somebody pays late\". It is all the assistant knows of it until it is asked." } },
    { node: "aitp_content", element: TEXTAREA, data: { name: "content", label: "What to know", format: "longtext", required: 1, rows: 14, description: "As you would explain it to somebody new. It is sent to the AI provider when it is needed, and anybody who asks may be told: no passwords nor people's private data." } },
  ],
  resources: [],
  __ENTITY__: "Entity",
});
