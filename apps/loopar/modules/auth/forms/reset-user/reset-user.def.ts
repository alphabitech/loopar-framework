// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type ResetUser from "./reset-user.ts";

declare global { interface LooparDocuments { "Reset User": ResetUser } }

export default defineEntity({
  name: "Reset User",
  module: "auth",
  doc_structure: [
    {
      node: "form1_el_reset_user",
      element: FORM,
      data: {
        title: "",
        document: "Auth",
        action: "recoveryUser",
        action_text: "Send username",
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
          is_writeable: true,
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
