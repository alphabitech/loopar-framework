// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type FormSubmission from "./form-submission.ts";

declare global { interface LooparDocuments { "Form Submission": FormSubmission } }

export default defineEntity({
  name: "Form Submission",
  module: "Web",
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
      node: "fs_name_container",
      element: ROW,
      data: { name: "name_and_status_container", layout: "[50,50]" },
      elements: [
        {
          node: "fs_name",
          element: INPUT,
          data: {
            label: "Name",
            name: "name",
            required: 1,
            unique: 1,
            in_list_view: 1,
            searchable: 1,
            hidden: 1,
            type: "VARCHAR",
            write_policy: "create_only",
          },
        },
      ],
    },
    {
      node: "fs_row_src",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "fs_col_a",
          element: COL,
          data: {},
          elements: [
            {
              node: "fs_form_label",
              element: INPUT,
              data: { name: "form_label", label: "Form", type: "text", read_only: 1, in_list_view: 1, searchable: 1 },
            },
            {
              node: "fs_form_page",
              element: INPUT,
              data: {
                name: "form_page",
                label: "Source Page",
                type: "text",
                read_only: 1,
                in_list_view: 1,
                searchable: 1,
              },
            },
          ],
        },
        {
          node: "fs_col_b",
          element: COL,
          data: {},
          elements: [
            {
              node: "fs_status",
              element: SELECT,
              data: {
                name: "status",
                label: "Status",
                options: `New
Read
Archived
Spam`,
                default: "New",
                in_list_view: 1,
              },
            },
            {
              node: "fs_form_node",
              element: INPUT,
              data: { name: "form_node", label: "Form Node", type: "text", read_only: 1, hidden: 1 },
            },
          ],
        },
      ],
    },
    {
      node: "fs_row_payload",
      element: ROW,
      data: { layout: "[100]" },
      elements: [
        {
          node: "fs_col_p",
          element: COL,
          data: { size: 12 },
          elements: [
            {
              node: "fs_payload",
              element: TEXTAREA,
              data: { name: "payload", label: "Payload (JSON)", read_only: 1, rows: 8 },
            },
          ],
        },
      ],
    },
    {
      node: "fs_row_meta",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "fs_col_m1",
          element: COL,
          data: {},
          elements: [
            {
              node: "fs_ip",
              element: INPUT,
              data: { name: "ip_address", label: "IP Address", type: "text", read_only: 1 },
            },
            {
              node: "fs_spam_score",
              element: INPUT,
              data: { name: "spam_score", label: "Spam Score", type: "number", read_only: 1 },
            },
          ],
        },
        {
          node: "fs_col_m2",
          element: COL,
          data: {},
          elements: [
            {
              node: "fs_submitted",
              element: DATE_TIME,
              data: { name: "submitted_at", label: "Submitted At", read_only: 1 },
            },
            {
              node: "fs_spam_reasons",
              element: INPUT,
              data: { name: "spam_reasons", label: "Spam Reasons", type: "text", read_only: 1 },
            },
          ],
        },
      ],
    },
  ],
  resources: [],
  __ENTITY__: "Entity",
});
