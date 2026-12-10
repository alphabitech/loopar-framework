// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type Altcha from "./altcha.ts";

declare global { interface LooparDocuments { "Altcha": Altcha } }

export default defineEntity({
  name: "Altcha",
  module: "Integrations",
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
  doc_structure: [
    {
      node: "alt_name_container",
      element: ROW,
      data: { name: "name_and_status_container", layout: "[50,50]" },
    },
    {
      node: "alt_name",
      element: INPUT,
      data: {
        label: "Name",
        name: "name",
        type: "text",
        required: 1,
        unique: 1,
        in_list_view: 1,
        searchable: 1,
        hidden: 1,
        write_policy: "create_only",
      },
    },
    {
      node: "alt_row_cfg",
      element: ROW,
      data: { name: "row_cfg", layout: "[50,50]" },
      elements: [
        {
          node: "alt_col_a",
          element: COL,
          data: { name: "col_cfg_a" },
          elements: [
            {
              node: "alt_enabled",
              element: SWITCH,
              data: {
                label: "Enabled",
                name: "enabled",
                default: 1,
                description: "Self-hosted proof-of-work anti-bot (ALTCHA). No external service, no per-domain setup — works on every domain automatically. On by default.",
              },
            },
            {
              node: "alt_max_number",
              element: INPUT,
              data: {
                label: "Difficulty (max number)",
                name: "max_number",
                type: "number",
                default: 100000,
                description: "Proof-of-work cost. Higher = more CPU per submission (slower for bots AND visitors). 100000 ≈ imperceptible; 1000000 ≈ a few seconds.",
              },
            },
          ],
        },
        {
          node: "alt_col_b",
          element: COL,
          data: { name: "col_cfg_b" },
          elements: [
            {
              node: "alt_hmac_key",
              element: PASSWORD,
              data: {
                label: "HMAC Key",
                name: "hmac_key",
                description: "Secret used to sign challenges. Leave empty — it is auto-generated on first use. Env var ALTCHA_HMAC_KEY overrides this.",
              },
            },
          ],
        },
      ],
    },
  ],
  resources: [],
  __ENTITY__: "Entity",
});
