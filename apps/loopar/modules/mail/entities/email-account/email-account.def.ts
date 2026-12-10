// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type EmailAccount from "./email-account.ts";

declare global { interface LooparDocuments { "Email Account": EmailAccount } }

export default defineEntity({
  name: "Email Account",
  module: "mail",
  default_list_view: "List",
  is_single: 0,
  is_static: 0,
  is_virtual: 0,
  include_in_installer: 0,
  is_child: 0,
  is_builder: 0,
  enable_history: 1,
  enable_comments: 0,
  require_login_to_comment: 0,
  search_fields: "name",
  title_fields: "name",
  naming_series: "",
  resources: [],
  __ENTITY__: "Entity",
  doc_structure: [
    {
      node: "eac_06",
      element: PANEL,
      data: {
        label: "Website",
        title: "Website",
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
          node: "eac_03",
          element: ROW,
          data: { layout: "[50,50]" },
          elements: [
            {
              node: "eac_04",
              element: COL,
              data: {},
              elements: [
                {
                  node: "eac_01",
                  element: CONNECTION,
                  data: {
                    name: "web_app",
                    label: "Website (web app)",
                    options: "App",
                    required: 1,
                    in_list_view: 1,
                    searchable: 1,
                    description: "Mail sent while serving this app's website domain uses this account. Everything else keeps using Email Settings.",
                  },
                },
              ],
            },
            {
              node: "eac_05",
              element: COL,
              data: {},
              elements: [
                {
                  node: "eac_02",
                  element: SWITCH,
                  data: { name: "enabled", label: "Enabled", default_value: 1, in_list_view: 1 },
                },
              ],
            },
          ],
        },
      ],
    },
    {
      node: "eac_17",
      element: PANEL,
      data: {
        label: "Sender",
        title: "Sender",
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
          node: "eac_09",
          element: ROW,
          data: { layout: "[50,50]" },
          elements: [
            {
              node: "eac_10",
              element: COL,
              data: {},
              elements: [
                {
                  node: "eac_07",
                  element: INPUT,
                  data: {
                    name: "name",
                    label: "Sender email",
                    type: "VARCHAR",
                    format: "email",
                    required: 1,
                    unique: 1,
                    in_list_view: 1,
                    searchable: 1,
                    description: "The From address, e.g. hello@yoursite.com. With Migadu it must be the mailbox itself (or one of its identities/aliases).",
                    write_policy: "create_only",
                  },
                },
              ],
            },
            {
              node: "eac_11",
              element: COL,
              data: {},
              elements: [
                {
                  node: "eac_08",
                  element: INPUT,
                  data: { name: "from_name", label: "Sender name", placeholder: "Your site" },
                },
              ],
            },
          ],
        },
        {
          node: "eac_14",
          element: ROW,
          data: { layout: "[50,50]" },
          elements: [
            {
              node: "eac_15",
              element: COL,
              data: {},
              elements: [
                {
                  node: "eac_12",
                  element: INPUT,
                  data: {
                    name: "notification_email",
                    label: "Notification email",
                    format: "email",
                    description: "Where this site's contact forms are delivered. Empty: Email Settings' notification email.",
                  },
                },
              ],
            },
            {
              node: "eac_16",
              element: COL,
              data: {},
              elements: [
                {
                  node: "eac_13",
                  element: INPUT,
                  data: {
                    name: "reply_to",
                    label: "Reply-to",
                    format: "email",
                    description: "Optional. Contact forms always reply to the visitor.",
                  },
                },
              ],
            },
          ],
        },
      ],
    },
    {
      node: "eac_23",
      element: PANEL,
      data: {
        label: "Login",
        title: "Login",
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
          node: "eac_20",
          element: ROW,
          data: { layout: "[50,50]" },
          elements: [
            {
              node: "eac_21",
              element: COL,
              data: {},
              elements: [
                {
                  node: "eac_18",
                  element: INPUT,
                  data: { name: "user", label: "Username", placeholder: "Same as the sender email" },
                },
              ],
            },
            {
              node: "eac_22",
              element: COL,
              data: {},
              elements: [
                { node: "eac_19", element: PASSWORD, data: { name: "password", label: "Password", required: 1 } },
              ],
            },
          ],
        },
      ],
    },
    {
      node: "eac_34",
      element: PANEL,
      data: {
        label: "Server (optional)",
        title: "Server (optional)",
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
          node: "eac_27",
          element: ROW,
          data: { layout: "[33,33,33]" },
          elements: [
            {
              node: "eac_28",
              element: COL,
              data: {},
              elements: [
                {
                  node: "eac_24",
                  element: INPUT,
                  data: {
                    name: "host",
                    label: "SMTP host",
                    placeholder: "Email Settings' host",
                    description: "Leave the server empty to use the one in Email Settings (e.g. smtp.migadu.com).",
                  },
                },
              ],
            },
            {
              node: "eac_29",
              element: COL,
              data: {},
              elements: [
                {
                  node: "eac_25",
                  element: INPUT,
                  data: { name: "port", label: "Port", type: "number", placeholder: "465" },
                },
              ],
            },
            {
              node: "eac_30",
              element: COL,
              data: {},
              elements: [
                {
                  node: "eac_26",
                  element: SWITCH,
                  data: {
                    name: "secure",
                    label: "Use SSL direct",
                    description: "On for port 465. Only used when a host is set here.",
                  },
                },
              ],
            },
          ],
        },
        {
          node: "eac_32",
          element: ROW,
          data: { layout: "[100]" },
          elements: [
            {
              node: "eac_33",
              element: COL,
              data: {},
              elements: [
                {
                  node: "eac_31",
                  element: BUTTON,
                  data: { label: "Test connection", action: "testConnection", variant: "secondary" },
                },
              ],
            },
          ],
        },
      ],
    },
  ],
});
