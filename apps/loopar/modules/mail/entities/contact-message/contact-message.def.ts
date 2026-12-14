// The entity's definition, written by the Loopar designer.
export default defineEntity({
  name: "Contact Message",
  module: "mail",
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
      node: "lqe0ad8fh",
      element: ROW,
      data: { name: "name_and_status_container", layout: "[50,50]" },
      elements: [
        {
          node: "apw1429uj",
          element: INPUT,
          data: {
            hidden: 1,
            animation_duration: 1000,
            label: "Name",
            name: "name",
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
      node: "5fb04qh6f",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "f6nevl5xf",
          element: COL,
          data: {},
          elements: [
            {
              node: "2ed7v8lo1",
              element: INPUT,
              data: {
                animation_duration: 1000,
                label: "Sender Name",
                name: "sender_name",
                in_list_view: 1,
                searchable: 1,
              },
            },
          ],
        },
        {
          node: "f4zbdtw5i",
          element: COL,
          data: {},
          elements: [
            {
              node: "dl3bxb03v",
              element: INPUT,
              data: { name: "email", label: "Email", format: "email", required: 1, in_list_view: 1, searchable: 1 },
            },
          ],
        },
      ],
    },
    {
      node: "u419u81ng",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "x0esf9bri",
          element: COL,
          data: {},
          elements: [
            { node: "26sxe3pnc", element: INPUT, data: { name: "phone", label: "Phone" } },
          ],
        },
        {
          node: "kcyrzk7sz",
          element: COL,
          data: {},
          elements: [
            {
              node: "6vzt5wjxv",
              element: INPUT,
              data: { name: "subject", label: "Subject", required: 1, in_list_view: 1 },
            },
          ],
        },
      ],
    },
    {
      node: "roociv9u7",
      element: ROW,
      data: { layout: "[100]" },
      elements: [
        {
          node: "bwguczp5c",
          element: COL,
          data: { size: 12 },
          elements: [
            {
              node: "5rmiin814",
              element: TEXTAREA,
              data: { name: "message", label: "Message", required: 1, rows: 6 },
            },
          ],
        },
      ],
    },
    {
      node: "viz11l2gw",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "ua1bnu3s4",
          element: COL,
          data: {},
          elements: [
            {
              node: "38upbyjpd",
              element: SELECT,
              data: {
                name: "status",
                label: "Status",
                options: `New
Read
Replied
Archived
Converted
Spam`,
                default: "New",
                in_list_view: 1,
              },
            },
          ],
        },
        {
          node: "sg8wp7df9",
          element: COL,
          data: {},
          elements: [
            {
              node: "3uw1i9ekf",
              element: INPUT,
              data: { name: "source_page", label: "Source Page", read_only: 1 },
            },
          ],
        },
      ],
    },
    {
      node: "czkvirbk3",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "a86wqn7vu",
          element: COL,
          data: {},
          elements: [
            {
              node: "ijf4i7w6z",
              element: INPUT,
              data: { name: "ip_address", label: "IP Address", read_only: 1 },
            },
          ],
        },
        {
          node: "3n8jnqn0c",
          element: COL,
          data: {},
          elements: [
            {
              node: "kuxx1golg",
              element: DATE_TIME,
              data: { name: "submitted_at", label: "Submitted At", read_only: 1 },
            },
          ],
        },
      ],
    },
    {
      node: "aspam_row_1",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "aspam_col_1",
          element: COL,
          data: {},
          elements: [
            {
              node: "aspam_score_1",
              element: INPUT,
              data: { name: "spam_score", label: "Spam Score", read_only: 1, in_list_view: 1, format: "int" },
            },
            {
              node: "aspam_email_1",
              element: INPUT,
              data: { name: "normalized_email", label: "Normalized Email", read_only: 1, searchable: 1 },
            },
          ],
        },
        {
          node: "aspam_col_2",
          element: COL,
          data: {},
          elements: [
            {
              node: "aspam_reason_1",
              element: TEXTAREA,
              data: { name: "spam_reasons", label: "Spam Reasons", read_only: 1, rows: 3 },
            },
          ],
        },
      ],
    },
    {
      node: "cm_converted_row",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "cm_converted_c1",
          element: COL,
          data: {},
          elements: [
            {
              node: "cm_converted_document",
              element: INPUT,
              data: { name: "converted_document", label: "Converted to", read_only: 1, description: "What the message became (an app's lead or opportunity)." },
            },
          ],
        },
        {
          node: "cm_converted_c2",
          element: COL,
          data: {},
          elements: [
            { node: "cm_converted_name", element: INPUT, data: { name: "converted_name", label: "Record", read_only: 1 } },
          ],
        },
      ],
    },
    {
      node: "f4o0gmogp",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "otw3soti9",
          element: COL,
          data: { size: 12 },
          elements: [
            {
              node: "tszcirqaf",
              element: TEXTAREA,
              data: { name: "admin_notes", label: "Admin Notes", rows: 3 },
            },
          ],
        },
        { node: "bomy42rme", element: COL, data: {} },
      ],
    },
    {
      node: "row_input_contact_site",
      element: ROW,
      data: {},
      elements: [
        {
          node: "col_input_contact_site",
          element: COL,
          data: {},
          elements: [
            {
              node: "input_contact_site",
              element: INPUT,
              data: {
                label: "Site",
                name: "site",
                in_list_view: 1,
                searchable: 1,
                disabled: 1,
                description: "Web app (site) that received it — set by the server from the request's domain.",
              },
            },
          ],
        },
      ],
    },
  ],
  resources: [],
  __ENTITY__: "Entity",
});
