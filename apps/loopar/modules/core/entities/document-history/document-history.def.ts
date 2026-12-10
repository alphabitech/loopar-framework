// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type DocumentHistory from "./document-history.ts";

declare global { interface LooparDocuments { "Document History": DocumentHistory } }

export default defineEntity({
  name: "Document History",
  module: "core",
  default_list_view: "Grid",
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
      node: "5o8fj9w1d7xmxu6ckc082",
      element: ROW,
      data: {
        animation_duration: 1000,
        layout: "[50,50]",
        spacing: 1,
        col_padding: "p-0",
        horizontal_alignment: "left",
        vertical_alignment: "top",
        row_height: "auto",
      },
      elements: [
        {
          node: "uos9or65d",
          element: COL,
          data: {},
          elements: [
            {
              node: "bnr8aud3i5hniirkk85q0k",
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
      ],
    },
    {
      node: "sht5r7byfcicjz4trxjds",
      element: ROW,
      data: {
        animation_duration: 1000,
        layout: "[50,50]",
        spacing: 1,
        col_padding: "p-0",
        horizontal_alignment: "left",
        vertical_alignment: "top",
        row_height: "auto",
      },
      elements: [
        {
          node: "g3lf98301dqs2c1upwu2ga",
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
        {
          node: "wa8mswdv8fay2udqik9rzq",
          element: INPUT,
          data: {
            name: "document_name",
            label: "Document Name",
            type: "text",
            in_list_view: 1,
            searchable: 1,
            required: 1,
          },
        },
      ],
    },
    {
      node: "4rjkxx0sl9fmgv99acihin",
      element: ROW,
      data: {
        animation_duration: 1000,
        layout: "[33,33,33]",
        spacing: 1,
        col_padding: "p-0",
        horizontal_alignment: "left",
        vertical_alignment: "top",
        row_height: "auto",
      },
      elements: [
        {
          node: "q3199dom3y29nd4qz9mw6",
          element: SELECT,
          data: {
            name: "action",
            label: "Action",
            options: `Created
Updated
Deleted
Restored`,
            in_list_view: 1,
            searchable: 1,
            required: 1,
          },
        },
        {
          node: "o8m9e1q3nzkmsmcxl06j8h",
          element: INPUT,
          data: { name: "user", label: "User", type: "text", in_list_view: 1, searchable: 1 },
        },
        {
          node: "1r0tyd58e0jijmg70hl08fa",
          element: DATE_TIME,
          data: {
            name: "event_at",
            label: "When",
            in_list_view: 1,
            description: "Timestamp of the event. Set by the framework when the History row is written. Older rows (pre-rename from `date`) may show NULL — that's their actual historical state.",
          },
        },
      ],
    },
    {
      node: "7sf0jcxt2isjngx3ocsrp",
      element: TEXTAREA,
      data: {
        name: "diff",
        label: "Diff",
        description: "JSON {field:{before,after}} populated on action='Updated'. Empty for other actions.",
      },
    },
    {
      node: "amamfarvuye2r90pjh8j",
      element: TEXTAREA,
      data: {
        name: "metadata",
        label: "Metadata",
        description: "Optional JSON bag for extras (IP, user-agent, source app, etc.).",
      },
    },
  ],
  search_fields: "document_name,user",
  title_fields: "document_name",
  resources: [],
  __ENTITY__: "Entity",
});
