// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type SignatureRequest from "./signature-request.ts";

declare global { interface LooparDocuments { "Signature Request": SignatureRequest } }

export default defineEntity({
  name: "Signature Request",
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
      node: "sgr_1",
      element: ROW,
      data: { name: "name_and_status_container" },
      elements: [
        {
          node: "sgr_2",
          element: INPUT,
          data: {
            name: "name",
            label: "Request",
            type: "VARCHAR",
            required: 1,
            unique: 1,
            in_list_view: 1,
            searchable: 1,
            write_policy: "create_only",
          },
        },
      ],
    },
    {
      node: "sgr_5",
      element: ROW,
      data: { layout: "[70,30]" },
      elements: [
        {
          node: "sgr_6",
          element: COL,
          data: {},
          elements: [
            {
              node: "sgr_3",
              element: INPUT,
              data: {
                name: "title",
                label: "Document title",
                in_list_view: 1,
                searchable: 1,
                write_policy: "display_only",
              },
            },
          ],
        },
        {
          node: "sgr_7",
          element: COL,
          data: {},
          elements: [
            {
              node: "sgr_4",
              element: SELECT,
              data: {
                name: "status",
                label: "Status",
                options: `Pending
Signed
Declined
Expired
Revoked`,
                default: "Pending",
                in_list_view: 1,
                write_policy: "display_only",
              },
            },
            {
              node: "sgr_4b",
              element: SELECT,
              data: {
                name: "purpose",
                label: "Purpose",
                options: `Signature
Approval`,
                default: "Signature",
                in_list_view: 1,
                write_policy: "display_only",
                description: "Signature: a contract the signer commits to. Approval: a go-ahead on a document whose own terms say what it means.",
              },
            },
          ],
        },
      ],
    },
    {
      node: "sgr_11",
      element: ROW,
      data: { layout: "[25,25,25,25]" },
      elements: [
        {
          node: "sgr_90",
          element: COL,
          data: {},
          elements: [
            {
              node: "sgr_91",
              element: INPUT,
              data: { name: "sender", label: "Sender", write_policy: "display_only" },
            },
          ],
        },
        {
          node: "sgr_12",
          element: COL,
          data: {},
          elements: [
            {
              node: "sgr_8",
              element: INPUT,
              data: { name: "document", label: "Entity", in_list_view: 1, write_policy: "display_only" },
            },
          ],
        },
        {
          node: "sgr_13",
          element: COL,
          data: {},
          elements: [
            {
              node: "sgr_9",
              element: INPUT,
              data: {
                name: "document_name",
                label: "Record",
                in_list_view: 1,
                searchable: 1,
                write_policy: "display_only",
              },
            },
          ],
        },
        {
          node: "sgr_14",
          element: COL,
          data: {},
          elements: [
            {
              node: "sgr_10",
              element: DATE_TIME,
              data: { name: "expires_at", label: "Link expires", write_policy: "display_only" },
            },
          ],
        },
      ],
    },
    {
      node: "sgr_20",
      element: PANEL,
      data: {
        label: "Signer",
        title: "Signer",
        variant: "solid",
        rounded: "lg",
        padding: "lg",
        bg_color: "card",
        bg_opacity: "100",
        border_color: "border",
        border_opacity: "100",
        border_width: "1",
        glow_color: "none",
        backdrop_blur: false,
        hoverable: false,
        focusable: false,
      },
      elements: [
        {
          node: "sgr_17",
          element: ROW,
          data: { layout: "[50,50]" },
          elements: [
            {
              node: "sgr_18",
              element: COL,
              data: {},
              elements: [
                {
                  node: "sgr_15",
                  element: INPUT,
                  data: { name: "signer_name", label: "Name", in_list_view: 1, searchable: 1, write_policy: "display_only" },
                },
              ],
            },
            {
              node: "sgr_19",
              element: COL,
              data: {},
              elements: [
                {
                  node: "sgr_16",
                  element: INPUT,
                  data: { name: "signer_email", label: "Email", format: "email", write_policy: "display_only" },
                },
              ],
            },
          ],
        },
      ],
    },
    {
      node: "sgr_42",
      element: PANEL,
      data: {
        label: "Evidence",
        title: "Evidence",
        variant: "solid",
        rounded: "lg",
        padding: "lg",
        bg_color: "card",
        bg_opacity: "100",
        border_color: "border",
        border_opacity: "100",
        border_width: "1",
        glow_color: "none",
        backdrop_blur: false,
        hoverable: false,
        focusable: false,
      },
      elements: [
        {
          node: "sgr_24",
          element: ROW,
          data: { layout: "[33,33,33]" },
          elements: [
            {
              node: "sgr_25",
              element: COL,
              data: {},
              elements: [
                {
                  node: "sgr_21",
                  element: DATE_TIME,
                  data: { name: "sent_at", label: "Sent", write_policy: "display_only" },
                },
              ],
            },
            {
              node: "sgr_26",
              element: COL,
              data: {},
              elements: [
                {
                  node: "sgr_22",
                  element: DATE_TIME,
                  data: { name: "viewed_at", label: "First viewed", write_policy: "display_only" },
                },
              ],
            },
            {
              node: "sgr_27",
              element: COL,
              data: {},
              elements: [
                {
                  node: "sgr_23",
                  element: DATE_TIME,
                  data: { name: "signed_at", label: "Signed / declined", write_policy: "display_only" },
                },
              ],
            },
          ],
        },
        {
          node: "sgr_30",
          element: ROW,
          data: { layout: "[50,50]" },
          elements: [
            {
              node: "sgr_31",
              element: COL,
              data: {},
              elements: [
                {
                  node: "sgr_28",
                  element: INPUT,
                  data: { name: "signed_name", label: "Typed name", write_policy: "display_only" },
                },
              ],
            },
            {
              node: "sgr_32",
              element: COL,
              data: {},
              elements: [
                {
                  node: "sgr_29",
                  element: INPUT,
                  data: { name: "signed_title", label: "Title", write_policy: "display_only" },
                },
              ],
            },
          ],
        },
        {
          node: "sgr_35",
          element: ROW,
          data: { layout: "[30,70]" },
          elements: [
            {
              node: "sgr_36",
              element: COL,
              data: {},
              elements: [
                {
                  node: "sgr_33",
                  element: INPUT,
                  data: { name: "ip_address", label: "IP address", write_policy: "display_only" },
                },
              ],
            },
            {
              node: "sgr_37",
              element: COL,
              data: {},
              elements: [
                {
                  node: "sgr_34",
                  element: INPUT,
                  data: { name: "user_agent", label: "Browser", write_policy: "display_only" },
                },
              ],
            },
          ],
        },
        {
          node: "sgr_39",
          element: ROW,
          data: { layout: "[100]" },
          elements: [
            {
              node: "sgr_40",
              element: COL,
              data: {},
              elements: [
                {
                  node: "sgr_38",
                  element: INPUT,
                  data: {
                    name: "content_hash",
                    label: "Document SHA-256",
                    description: "Hash of the exact document shown to the signer.",
                    write_policy: "display_only",
                  },
                },
                {
                  node: "sgr_38b",
                  element: TEXTAREA,
                  data: {
                    name: "consent_text",
                    label: "Accepted statement",
                    description: "The statement the signer accepted.",
                    write_policy: "display_only",
                  },
                },
              ],
            },
          ],
        },
        {
          node: "sgr_41",
          element: TEXTAREA,
          data: { name: "decline_reason", label: "Decline reason", write_policy: "display_only" },
        },
      ],
    },
    { node: "sgr_43", element: INPUT, data: { name: "token_hash", label: "Token hash", hidden: 1 } },
    { node: "sgr_44", element: TEXTAREA, data: { name: "content_html", label: "Document", hidden: 1 } },
    {
      node: "sgr_44b",
      element: TEXTAREA,
      data: { name: "content_data", label: "Print snapshot", hidden: 1 },
    },
    {
      node: "sgr_46",
      element: PANEL,
      data: {
        label: "Document",
        title: "Document",
        variant: "solid",
        rounded: "lg",
        padding: "lg",
        bg_color: "card",
        bg_opacity: "100",
        border_color: "border",
        border_opacity: "100",
        border_width: "1",
        glow_color: "none",
        backdrop_blur: false,
        hoverable: false,
        focusable: false,
      },
      elements: [
        { node: "sgr_45", element: SLOT, data: { name: "preview", label: "Preview" } },
      ],
    },
  ],
  search_fields: "name,title,document_name,signer_name,signer_email",
  title_fields: "title",
  naming_series: "SIG-.YYYY.-.#####",
  resources: [],
  __ENTITY__: "Entity",
});
