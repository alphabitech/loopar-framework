// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type { BaseDocument } from "loopar";

declare global { interface LooparDocuments { "Edge Proxy Config": BaseDocument & FieldsOf<typeof import("./edge-proxy-config.def.ts").default> } }

export default defineEntity({
  id: 80,
  name: "Edge Proxy Config",
  module: "Integrations",
  default_list_view: "List",
  is_single: 1,
  is_static: 0,
  include_in_installer: 0,
  is_child: 0,
  is_builder: 0,
  __document_status__: "Deleted",
  doc_structure: [
    {
      element: ROW,
      node: "ep_main_row",
      data: { id: "ep_main_row", name: "ep_main_row", layout: "[50,50]" },
      imageProps: {},
      style: {},
      elements: [
        {
          element: COL,
          node: "ep_left_col",
          data: { id: "ep_left_col", name: "ep_left_col" },
          imageProps: {},
          style: {},
          elements: [
            {
              element: SWITCH,
              node: "enabled_field",
              data: {
                name: "enabled",
                label: "Enabled",
                id: "enabled_field",
                description: "Master switch. When OFF the integration is a no-op.",
              },
              imageProps: {},
              style: {},
            },
          ],
        },
        {
          element: COL,
          node: "ep_right_col",
          data: { id: "ep_right_col", name: "ep_right_col" },
          imageProps: {},
          style: {},
          elements: [
            {
              element: SELECT,
              node: "provider_field",
              data: {
                name: "provider",
                label: "Provider",
                id: "provider_field",
                options: "cloudflare",
                description: "Active edge provider. New providers appear here as they're added to the registry.",
              },
              imageProps: {},
              style: {},
            },
          ],
        },
      ],
    },
    {
      element: ROW,
      node: "ep_notes_row",
      data: { id: "ep_notes_row", name: "ep_notes_row", layout: "[100]" },
      imageProps: {},
      style: {},
      elements: [
        {
          element: COL,
          node: "ep_notes_col",
          data: { id: "ep_notes_col", name: "ep_notes_col" },
          imageProps: {},
          style: {},
          elements: [
            {
              element: TEXTAREA,
              node: "notes_field",
              data: {
                name: "notes",
                label: "Notes",
                id: "notes_field",
                description: "Optional admin notes (e.g., 'rotated token on YYYY-MM-DD').",
              },
              imageProps: {},
              style: {},
            },
          ],
        },
      ],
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
          data: { name: "id", label: "ID", type: "integer", id: "id_field", required: 1, hidden: 1 },
          imageProps: {},
          style: {},
        },
      ],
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
