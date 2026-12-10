// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type DebugToken from "./debug-token.ts";

declare global { interface LooparDocuments { "Debug Token": DebugToken } }

export default defineEntity({
  name: "Debug Token",
  module: "debug",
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
  search_fields: "",
  title_fields: "label",
  resources: [],
  doc_structure: [
    {
      node: "row_debug_token",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "col_debug_token_main",
          element: COL,
          data: {},
          elements: [
            {
              node: "input_debug_token_name",
              element: INPUT,
              data: {
                label: "Name",
                name: "name",
                hidden: 1,
                unique: 1,
                in_list_view: 1,
                searchable: 1,
                required: 1,
                type: "VARCHAR",
                write_policy: "create_only",
              },
            },
            {
              node: "input_debug_token_label",
              element: INPUT,
              data: {
                label: "Label",
                name: "label",
                required: 1,
                in_list_view: 1,
                searchable: 1,
                description: "Who or what uses this token (e.g. the agent or script).",
              },
            },
            {
              node: "select_debug_token_scope",
              element: SELECT,
              data: {
                label: "Scope",
                name: "scope",
                required: 1,
                in_list_view: 1,
                options: `read
run`,
                default_value: "read",
                description: "Fixed when the token is created. read: requests, SQL, logs, errors, status and test results. run: also starts and cancels test runs.",
                disabled: 1,
              },
            },
            {
              node: "switch_debug_token_disabled",
              element: SWITCH,
              data: {
                label: "Disabled",
                name: "disabled",
                in_list_view: 1,
                description: "A disabled token is rejected like a revoked one.",
              },
            },
          ],
        },
        {
          node: "col_debug_token_usage",
          element: COL,
          data: {},
          elements: [
            {
              node: "input_debug_token_hint",
              element: INPUT,
              data: {
                label: "Token",
                name: "token_hint",
                disabled: 1,
                in_list_view: 1,
                description: "Only the prefix is kept; the full token is shown once, when it is created.",
              },
            },
            {
              node: "input_debug_token_hash",
              element: INPUT,
              data: { label: "Token hash", name: "token_hash", hidden: 1 },
            },
            {
              node: "input_debug_token_expires",
              element: INPUT,
              data: {
                label: "Expires at",
                name: "expires_at",
                disabled: 1,
                in_list_view: 1,
                description: "Fixed when the token is created. Empty: never expires.",
              },
            },
            {
              node: "input_debug_token_last_used",
              element: INPUT,
              data: { label: "Last used at", name: "last_used_at", disabled: 1, in_list_view: 1 },
            },
            {
              node: "input_debug_token_last_ip",
              element: INPUT,
              data: { label: "Last used from", name: "last_used_ip", disabled: 1 },
            },
          ],
        },
      ],
    },
  ],
  __ENTITY__: "Entity",
});
