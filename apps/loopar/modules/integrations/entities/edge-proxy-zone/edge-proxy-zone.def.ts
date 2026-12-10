// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type { BaseDocument } from "loopar";

declare global { interface LooparDocuments { "Edge Proxy Zone": BaseDocument & FieldsOf<typeof import("./edge-proxy-zone.def.ts").default> } }

export default defineEntity({
  id: 82,
  name: "Edge Proxy Zone",
  module: "Integrations",
  default_list_view: "List",
  is_single: 0,
  is_static: 0,
  include_in_installer: 0,
  is_child: 0,
  is_builder: 0,
  __document_status__: "Deleted",
  doc_structure: [
    {
      element: ROW,
      node: "zone_id_row",
      data: { id: "zone_id_row", name: "zone_id_row", layout: "[50,50]" },
      imageProps: {},
      style: {},
      elements: [
        {
          element: COL,
          node: "zone_tenant_col",
          data: { id: "zone_tenant_col", name: "zone_tenant_col" },
          imageProps: {},
          style: {},
          elements: [
            {
              element: CONNECTION,
              node: "tenant_field",
              data: {
                name: "tenant",
                label: "Tenant",
                id: "tenant_field",
                options: "Tenant Manager",
                required: 1,
                in_list_view: 1,
                description: "Owning tenant for this domain.",
              },
              imageProps: {},
              style: {},
            },
          ],
        },
        {
          element: COL,
          node: "zone_domain_col",
          data: { id: "zone_domain_col", name: "zone_domain_col" },
          imageProps: {},
          style: {},
          elements: [
            {
              element: INPUT,
              node: "domain_field",
              data: {
                name: "domain",
                label: "Domain",
                id: "domain_field",
                type: "text",
                required: 1,
                unique: 1,
                in_list_view: 1,
                searchable: 1,
                placeholder: "example.com",
              },
              imageProps: {},
              style: {},
            },
          ],
        },
      ],
      className: "relative space-y-4 gap-4",
    },
    {
      element: ROW,
      node: "zone_provider_row",
      data: { id: "zone_provider_row", name: "zone_provider_row", layout: "[50,50]" },
      imageProps: {},
      style: {},
      elements: [
        {
          element: COL,
          node: "zone_provider_col",
          data: { id: "zone_provider_col", name: "zone_provider_col" },
          imageProps: {},
          style: {},
          elements: [
            {
              element: INPUT,
              node: "provider_field_z",
              data: {
                name: "provider",
                label: "Provider",
                id: "provider_field_z",
                type: "text",
                in_list_view: 1,
                read_only: 1,
                description: "Set automatically on creation. e.g., 'cloudflare'.",
              },
              imageProps: {},
              style: {},
            },
          ],
        },
        {
          element: COL,
          node: "zone_external_col",
          data: { id: "zone_external_col", name: "zone_external_col" },
          imageProps: {},
          style: {},
          elements: [
            {
              element: INPUT,
              node: "external_zone_id_field",
              data: {
                name: "external_zone_id",
                label: "External Zone ID",
                id: "external_zone_id_field",
                type: "text",
                read_only: 1,
                description: "Provider's internal ID for this domain.",
              },
              imageProps: {},
              style: {},
            },
          ],
        },
      ],
      className: "relative space-y-4 gap-4",
    },
    {
      element: ROW,
      node: "zone_status_row",
      data: { id: "zone_status_row", name: "zone_status_row", layout: "[50,50]" },
      imageProps: {},
      style: {},
      elements: [
        {
          element: COL,
          node: "zone_status_col",
          data: { id: "zone_status_col", name: "zone_status_col" },
          imageProps: {},
          style: {},
          elements: [
            {
              element: SELECT,
              node: "zone_status_field",
              data: {
                name: "status",
                label: "Status",
                id: "zone_status_field",
                options: `pending
active
error
disabled`,
                default_value: "pending",
                in_list_view: 1,
              },
              imageProps: {},
              style: {},
            },
          ],
        },
        {
          element: COL,
          node: "zone_synced_col",
          data: { name: "zone_synced_col", background_image: [], animation_duration: 1000, id: "zone_synced_col" },
          imageProps: {},
          style: {},
          elements: [
            {
              element: DATE_TIME,
              node: "last_synced_field",
              data: {
                name: "last_synced_at",
                label: "Last Synced",
                id: "last_synced_field",
                read_only: 1,
                in_list_view: 1,
              },
              imageProps: {},
              style: {},
            },
          ],
        },
      ],
      className: "relative space-y-4 gap-4",
    },
    {
      element: ROW,
      node: "zone_ns_row",
      data: { id: "zone_ns_row", name: "zone_ns_row", layout: "[100]" },
      imageProps: {},
      style: {},
      elements: [
        {
          element: COL,
          node: "zone_ns_col",
          data: { id: "zone_ns_col", name: "zone_ns_col" },
          imageProps: {},
          style: {},
          elements: [
            {
              element: TEXTAREA,
              node: "nameservers_field",
              data: {
                name: "nameservers",
                label: "Nameservers",
                id: "nameservers_field",
                read_only: 1,
                description: "Newline-separated. Tenant must set these at their domain registrar.",
              },
              imageProps: {},
              style: {},
            },
          ],
        },
      ],
      className: "relative space-y-4 gap-4",
    },
    {
      element: ROW,
      node: "zone_error_row",
      data: { id: "zone_error_row", name: "zone_error_row", layout: "[100]" },
      imageProps: {},
      style: {},
      elements: [
        {
          element: COL,
          node: "zone_error_col",
          data: { id: "zone_error_col", name: "zone_error_col" },
          imageProps: {},
          style: {},
          elements: [
            {
              element: TEXTAREA,
              node: "last_error_field",
              data: {
                name: "last_error",
                label: "Last Error",
                id: "last_error_field",
                read_only: 1,
                description: "Filled when status='error'.",
              },
              imageProps: {},
              style: {},
            },
          ],
        },
      ],
      className: "relative space-y-4 gap-4",
    },
    {
      element: ROW,
      node: "zone_overrides_row",
      data: { id: "zone_overrides_row", name: "zone_overrides_row", layout: "[50,50]" },
      imageProps: {},
      style: {},
      elements: [
        {
          element: COL,
          node: "zone_ssl_override_col",
          data: { id: "zone_ssl_override_col", name: "zone_ssl_override_col" },
          imageProps: {},
          style: {},
          elements: [
            {
              element: SELECT,
              node: "ssl_override_field",
              data: {
                name: "ssl_mode_override",
                label: "SSL Mode Override",
                id: "ssl_override_field",
                options: `
flexible
full
strict`,
                description: "Leave blank to use Cloudflare Config default.",
              },
              imageProps: {},
              style: {},
            },
          ],
        },
        {
          element: COL,
          node: "zone_protection_override_col",
          data: { id: "zone_protection_override_col", name: "zone_protection_override_col" },
          imageProps: {},
          style: {},
          elements: [
            {
              element: SELECT,
              node: "protection_override_field",
              data: {
                name: "protection_level_override",
                label: "Protection Override",
                id: "protection_override_field",
                options: `
low
medium
high
under_attack`,
                description: "Leave blank to use Cloudflare Config default.",
              },
              imageProps: {},
              style: {},
            },
          ],
        },
      ],
      className: "relative space-y-4 gap-4",
    },
    {
      element: ROW,
      node: "zone_rl_row",
      data: { id: "zone_rl_row", name: "zone_rl_row", layout: "[100]" },
      imageProps: {},
      style: {},
      elements: [
        {
          element: COL,
          node: "zone_rl_col",
          data: { id: "zone_rl_col", name: "zone_rl_col" },
          imageProps: {},
          style: {},
          elements: [
            {
              element: TEXTAREA,
              node: "rate_limit_rules_field",
              data: {
                name: "rate_limit_rules",
                label: "Rate Limit Rules (JSON)",
                id: "rate_limit_rules_field",
                description: "Array of normalized rate limit rules. Example: [{\"name\":\"login\",\"match\":{\"paths\":[\"/login\"],\"methods\":[\"POST\"]},\"threshold\":5,\"window\":\"1m\",\"action\":\"block\"}]",
              },
              imageProps: {},
              style: {},
            },
          ],
        },
      ],
      className: "relative space-y-4 gap-4",
    },
    {
      element: ROW,
      node: "name_status_row",
      data: { name: "name_and_status_container", id: "name_status_row", layout: "[50,50]", hidden: 1 },
      imageProps: {},
      style: {},
      elements: [
        {
          element: INPUT,
          node: "name_field",
          data: {
            name: "name",
            label: "Name",
            type: "text",
            id: "name_field",
            required: 1,
            unique: 1,
            in_list_view: 1,
            searchable: 1,
            hidden: 1,
            write_policy: "create_only",
          },
          imageProps: {},
          style: {},
        },
        {
          element: SELECT,
          node: "status_field",
          data: {
            name: "__document_status__",
            label: "Status",
            options: `Active
Inactive
Draft
Pending
Approved
Rejected
Archived
Deleted`,
            default_value: "Active",
            id: "status_field",
            hidden: 1,
          },
          imageProps: {},
          style: {},
        },
        {
          element: ID,
          node: "id_field",
          data: {
            name: "id",
            label: "ID",
            type: "integer",
            id: "id_field",
            required: 1,
            hidden: 1,
            in_list_view: 0,
          },
          imageProps: {},
          style: {},
        },
      ],
      className: "relative space-y-4 gap-4",
    },
  ],
  search_fields: "",
  title_fields: "",
  resources: [],
  deleted_at: "2026-05-04 09:48:14",
  __created_at__: "2026-05-04 09:48:14",
  __updated_at__: "2026-05-04 09:48:14",
  __deleted_at__: "2026-05-04 09:48:14",
  __ENTITY__: "Entity",
});
