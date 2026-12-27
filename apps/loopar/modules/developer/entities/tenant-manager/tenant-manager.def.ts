// The entity's definition, written by the Loopar designer.
export default defineEntity({
  name: "Tenant Manager",
  module: "developer",
  default_list_view: "List",
  is_single: 0,
  is_static: 0,
  is_virtual: 1,
  include_in_installer: 0,
  is_child: 0,
  is_builder: 0,
  enable_history: 0,
  enable_comments: 0,
  require_login_to_comment: 0,
  doc_structure: [
    {
      node: "tenant_tabs",
      element: TABS,
      data: {},
      elements: [
        {
          node: "tenant_tab_general",
          element: TAB,
          data: { label: "General", droppable: true },
          elements: [
            {
              node: "row_tenant",
              element: ROW,
              data: { layout: "[50,50]" },
              elements: [
                {
                  node: "col_name",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "input13_el696871353272",
                      element: INPUT,
                      data: {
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
                  node: "col_domain",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "input6_el174092094776",
                      element: INPUT,
                      data: { label: "Domain", name: "domain", description: "Public hostname — served by the core, with an automatic HTTPS certificate." },
                    },
                  ],
                },
              ],
            },
            {
              node: "row_tenant_control",
              element: ROW,
              data: {},
              elements: [
                {
                  node: "col_tenant_control",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "switch_tenant_control_plane",
                      element: SWITCH,
                      data: {
                        label: "Control plane",
                        name: "control_plane",
                        description: "Lets this tenant operate every other tenant (Tenant Manager, provisioning). Control-plane tenants can't be reset or deleted. A tenant can't revoke its own, and the last one can't be revoked.",
                      },
                    },
                    {
                      node: "switch_tenant_template_host",
                      element: SWITCH,
                      data: {
                        label: "Template host",
                        name: "template_host",
                        description: "Website templates install here as they are (the demos tenant): each demo is the template itself, served on its own domain, and updates with it. Other tenants only get copies of a template.",
                      },
                    },
                  ],
                },
              ],
            },
            {
              node: "row_tenant_limits",
              element: ROW,
              data: { layout: "[50,50]" },
              elements: [
                {
                  node: "col_tenant_user_limit",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "input_tenant_user_limit",
                      element: INPUT,
                      data: {
                        label: "User limit",
                        name: "user_limit",
                        format: "int",
                        description: "Active desk users this workspace may have. Empty: no limit. Web (portal) users never count; going over never disables anyone, it only stops new users.",
                      },
                    },
                  ],
                },
                {
                  node: "col_tenant_storage_limit",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "input_tenant_storage_limit",
                      element: INPUT,
                      data: {
                        label: "Storage limit (GB)",
                        name: "storage_limit",
                        format: "int",
                        description: "Space for the files this workspace uploads to this server or to the storage lent to it. Empty: no limit. Its database, thumbnails and files in a storage of its own don't count; going over never deletes anything, it only stops new files.",
                      },
                    },
                  ],
                },
              ],
            },
            {
              node: "row_tenant_storage",
              element: ROW,
              data: { layout: "[50,50]" },
              elements: [
                {
                  node: "col_tenant_lend_storage",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "switch_tenant_lend_storage",
                      element: SWITCH,
                      data: {
                        label: "Lend my S3 Storage",
                        name: "lend_storage",
                        description: "New public files go to the S3 Storage configured in this control plane, in a folder only for this workspace. It never sees the keys. Private files stay on this server.",
                      },
                    },
                  ],
                },
                {
                  node: "col_tenant_storage_used",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "input_tenant_storage_used",
                      element: INPUT,
                      data: {
                        label: "Files",
                        name: "storage_used",
                        write_policy: "display_only",
                      },
                    },
                  ],
                },
              ],
            },
            {
              node: "row_tenant_ai",
              element: ROW,
              data: { layout: "[50,50]" },
              elements: [
                {
                  node: "col_tenant_ai_limit",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "input_tenant_ai_limit",
                      element: INPUT,
                      data: {
                        label: "AI included per month (USD)",
                        name: "ai_limit",
                        format: "decimal",
                        description: "What its reports and help may cost each month with the model of this control plane (AI settings). It sees the share used, never the money. Empty: none.",
                      },
                    },
                  ],
                },
                {
                  node: "col_tenant_ai_used",
                  element: COL,
                  data: {},
                  elements: [
                    { node: "input_tenant_ai_used", element: INPUT, data: { label: "AI used", name: "ai_used", write_policy: "display_only" } },
                  ],
                },
              ],
            },
            {
              node: "row_tenant_managed",
              element: ROW,
              data: { layout: "[50,50]" },
              elements: [
                {
                  node: "col_tenant_managed_by",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "input_tenant_managed_by",
                      element: INPUT,
                      data: {
                        label: "Managed by",
                        name: "managed_by",
                        description: "Who runs this workspace for its owner. Its desk shows it, and its apps can't be uninstalled from here. Empty: it runs itself.",
                      },
                    },
                  ],
                },
                {
                  node: "col_tenant_managed_by_url",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "input_tenant_managed_by_url",
                      element: INPUT,
                      data: {
                        label: "Managed by: link",
                        name: "managed_by_url",
                        description: "Where its owner reaches them (https://\u2026). Optional.",
                      },
                    },
                  ],
                },
              ],
            },
            {
              node: "row_tenant_mail",
              element: ROW,
              data: { layout: "[50,50]" },
              elements: [
                {
                  node: "col_tenant_notify",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "input_tenant_notification_email",
                      element: INPUT,
                      data: {
                        label: "Notification email",
                        name: "notification_email",
                        description: "Where this workspace's contact forms and notices arrive when it sends with the mail inherited from the control plane. Empty: info@<domain>. Use your own address while testing, then clear it.",
                      },
                    },
                  ],
                },
                {
                  node: "col_tenant_senders",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "textarea_tenant_email_senders",
                      element: TEXTAREA,
                      data: {
                        label: "Email senders",
                        name: "email_senders",
                        write_policy: "display_only",
                        description: "Domains that send with credentials from Email Connect (Mail Domain, control app). Passwords are never shown.",
                      },
                    },
                  ],
                },
              ],
            },
            {
              node: "row_tenant_sites",
              element: ROW,
              data: {},
              elements: [
                {
                  node: "col_tenant_sites",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "textarea_tenant_sites",
                      element: TEXTAREA,
                      data: {
                        label: "Websites",
                        name: "sites",
                        description: "Extra domains served by this tenant, one per line as \"domain = web app\" (e.g. alfra.dev = alfra). Each renders that app; locally also at <domain>.localhost (e.g. alfra.dev.localhost). The app must be installed in this tenant. The Domain above keeps the System Settings web app.",
                      },
                    },
                  ],
                },
              ],
            },
            {
              node: "row_tenant_redirects",
              element: ROW,
              data: {},
              elements: [
                {
                  node: "col_tenant_redirects",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "textarea_tenant_redirects",
                      element: TEXTAREA,
                      data: {
                        label: "Redirects",
                        name: "redirects",
                        description: "Permanent (308) redirects on the Domain above, answered by the proxy — one per line as \"/path/* = https://target\" (e.g. /portal/* = https://app.example.com). The original path and query are appended to the target.",
                      },
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
          node: "tenant_tab_apps",
          element: TAB,
          data: { label: "Apps", droppable: true },
          elements: [
            {
              node: "tenant_slot_apps",
              element: SLOT,
              data: { label: "Apps", name: "apps" },
            },
          ],
        },
      ],
    },
  ],
  search_fields: "",
  title_fields: "",
  resources: [],
  __ENTITY__: "Entity",
});
