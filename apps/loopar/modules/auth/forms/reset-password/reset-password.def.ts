// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type ResetPassword from "./reset-password.ts";

declare global { interface LooparDocuments { "Reset Password": ResetPassword } }

export default defineEntity({
  name: "Reset Password",
  module: "auth",
  doc_structure: [
    {
      node: "form1_el251882487218",
      element: FORM,
      data: {
        animation_duration: 1000,
        title: "",
        document: "Auth",
        action: "recoveryPassword",
        action_text: "Reset password",
        appearance: "plain",
      },
      elements: [
        {
          node: "j16yp38lb",
          element: ROW,
          data: { name: "row9_el35908455407", id: "row9_el35908455407", layout: "[100]" },
          elements: [
            {
              node: "zo7vhhwyn",
              element: COL,
              data: { name: "col7_el247771032495", id: "col7_el247771032495" },
              elements: [
                {
                  node: "password1_el1159254468595",
                  element: PASSWORD,
                  data: { animation_duration: 1000, label: "New Password", name: "new_password", size: "lg", required: 1 },
                },
                {
                  node: "password3_el321356001730",
                  element: PASSWORD,
                  data: {
                    animation_duration: 1000,
                    label: "Confirm Password",
                    name: "confirm_password",
                    size: "lg",
                    required: 1,
                  },
                },
                {
                  node: "input3_el571198412070",
                  element: INPUT,
                  data: { hidden: 1, disabled: 1, animation_duration: 1000, label: "Token", name: "token" },
                },
              ],
              is_writeable: false,
            },
          ],
        },
      ],
    },
    {
      node: "div_back_to_login",
      element: DIV,
      data: { class: "flex justify-center" },
      elements: [
        {
          node: "link1_el30651031352",
          element: LINK,
          data: {
            label: "Back to Login",
            class: "h-auto px-0 py-0 text-sm font-normal text-muted-foreground hover:bg-transparent hover:text-foreground hover:underline underline-offset-4",
            to: "/auth/login",
            variant: "ghost",
          },
        },
      ],
    },
  ],
  __ENTITY__: "Form Builder",
});
