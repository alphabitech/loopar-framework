// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type ResetPasswordRequest from "./reset-password-request.ts";

declare global { interface LooparDocuments { "Reset Password Request": ResetPasswordRequest } }

export default defineEntity({
  name: "Reset Password Request",
  module: "auth",
  doc_structure: [
    {
      node: "form1_el803407992198",
      element: FORM,
      data: {
        animation_duration: 1000,
        title: "",
        document: "Auth",
        action: "recoveryPasswordRequest",
        action_text: "Send link",
        render_response: 1,
        appearance: "plain",
      },
      elements: [
        {
          node: "lsm31c1pi",
          element: INPUT,
          data: {
            animation_duration: 1000,
            id: "input2_el229537115898",
            label: "Email",
            name: "email",
            required: 1,
            in_list_view: 1,
            size: "lg",
          },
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
