// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type ContactForm1 from "./contact-form1.ts";

declare global { interface LooparDocuments { "Contact Form1": ContactForm1 } }

export default defineEntity({
  name: "Contact Form1",
  module: "Web",
  doc_structure: [
    {
      node: "row1_el1174429493504",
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
          node: "b1yvx7nxk",
          element: COL,
          data: {},
          elements: [
            {
              node: "input5_el224045126000",
              element: INPUT,
              data: { animation_duration: 1000, label: "Name", name: "name", required: 1 },
            },
          ],
        },
        {
          node: "vbjqydkjv",
          element: COL,
          data: {},
          elements: [
            {
              node: "input7_el123773272325",
              element: INPUT,
              data: { animation_duration: 1000, label: "Email", name: "email", format: "email" },
            },
          ],
        },
      ],
    },
    {
      node: "row2_el626987271248",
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
          node: "42oex4lsu",
          element: COL,
          data: { animation_duration: 1000 },
          elements: [
            {
              node: "input9_el77608469617",
              element: INPUT,
              data: { animation_duration: 1000, label: "Phone", name: "phone", required: 1 },
            },
          ],
        },
        {
          node: "wxu2zj72k",
          element: COL,
          data: { animation_duration: 1000 },
          elements: [
            {
              node: "textarea1_el1594848095489",
              element: TEXTAREA,
              data: { animation_duration: 1000, label: "Subject", name: "subject", required: 1 },
            },
          ],
        },
      ],
    },
    {
      node: "row3_el168894340974",
      element: ROW,
      data: {
        animation_duration: 1000,
        layout: "[100]",
        spacing: 1,
        col_padding: "p-0",
        horizontal_alignment: "left",
        vertical_alignment: "top",
        row_height: "auto",
        full_height: false,
      },
      elements: [
        {
          node: "r28e5mw27",
          element: COL,
          data: {},
          elements: [
            {
              node: "text_editor1_el4541411106",
              element: MARKDOWN_INPUT,
              data: { label: "Text_editor1", animation_duration: 1000, name: "text_editor1_el4541411106" },
            },
          ],
        },
      ],
    },
    {
      node: "button1_el810410916505",
      element: BUTTON,
      data: { label: "Button1", class: "w-full", animation_duration: 1000, action: "send", variant: "primary" },
    },
  ],
  __ENTITY__: "Form Builder",
});
