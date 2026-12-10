// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type TenantManager from "./tenant-manager.ts";

declare global { interface LooparDocuments { "Tenant Manager": TenantManager } }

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
                type: "VARCHAR",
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
              data: { label: "Domain", name: "domain", description: "Public hostname — routed to the core via Caddy." },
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
      data: { label: "Limits" },
      elements: [
        {
          node: "col_tenant_user_limit",
          element: COL,
          data: { label: "col_user_limit" },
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
  search_fields: "",
  title_fields: "",
  resources: [],
  __ENTITY__: "Entity",
});
