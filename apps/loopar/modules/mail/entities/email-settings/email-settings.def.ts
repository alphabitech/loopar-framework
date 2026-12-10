// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type EmailSettings from "./email-settings.ts";

declare global { interface LooparDocuments { "Email Settings": EmailSettings } }

export default defineEntity({
  name: "Email Settings",
  module: "mail",
  default_list_view: "List",
  is_single: 1,
  is_static: 0,
  is_virtual: 0,
  read_only: 0,
  include_in_installer: 0,
  installer_insert_only: 0,
  is_child: 0,
  is_builder: 0,
  enable_history: 0,
  is_submittable: 0,
  enable_comments: 0,
  require_login_to_comment: 0,
  doc_structure: [
    {
      node: "8af52jwa8",
      element: TABS,
      data: { label: "Settings", animation_duration: 1000 },
      elements: [
        {
          node: "w6rcqm8id",
          element: TAB,
          data: { name: "server_tab", label: "Server" },
          elements: [
            {
              node: "lkkxen7km",
              element: ROW,
              data: { layout: "[50,50]" },
              elements: [
                {
                  node: "rzs41puhw",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "un3gbz08t",
                      element: INPUT,
                      data: {
                        name: "host",
                        label: "SMTP Host",
                        type: "text",
                        placeholder: "smtp.gmail.com",
                        description: "Empty: this workspace sends with the mail inherited from the control plane (Email Connect), as noreply@<its domain>.",
                      },
                    },
                  ],
                },
                {
                  node: "g0q6pehpe",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "b5q8ed2p5",
                      element: INPUT,
                      data: { name: "port", label: "Port", type: "number", default: 587 },
                    },
                  ],
                },
              ],
            },
            {
              node: "njk9fd75s",
              element: ROW,
              data: { layout: "[50,50]" },
              elements: [
                {
                  node: "5yha9hmtd",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "nco025zbe",
                      element: SELECT,
                      data: {
                        name: "encryption",
                        label: "Encryption",
                        options: `None
TLS
SSL`,
                        default: "TLS",
                      },
                    },
                  ],
                },
                {
                  node: "oeoufkstn",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "drsj73nig",
                      element: SWITCH,
                      data: { name: "secure", label: "Use SSL Direct", description: "Enable for port 465" },
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
          node: "swvvhr8sv",
          element: TAB,
          data: { name: "auth_tab", label: "Authentication" },
          elements: [
            {
              node: "i9h3a9mad",
              element: ROW,
              data: { layout: "[50,50]" },
              elements: [
                {
                  node: "s1688u78p",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "ktdu5ska7",
                      element: SWITCH,
                      data: { name: "auth_enabled", label: "Requires Authentication", default: 1 },
                    },
                  ],
                },
                { node: "o8vxnlqvg", element: COL, data: {} },
              ],
            },
            {
              node: "sme6obmq2",
              element: ROW,
              data: { layout: "[50,50]" },
              elements: [
                {
                  node: "vf5mjl2hk",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "bnznrluov",
                      element: INPUT,
                      data: { name: "user", label: "Username / Email", type: "text", placeholder: "user@domain.com" },
                    },
                  ],
                },
                {
                  node: "k7543393g",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "yvo72wpog",
                      element: PASSWORD,
                      data: { name: "password", label: "Password / App Password" },
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
          node: "v2ujsashb",
          element: TAB,
          data: { name: "sender_tab", label: "Sender" },
          elements: [
            {
              node: "3isjs7wh9",
              element: ROW,
              data: { layout: "[50,50]" },
              elements: [
                {
                  node: "iqxqtqpgl",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "kpnok72sl",
                      element: INPUT,
                      data: {
                        name: "from_name",
                        label: "Sender Name",
                        type: "text",
                        placeholder: "My Application",
                        description: "Display name of every email. Also used with the inherited mail; empty there = the Company name.",
                      },
                    },
                  ],
                },
                {
                  node: "900c2wtub",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "input53_el822517622112",
                      element: INPUT,
                      data: {
                        animation_duration: 1000,
                        id: "notification_email",
                        label: "Notification Email",
                        name: "notification_email",
                        format: "email",
                      },
                    },
                    {
                      node: "rp1v1ceot",
                      element: INPUT,
                      data: {
                        name: "from_email",
                        label: "Sender Email",
                        format: "email",
                        placeholder: "noreply@domain.com",
                        description: "Required when an SMTP Host is set.",
                      },
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
          node: "lxvucj1rn",
          element: TAB,
          data: { name: "advanced_tab", label: "Advanced" },
          elements: [
            {
              node: "chaejf0ih",
              element: ROW,
              data: { layout: "[50,50]" },
              elements: [
                {
                  node: "7l5lv8zvq",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "6v1ml3jba",
                      element: INPUT,
                      data: { name: "timeout", label: "Timeout (ms)", type: "number", default: 5000 },
                    },
                  ],
                },
                {
                  node: "u122rxepm",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "gspqn5qha",
                      element: INPUT,
                      data: { name: "max_connections", label: "Max Connections", type: "number", default: 5 },
                    },
                  ],
                },
              ],
            },
            {
              node: "j1845uelj",
              element: ROW,
              data: { layout: "[50,50]" },
              elements: [
                {
                  node: "ijbfsbwgi",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "0udbzsp56",
                      element: INPUT,
                      data: { name: "rate_limit", label: "Emails per Second", type: "number", default: 10 },
                    },
                  ],
                },
                {
                  node: "gif2o2qxn",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "7awnjunws",
                      element: SWITCH,
                      data: { name: "debug", label: "Debug Mode", description: "Log SMTP transactions" },
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
    {
      node: "row1_el482299101344",
      element: ROW,
      data: {
        layout: "[33,33,33]",
        gap: 1,
        col_padding: "p-0",
        vertical_alignment: "top",
        stack_on: "md",
        reverse_on_mobile: false,
        row_height: "auto",
      },
      elements: [
        {
          node: "row1_el482299101344_c0",
          element: COL,
          data: {},
          elements: [
            {
              node: "button1_el815365565971",
              element: BUTTON,
              data: {
                label: "Test Connection",
                animation_duration: 1000,
                action: "testConnection",
                variant: "destructive",
              },
            },
          ],
        },
        {
          node: "row1_el482299101344_c1",
          element: COL,
          data: {},
          elements: [
            {
              node: "button_send_test_email",
              element: BUTTON,
              data: { label: "Send Test Email", action: "sendTestEmail", variant: "secondary" },
            },
          ],
        },
        {
          node: "row1_el482299101344_c2",
          element: COL,
          data: {},
          elements: [
            {
              node: "button_use_inherited_mail",
              element: BUTTON,
              data: { label: "Use inherited mail", action: "useInheritedMail", variant: "outline" },
            },
          ],
        },
      ],
    },
  ],
  search_fields: "",
  title_fields: "",
  naming_series: "",
  resources: [],
  __version__: 51,
  __ENTITY__: "Entity",
});
