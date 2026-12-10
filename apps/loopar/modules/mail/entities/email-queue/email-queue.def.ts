// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type EmailQueue from "./email-queue.ts";

declare global { interface LooparDocuments { "Email Queue": EmailQueue } }

export default defineEntity({
  name: "Email Queue",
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
      node: "44lermbro",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "hcwfbvkna",
          element: COL,
          data: {},
          elements: [
            {
              node: "eqf341lzl",
              element: INPUT,
              data: {
                name: "name",
                label: "Name",
                type: "VARCHAR",
                required: 1,
                unique: 1,
                in_list_view: 1,
                read_only: 1,
                searchable: 1,
                write_policy: "create_only",
              },
            },
          ],
        },
        {
          node: "833bng1ew",
          element: COL,
          data: {},
          elements: [
            {
              node: "dptqj28oa",
              element: SELECT,
              data: {
                name: "status",
                label: "Status",
                options: `Pending
Processing
Sent
Failed
Cancelled`,
                default: "Pending",
                in_list_view: 1,
              },
            },
          ],
        },
      ],
    },
    {
      node: "bypbe04rp",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "96pz1apvg",
          element: COL,
          data: {},
          elements: [
            {
              node: "llijzf0jl",
              element: INPUT,
              data: { name: "to", label: "To", type: "text", required: 1, in_list_view: 1 },
            },
          ],
        },
        {
          node: "i4ygs00q4",
          element: COL,
          data: {},
          elements: [
            {
              node: "d2bel0ecy",
              element: INPUT,
              data: { name: "subject", label: "Subject", type: "text", required: 1, in_list_view: 1 },
            },
          ],
        },
      ],
    },
    {
      node: "8nl98fz04",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "hfvqrgcw2",
          element: COL,
          data: {},
          elements: [
            { node: "1l87pl5pp", element: INPUT, data: { name: "cc", label: "CC", type: "text" } },
          ],
        },
        {
          node: "tpla7dmot",
          element: COL,
          data: {},
          elements: [
            { node: "a9o9gpja4", element: INPUT, data: { name: "bcc", label: "BCC", type: "text" } },
          ],
        },
      ],
    },
    {
      node: "ctmw3xmiu",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "qba2rtu5a",
          element: COL,
          data: {},
          elements: [
            {
              node: "n8hccdlzn",
              element: INPUT,
              data: { name: "template", label: "Template Name", type: "text" },
            },
          ],
        },
        {
          node: "635meajyv",
          element: COL,
          data: {},
          elements: [
            {
              node: "kyttd5t4o",
              element: SELECT,
              data: {
                name: "priority",
                label: "Priority",
                options: `Low
Normal
High
Urgent`,
                default: "Normal",
                in_list_view: 1,
              },
            },
          ],
        },
      ],
    },
    {
      node: "2zb6y2iad",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "ibnhu5uym",
          element: COL,
          data: { size: 12 },
          elements: [
            { node: "zlntj1c4x", element: TEXTAREA, data: { name: "html", label: "HTML Body", rows: 10 } },
          ],
        },
        {
          node: "0lpq9ecip",
          element: COL,
          data: {},
          elements: [
            {
              node: "eq_web_app",
              element: INPUT,
              data: {
                name: "web_app",
                label: "Website",
                write_policy: "display_only",
                in_list_view: 0,
                description: "Web app whose domain sends this email (multi-site). Empty: the workspace's main domain.",
              },
            },
          ],
        },
      ],
    },
    {
      node: "e0cj8mso2",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "m9jedzqmz",
          element: COL,
          data: { size: 12 },
          elements: [
            {
              node: "63m5t11u2",
              element: TEXTAREA,
              data: { name: "variables", label: "Template Variables (JSON)", rows: 4 },
            },
          ],
        },
        { node: "ibzzmhczi", element: COL, data: {} },
      ],
    },
    {
      node: "zlfdm00bq",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "cxry4v6g1",
          element: COL,
          data: {},
          elements: [
            {
              node: "x5yrjk7q2",
              element: INPUT,
              data: { name: "attempts", label: "Attempts", type: "number", read_only: 1 },
            },
          ],
        },
        {
          node: "ryz7dvf22",
          element: COL,
          data: {},
          elements: [
            {
              node: "4f6fqivfh",
              element: INPUT,
              data: { name: "max_attempts", label: "Max Attempts", type: "number", default: 3 },
            },
          ],
        },
      ],
    },
    {
      node: "t3q0e6ifv",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "b9ykmo3q4",
          element: COL,
          data: {},
          elements: [
            {
              node: "nsr32367o",
              element: DATE_TIME,
              data: { name: "scheduled_at", label: "Scheduled At", description: "Leave empty to send immediately" },
            },
          ],
        },
        {
          node: "ge6r3xkbh",
          element: COL,
          data: {},
          elements: [
            { node: "fz37n01kb", element: DATE_TIME, data: { name: "sent_at", label: "Sent At", read_only: 1 } },
          ],
        },
      ],
    },
    {
      node: "7nak4sxgg",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "gbwyphz2h",
          element: COL,
          data: {},
          elements: [
            {
              node: "dd4l79e6u",
              element: DATE_TIME,
              data: { name: "next_retry_at", label: "Next Retry At", read_only: 1 },
            },
          ],
        },
        {
          node: "a9c7r4emt",
          element: COL,
          data: {},
          elements: [
            {
              node: "9yih20fcb",
              element: INPUT,
              data: { name: "message_id", label: "Message ID", type: "text", read_only: 1 },
            },
          ],
        },
      ],
    },
    {
      node: "2ixudylcp",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "73uoi7b73",
          element: COL,
          data: { size: 12 },
          elements: [
            {
              node: "jl36izorf",
              element: TEXTAREA,
              data: { name: "error_log", label: "Error Log", rows: 4, read_only: 1 },
            },
          ],
        },
        { node: "45ttvttfp", element: COL, data: {} },
      ],
    },
    {
      node: "mdq7wd5zf",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "hkpx4pml0",
          element: COL,
          data: { size: 12 },
          elements: [
            {
              node: "ck6ph4app",
              element: TEXTAREA,
              data: {
                name: "attachments",
                label: "Attachments (JSON)",
                rows: 3,
                description: "[{\"filename\": \"file.pdf\", \"path\": \"/path/to/file\"}]",
              },
            },
          ],
        },
        { node: "v4byv7sb3", element: COL, data: {} },
      ],
    },
  ],
  resources: [],
  __ENTITY__: "Entity",
});
