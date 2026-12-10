// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type SystemSettings from "./system-settings.ts";

declare global { interface LooparDocuments { "System Settings": SystemSettings } }

export default defineEntity({
  name: "System Settings",
  module: "settings",
  default_list_view: "List",
  is_single: 1,
  is_static: 0,
  is_virtual: 0,
  include_in_installer: 0,
  is_child: 0,
  is_builder: 0,
  enable_history: 0,
  enable_comments: 0,
  require_login_to_comment: 0,
  __builder__: "",
  doc_structure: [
    {
      node: "ss_links",
      element: DIV,
      data: {
        display: "flex",
        direction: "row",
        wrap: 1,
        gap: 2,
        align: "center",
        class: "mb-4 space-y-0 gap-2",
      },
      elements: [
        {
          node: "ss_link_company",
          element: LINK,
          data: {
            label: "Company",
            to: "Company/update",
            _target: "_modal",
            variant: "outline",
            size: "sm",
            icon: "Building2",
            icon_position: "start",
          },
        },
        {
          node: "ss_link_email",
          element: LINK,
          data: {
            label: "Email",
            to: "Email Settings/update",
            _target: "_modal",
            variant: "outline",
            size: "sm",
            icon: "Mail",
            icon_position: "start",
          },
        },
        {
          node: "ss_link_backups",
          element: LINK,
          data: {
            label: "Backups",
            to: "Backup Settings/update",
            _target: "_modal",
            variant: "outline",
            size: "sm",
            icon: "DatabaseBackup",
            icon_position: "start",
          },
        },
        {
          node: "ss_link_integrations",
          element: LINK,
          data: {
            label: "Integrations",
            to: "/desk/Integrations",
            _target: "_self",
            variant: "outline",
            size: "sm",
            icon: "Blocks",
            icon_position: "start",
          },
        },
      ],
    },
    {
      node: "tabs1_el496393237344",
      element: TABS,
      data: {},
      elements: [
        {
          node: "tab_general",
          element: TAB,
          data: { label: "General", droppable: true },
          elements: [
            {
              node: "ss_pnl_website",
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
                  node: "ss_row_website",
                  element: ROW,
                  data: { layout: "[50,50]" },
                  elements: [
                    {
                      node: "ss_row_website_c0",
                      element: COL,
                      data: {},
                      elements: [
                        {
                          node: "select9_el620985014722",
                          element: CONNECTION,
                          data: {
                            label: "Active Web App",
                            name: "active_web_app",
                            id: "select10_el615012540227",
                            description: "The app whose website this workspace shows (footer, copyright, menu and styles come from it). Empty: the first installed app with a website.",
                            options: "App",
                          },
                        },
                      ],
                    },
                    { node: "ss_row_website_c1", element: COL, data: {}, elements: [] },
                  ],
                },
              ],
            },
            {
              node: "ss_pnl_files",
              element: PANEL,
              data: {
                label: "Files",
                title: "Files",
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
                  node: "ss_row_storage",
                  element: ROW,
                  data: { layout: "[50,50]" },
                  elements: [
                    {
                      node: "ss_row_storage_c0",
                      element: COL,
                      data: {},
                      elements: [
                        {
                          node: "select_active_storage",
                          element: SELECT,
                          data: {
                            animation_duration: 1000,
                            label: "Active Storage",
                            name: "active_storage",
                            description: "Storage provider used for new uploads. Each option is a framework-provided storage Single (configure its credentials in its own page). Leave empty to use the local filesystem.",
                            options: `Local
Cloudinary`,
                          },
                        },
                      ],
                    },
                    { node: "ss_row_storage_c1", element: COL, data: {}, elements: [] },
                  ],
                },
                {
                  node: "ss_row_files",
                  element: ROW,
                  data: { layout: "[50,50]" },
                  elements: [
                    {
                      node: "ss_row_files_c0",
                      element: COL,
                      data: {},
                      elements: [
                        {
                          node: "ss_max_upload_mb",
                          element: INPUT,
                          data: {
                            name: "max_upload_mb",
                            label: "Maximum file size (MB)",
                            format: "int",
                            default_value: 50,
                            description: "Largest file a user may upload. The server never accepts more than 50 MB per file.",
                          },
                        },
                      ],
                    },
                    {
                      node: "ss_row_files_c1",
                      element: COL,
                      data: {},
                      elements: [
                        {
                          node: "ss_allowed_extensions",
                          element: TEXTAREA,
                          data: {
                            name: "allowed_extensions",
                            label: "Allowed file types",
                            description: "Extensions separated by commas or spaces, e.g. jpg, png, pdf. Empty: any type.",
                          },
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
          node: "tab_security",
          element: TAB,
          data: { label: "Security", droppable: true },
          elements: [
            {
              node: "ss_row_login",
              element: ROW,
              data: { layout: "[50,50]" },
              elements: [
                {
                  node: "ss_row_login_c0",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "ss_max_login_attempts",
                      element: INPUT,
                      data: {
                        name: "max_login_attempts",
                        label: "Login attempts allowed",
                        format: "int",
                        default_value: 15,
                        description: "Sign-in, password recovery and verification attempts one address may make every 15 minutes before it is blocked. Minimum 3.",
                      },
                    },
                  ],
                },
                { node: "ss_row_login_c1", element: COL, data: {}, elements: [] },
              ],
            },
            {
              node: "ss_row_password",
              element: ROW,
              data: { layout: "[50,50]" },
              elements: [
                {
                  node: "ss_row_password_c0",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "ss_password_min_length",
                      element: INPUT,
                      data: {
                        name: "password_min_length",
                        label: "Password minimum length",
                        format: "int",
                        default_value: 8,
                        description: "Applies when a password is set or changed. Minimum 6.",
                      },
                    },
                  ],
                },
                {
                  node: "ss_row_password_c1",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "ss_password_complexity",
                      element: SWITCH,
                      data: {
                        name: "password_complexity",
                        label: "Require a complex password",
                        default_value: 1,
                        description: "Uppercase, lowercase, a number and a special character.",
                      },
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
          node: "tab_el278398419153",
          element: TAB,
          data: { label: "Theme", droppable: true },
          elements: [
            {
              node: "slot1_el509375561209",
              element: SLOT,
              data: { label: "Slot1", name: "theme", animation_duration: 1000, writable: 1 },
            },
          ],
        },
      ],
    },
    {
      node: "ijlkq0yuv",
      element: ROW,
      data: { name: "name_and_status_container", layout: "[50,50]" },
      elements: [
        { node: "d524unbjj", element: COL, data: {} },
        { node: "aczpjii11", element: COL, data: {} },
      ],
    },
    {
      node: "1tnpjy3z0",
      element: INPUT,
      data: {
        label: "Name",
        name: "name",
        type: "text",
        unique: 1,
        in_list_view: 1,
        hidden: 1,
        required: 1,
        searchable: 1,
        id: "input7_el779229316541",
        write_policy: "create_only",
      },
    },
  ],
  search_fields: "",
  title_fields: "",
  resources: [],
  __ENTITY__: "Entity",
});
