// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type StripeAccount from "./stripe-account.ts";

declare global { interface LooparDocuments { "Stripe Account": StripeAccount } }

export default defineEntity({
  name: "Stripe Account",
  module: "stripe",
  default_list_view: "List",
  is_single: 0,
  is_static: 0,
  is_virtual: 0,
  include_in_installer: 0,
  is_child: 0,
  is_builder: 0,
  enable_history: 0,
  enable_comments: 0,
  doc_structure: [
    {
      node: "row_account",
      element: ROW,
      data: { layout: "[40,30,30]" },
      elements: [
        {
          node: "col_name",
          element: COL,
          data: {},
          elements: [
            {
              node: "name",
              element: INPUT,
              data: {
                name: "name",
                label: "Name",
                type: "text",
                required: 1,
                unique: 1,
                in_list_view: 1,
                searchable: 1,
                write_policy: "create_only",
                description: "A label for this account, e.g. Live or Test.",
              },
            },
          ],
        },
        {
          node: "col_mode",
          element: COL,
          data: {},
          elements: [
            {
              node: "mode",
              element: SELECT,
              data: {
                name: "mode",
                label: "Mode",
                options: `test
live`,
                in_list_view: 1,
                write_policy: "display_only",
                description: "Set by the Secret Key: sk_live_… is live, sk_test_… is test. One account per mode.",
              },
            },
          ],
        },
        {
          node: "col_billing",
          element: COL,
          data: {},
          elements: [
            {
              node: "billing",
              element: SWITCH,
              data: {
                name: "billing",
                label: "Billing account",
                in_list_view: 1,
                description: "The account this site charges with (checkout, portal, webhooks). Only one at a time.",
              },
            },
          ],
        },
      ],
    },
    {
      node: "row_pk",
      element: ROW,
      data: { layout: "[100]" },
      elements: [
        {
          node: "col_pk",
          element: COL,
          data: {},
          elements: [
            {
              node: "publishable_key",
              element: INPUT,
              data: {
                name: "publishable_key",
                label: "Publishable Key",
                type: "text",
                description: "Stripe publishable key (not a secret).",
              },
            },
          ],
        },
      ],
    },
    {
      node: "row_secrets",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "col_sk",
          element: COL,
          data: {},
          elements: [
            {
              node: "secret_key",
              element: PASSWORD,
              data: { name: "secret_key", label: "Secret Key", description: "Stripe API secret key." },
            },
          ],
        },
        {
          node: "col_wh",
          element: COL,
          data: {},
          elements: [
            {
              node: "webhook_secret",
              element: PASSWORD,
              data: {
                name: "webhook_secret",
                label: "Webhook Signing Secret",
                description: "Signing secret of this account's webhook endpoint.",
              },
            },
          ],
        },
      ],
    },
  ],
  search_fields: "name",
  title_fields: "name",
  resources: [],
  __ENTITY__: "Entity",
});
