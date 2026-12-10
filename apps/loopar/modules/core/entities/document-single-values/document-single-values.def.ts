// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type DocumentSingleValues from "./document-single-values.ts";

declare global { interface LooparDocuments { "Document Single Values": DocumentSingleValues } }

export default defineEntity({
  name: "Document Single Values",
  module: "core",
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
  __builder__: "",
  doc_structure: [
    {
      node: "yw9fxbupf",
      element: ROW,
      data: { name: "name_and_status_container", layout: "[50,50]" },
      elements: [
        { node: "acpfv66px", element: COL, data: {} },
      ],
    },
    {
      node: "oluuyvdpn",
      element: INPUT,
      data: {
        label: "Name",
        name: "name",
        type: "VARCHAR",
        required: 1,
        unique: 1,
        in_list_view: 1,
        id: "input66_el675020497208",
        searchable: 1,
        write_policy: "create_only",
      },
    },
    {
      node: "vdez14aeb",
      element: INPUT,
      data: { label: "Document", name: "document", id: "input67_el29783882368" },
    },
    {
      node: "k8lfws498",
      element: INPUT,
      data: { label: "Field", name: "field", id: "input68_el151624253799" },
    },
    { node: "textarea1_el610449692078", element: TEXTAREA, data: { label: "Value", name: "value" } },
    {
      node: "date_time2_el1102884850192",
      element: DATE_TIME,
      data: { label: "Created At", name: "createdAt" },
    },
    {
      node: "date_time44_el556563576533",
      element: DATE_TIME,
      data: { label: "Updated At", name: "updatedAt" },
    },
  ],
  search_fields: "",
  title_fields: "",
  resources: [],
  __ENTITY__: "Entity",
});
