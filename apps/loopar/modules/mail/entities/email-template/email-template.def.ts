// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type EmailTemplate from "./email-template.ts";

declare global { interface LooparDocuments { "Email Template": EmailTemplate } }

export default defineEntity({
  name: "Email Template",
  module: "mail",
  default_list_view: "List",
  is_single: 0,
  is_static: 0,
  is_virtual: 0,
  include_in_installer: 1,
  is_child: 0,
  is_builder: 0,
  enable_history: 0,
  enable_comments: 0,
  require_login_to_comment: 0,
  doc_structure: [
    {
      node: "5wr233t1h",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "yr61ivzl8",
          element: COL,
          data: {},
          elements: [
            {
              node: "4xcc849c4",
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
          ],
        },
        {
          node: "zouk4s5jt",
          element: COL,
          data: {},
          elements: [
            {
              node: "select9_el53438085728",
              element: CONNECTION,
              data: {
                animation_duration: 1000,
                label: "App",
                name: "select9_el53438085728",
                required: 1,
                options: "App",
              },
            },
          ],
        },
      ],
    },
    {
      node: "row1_el366158743302",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "wofqbrchy",
          element: COL,
          data: {},
          elements: [
            {
              node: "7juzdbzer",
              element: INPUT,
              data: {
                name: "subject",
                label: "Subject",
                type: "text",
                required: 1,
                description: "Supports variables: {{variable_name}}",
              },
            },
          ],
        },
        {
          node: "75kc4swhg",
          element: COL,
          data: {},
          elements: [
            {
              node: "rppymdpjr",
              element: INPUT,
              data: { name: "description", label: "Description", type: "text" },
            },
          ],
        },
      ],
    },
    {
      node: "bub52jp8q",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "lngyda71x",
          element: COL,
          data: {},
          elements: [
            { node: "656kadyle", element: SWITCH, data: { name: "enabled", label: "Enabled", default: 1 } },
          ],
        },
        { node: "xyu3pgp89", element: COL, data: {} },
      ],
    },
    {
      node: "j7xbyddci",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "nzm15a8js",
          element: COL,
          data: { size: 12 },
          elements: [
            {
              node: "jjznrwnkc",
              element: TEXTAREA,
              data: {
                name: "body",
                label: "Email Body (HTML)",
                required: 1,
                rows: 15,
                description: "Use {{variable_name}} for dynamic content",
              },
            },
          ],
        },
        { node: "su68vw0lg", element: COL, data: {} },
      ],
    },
    {
      node: "59cvzs3bu",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "38gbrnomu",
          element: COL,
          data: { size: 12 },
          elements: [
            {
              node: "yacx1r3ra",
              element: TEXTAREA,
              data: {
                name: "available_variables",
                label: "Available Variables",
                rows: 3,
                description: "Document variables for reference (comma separated)",
              },
            },
          ],
        },
        { node: "pewyz97qi", element: COL, data: {} },
      ],
    },
  ],
  resources: [],
  __ENTITY__: "Entity",
});
