// The entity's definition, written by the Loopar designer.
export default defineEntity({
  name: "AI Conversation",
  module: "AI",
  default_list_view: "List",
  data_kind: "transaction",
  is_single: 0,
  is_static: 0,
  is_virtual: 0,
  read_only: 1,
  include_in_installer: 0,
  is_child: 0,
  is_builder: 0,
  enable_history: 0,
  enable_comments: 0,
  require_login_to_comment: 0,
  search_fields: "title",
  title_fields: "title",
  doc_structure: [
    {
      node: "aic_name",
      element: INPUT,
      data: { name: "name", label: "Name", required: 1, unique: 1, hidden: 1, write_policy: "create_only", set_only_time: 1 },
    },
    {
      node: "aic_row",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "aic_col1",
          element: COL,
          data: {},
          elements: [
            {
              node: "aic_title",
              element: INPUT,
              data: { name: "title", label: "Title", required: 1, in_list_view: 1, list_order: 1, searchable: 1 },
            },
          ],
        },
        {
          node: "aic_col2",
          element: COL,
          data: {},
          elements: [
            {
              node: "aic_user",
              element: CONNECTION,
              data: { name: "owner_user", label: "User", options: "User", required: 1, in_list_view: 1, searchable: 1 },
            },
            {
              node: "aic_model",
              element: CONNECTION,
              data: { name: "ai_model", label: "AI Model", options: "AI Model", in_list_view: 1 },
            },
          ],
        },
      ],
    },
    {
      node: "aic_documents",
      element: FORM_TABLE,
      data: { name: "documents", label: "Documents", options: "AI Conversation Document" },
    },
    {
      node: "aic_kind",
      element: SELECT,
      data: { name: "kind", label: "Kind", options: "build:Build\nhelp:Reports and help", default_value: "build", in_list_view: 1 },
    },
    // Its group: an entity or page, a module, an app or a report (ai/conversations.ts).
    { node: "aic_about_type", element: INPUT, data: { name: "about_type", label: "About (type)", hidden: 1 } },
    { node: "aic_about", element: INPUT, data: { name: "about", label: "About", in_list_view: 1, searchable: 1 } },
    // Who answers (ai/agents.ts); empty, the one for everybody.
    { node: "aic_agent", element: INPUT, data: { name: "agent", label: "Agent", hidden: 1 } },
    // ISO, with its zone: the same instant whatever the database makes of its own dates.
    { node: "aic_last", element: INPUT, data: { name: "last_at", label: "Last message", hidden: 1 } },
    {
      node: "aic_messages",
      element: TEXTAREA,
      data: { name: "messages", label: "Messages", format: "longtext", hidden: 1 },
    },
  ],
  resources: [],
  __ENTITY__: "Entity",
});
