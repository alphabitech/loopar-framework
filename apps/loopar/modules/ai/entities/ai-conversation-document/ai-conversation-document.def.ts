// The entity's definition, written by the Loopar designer.
export default defineEntity({
  name: "AI Conversation Document",
  module: "AI",
  default_list_view: "List",
  is_single: 0,
  is_static: 0,
  is_virtual: 0,
  include_in_installer: 0,
  is_child: 1,
  is_builder: 0,
  enable_history: 0,
  enable_comments: 0,
  require_login_to_comment: 0,
  search_fields: "name",
  title_fields: "document",
  doc_structure: [
    { node: "aicd_pi", element: INPUT, data: { name: "parent_id", label: "Parent ID", hidden: 1, format: "int" } },
    { node: "aicd_pd", element: INPUT, data: { name: "parent_document", label: "Parent Entity", hidden: 1 } },
    {
      node: "aicd_n",
      element: INPUT,
      data: { name: "name", label: "Name", required: 1, unique: 1, hidden: 1, write_policy: "create_only", set_only_time: 1 },
    },
    {
      node: "aicd_type",
      element: INPUT,
      data: { name: "document_type", label: "Type", required: 1, in_list_view: 1, description: "Entity, App, Module, Page Builder…" },
    },
    { node: "aicd_doc", element: INPUT, data: { name: "document", label: "Document", required: 1, in_list_view: 1 } },
    {
      node: "aicd_use",
      element: SELECT,
      data: {
        name: "use",
        label: "Use",
        in_list_view: 1,
        options: `open:Open on the screen
read:Read
changed:Changed
created:Created`,
      },
    },
  ],
  resources: [],
  __ENTITY__: "Entity",
});
