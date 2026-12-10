// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type Comment from "./comment.ts";

declare global { interface LooparDocuments { "Comment": Comment } }

export default defineEntity({
  name: "Comment",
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
      node: "cmt_name",
      element: INPUT,
      data: {
        name: "name",
        label: "Name",
        type: "VARCHAR",
        required: 1,
        unique: 1,
        in_list_view: 1,
        searchable: 1,
        write_policy: "create_only",
      },
    },
    {
      node: "cmt_row1",
      element: ROW,
      data: { layout: "[40,40,20]" },
      elements: [
        {
          node: "cmt_c1",
          element: COL,
          data: {},
          elements: [
            {
              node: "cmt_doc",
              element: CONNECTION,
              data: {
                name: "document",
                label: "Document Type",
                options: "Entity",
                in_list_view: 1,
                searchable: 1,
                required: 1,
              },
            },
          ],
        },
        {
          node: "cmt_c2",
          element: COL,
          data: {},
          elements: [
            {
              node: "cmt_docname",
              element: INPUT,
              data: { name: "document_name", label: "Document Name", in_list_view: 1, searchable: 1, required: 1 },
            },
          ],
        },
        {
          node: "cmt_c3",
          element: COL,
          data: {},
          elements: [
            {
              node: "cmt_parent",
              element: INPUT,
              data: {
                name: "parent",
                label: "Parent",
                in_list_view: 1,
                searchable: 1,
                description: "Parent comment name for threaded replies; empty = root.",
              },
            },
          ],
        },
      ],
    },
    {
      node: "cmt_row2",
      element: ROW,
      data: { layout: "[33,33,33]" },
      elements: [
        {
          node: "cmt_c4",
          element: COL,
          data: {},
          elements: [
            {
              node: "cmt_user",
              element: INPUT,
              data: {
                name: "user",
                label: "User",
                in_list_view: 1,
                searchable: 1,
                description: "Authenticated commenter; empty for guests.",
              },
            },
          ],
        },
        {
          node: "cmt_c5",
          element: COL,
          data: {},
          elements: [
            {
              node: "cmt_gname",
              element: INPUT,
              data: { name: "guest_name", label: "Guest Name", searchable: 1 },
            },
          ],
        },
        {
          node: "cmt_c6",
          element: COL,
          data: {},
          elements: [
            { node: "cmt_gemail", element: INPUT, data: { name: "guest_email", label: "Guest Email" } },
          ],
        },
      ],
    },
    {
      node: "cmt_row3",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "cmt_c7",
          element: COL,
          data: {},
          elements: [
            {
              node: "cmt_when",
              element: DATE_TIME,
              data: {
                name: "created_at",
                label: "When",
                in_list_view: 1,
                description: "Timestamp set when the comment is written.",
              },
            },
          ],
        },
        {
          node: "cmt_c8",
          element: COL,
          data: {},
          elements: [
            {
              node: "cmt_status",
              element: INPUT,
              data: {
                name: "status",
                label: "Status",
                type: "integer",
                default_value: 4,
                in_list_view: 1,
                description: "Moderation state (DOC_STATUS): 4=PENDING, 5=APPROVED, 6=REJECTED.",
              },
            },
          ],
        },
      ],
    },
    {
      node: "cmt_comment",
      element: TEXTAREA,
      data: { name: "comment", label: "Comment", required: 1, in_list_view: 1, searchable: 1 },
    },
  ],
  search_fields: "document_name,user,comment",
  title_fields: "document_name",
  resources: [],
  __ENTITY__: "Entity",
});
