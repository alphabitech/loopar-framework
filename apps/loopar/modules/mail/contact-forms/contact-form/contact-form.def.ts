// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type ContactForm from "./contact-form.ts";

declare global { interface LooparDocuments { "Contact Form": ContactForm } }

export default defineEntity({
  name: "Contact Form",
  module: "mail",
  doc_structure: [
    {
      node: "bo80j4qs8rpraawhi24dr",
      element: ROW,
      data: {
        name: "name_and_status_container",
        animation_duration: 1000,
        layout: "[50,50]",
        spacing: 1,
        col_padding: "p-0",
        horizontal_alignment: "left",
        vertical_alignment: "top",
        row_height: "auto",
        full_height: false,
      },
      elements: [
        {
          node: "96mhqlfru",
          element: COL,
          data: { animation_duration: 1000 },
          elements: [
            {
              node: "sn2okp5pgssw0isf3qyh",
              element: INPUT,
              data: {
                hidden: 1,
                animation_duration: 1000,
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
        { node: "gprlcb8sf", element: COL, data: {} },
      ],
    },
    {
      node: "row1_el191744451436",
      element: ROW,
      data: {
        layout: "[50,50]",
        spacing: 1,
        col_padding: "p-0",
        horizontal_alignment: "left",
        vertical_alignment: "top",
        row_height: "auto",
        full_height: false,
      },
      elements: [
        {
          node: "o6qyfi8sl",
          element: COL,
          data: {},
          elements: [
            {
              node: "input2_el70575836103",
              element: INPUT,
              data: { animation_duration: 1000, label: "Name", name: "sender_name", required: 1 },
            },
          ],
        },
        {
          node: "pg3qtsk1f",
          element: COL,
          data: {},
          elements: [
            {
              node: "input4_el1450429023001",
              element: INPUT,
              data: { animation_duration: 1000, label: "Email", name: "email" },
            },
          ],
        },
      ],
    },
    {
      node: "row1_el1238998842447",
      element: ROW,
      data: {
        layout: "[50,50]",
        spacing: 1,
        col_padding: "p-0",
        horizontal_alignment: "left",
        vertical_alignment: "top",
        row_height: "auto",
        full_height: false,
      },
      elements: [
        {
          node: "ndeyzn2xh",
          element: COL,
          data: { animation_duration: 1000 },
          elements: [
            {
              node: "input15_el127810541781",
              element: INPUT,
              data: { animation_duration: 1000, label: "Phone", name: "phone" },
            },
          ],
        },
        {
          node: "uvf0x6bbd",
          element: COL,
          data: {},
          elements: [
            {
              node: "input17_el312162438351",
              element: INPUT,
              data: { animation_duration: 1000, label: "Subject", name: "subject", required: 1 },
            },
          ],
        },
      ],
    },
    {
      node: "textarea1_el580696181631",
      element: TEXTAREA,
      data: { animation_duration: 1000, label: "Message", name: "message", required: 1 },
    },
    {
      node: "cfb_envelope_row",
      element: ROW,
      data: {
        name: "cfb_envelope",
        hidden: 1,
        layout: "[50,50]",
        spacing: 1,
        col_padding: "p-0",
        horizontal_alignment: "left",
        vertical_alignment: "top",
        row_height: "auto",
        full_height: false,
      },
      elements: [
        {
          node: "cfb_env_col_a",
          element: COL,
          data: {},
          elements: [
            {
              node: "cfb_env_status",
              element: SELECT,
              data: {
                name: "status",
                label: "Status",
                options: `New
Read
Replied
Archived
Spam`,
                default: "New",
                in_list_view: 1,
              },
            },
            {
              node: "cfb_env_app",
              element: INPUT,
              data: { name: "app", label: "App", type: "text", read_only: 1, in_list_view: 1, searchable: 1 },
            },
            {
              node: "cfb_env_submitted",
              element: DATE_TIME,
              data: { name: "submitted_at", label: "Submitted At", read_only: 1 },
            },
          ],
        },
        {
          node: "cfb_env_col_b",
          element: COL,
          data: {},
          elements: [
            {
              node: "cfb_env_score",
              element: INPUT,
              data: { name: "spam_score", label: "Spam Score", type: "number", read_only: 1 },
            },
            {
              node: "cfb_env_reasons",
              element: INPUT,
              data: { name: "spam_reasons", label: "Spam Reasons", type: "text", read_only: 1 },
            },
            {
              node: "cfb_env_email",
              element: INPUT,
              data: { name: "normalized_email", label: "Normalized Email", type: "text", read_only: 1, searchable: 1 },
            },
            {
              node: "cfb_env_ip",
              element: INPUT,
              data: { name: "ip_address", label: "IP Address", type: "text", read_only: 1 },
            },
          ],
        },
      ],
    },
  ],
  __ENTITY__: "Contact Form Builder",
});
