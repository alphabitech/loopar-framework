// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type ConnectedDocument from "./connected-document.ts";

declare global { interface LooparDocuments { "Connected Document": ConnectedDocument } }

export default defineEntity({
  name: "Connected Document",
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
  doc_structure: [
    {
      node: "50w22rfk7",
      element: ROW,
      data: { name: "name_and_status_container" },
      elements: [
        {
          node: "bn9fvk34v",
          element: INPUT,
          data: {
            name: "name",
            label: "Name",
            required: 1,
            type: "VARCHAR",
            in_list_view: 1,
            unique: 1,
            searchable: 1,
            write_policy: "create_only",
          },
        },
      ],
    },
    {
      node: "hqcnsfbq0",
      element: ROW,
      data: { name: "row1_el219619539050", id: "row1_el219619539050" },
      elements: [
        {
          node: "w42jtbusc",
          element: COL,
          data: { name: "col1_el122573439489", id: "col1_el122573439489" },
          elements: [
            {
              node: "phmy3x19t",
              element: CONNECTION,
              data: { label: "From", name: "from_document", options: "Document", in_list_view: 1, searchable: 1 },
            },
          ],
        },
        {
          node: "0w3n51z8z",
          element: COL,
          data: { name: "col2_el309562694934", id: "col2_el309562694934" },
          elements: [
            { node: "o1k94oyiw", element: INPUT, data: { label: "From ID", name: "from_id", in_list_view: 1 } },
            {
              node: "cybb73un1",
              element: INPUT,
              data: {
                label: "From Name",
                name: "from_name",
                in_list_view: 1,
                searchable: 1,
                id: "input3_el1163577952410",
              },
            },
          ],
        },
      ],
    },
    {
      node: "ogfyle3w0",
      element: ROW,
      data: { name: "row2_el406126584835", id: "row2_el406126584835" },
      elements: [
        {
          node: "swjczbceu",
          element: COL,
          data: { name: "col3_el54233028243", id: "col3_el54233028243" },
          elements: [
            {
              node: "e01yui28s",
              element: CONNECTION,
              data: { label: "To", name: "to_document", options: "Document", in_list_view: 1, searchable: 1 },
            },
          ],
        },
        {
          node: "oxgxbtwh6",
          element: COL,
          data: { name: "col4_el899373541555", id: "col4_el899373541555" },
          elements: [
            { node: "812jcmfe8", element: INPUT, data: { label: "To ID", name: "to_id" } },
            {
              node: "4be29myc7",
              element: INPUT,
              data: { label: "To Name", name: "to_name", in_list_view: 1, searchable: 1, id: "input4_el1386078280798" },
            },
          ],
        },
      ],
    },
  ],
  resources: [],
  __ENTITY__: "Entity",
});
