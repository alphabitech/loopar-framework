// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type Login from "./login.ts";

declare global { interface LooparDocuments { "Login": Login } }

export default defineEntity({
  name: "Login",
  module: "auth",
  doc_structure: [
    {
      node: "8umw6rph4",
      element: INPUT,
      data: {
        name: "user_name",
        id: "input165_el346476534961",
        label: "User Name",
        size: "lg",
        required: 1,
        in_list_view: 1,
      },
    },
    {
      node: "qeoshm6v9",
      element: PASSWORD,
      data: {
        name: "password",
        id: "password135_el971165359",
        label: "Password",
        size: "lg",
        no_validate_type: 1,
        required: 1,
        in_list_view: 1,
      },
    },
    {
      node: "yc4y4lgv5",
      element: CHECKBOX,
      data: { name: "keep_me_sign_in", id: "switch200_el19306818007", label: "Keep me signed in" },
    },
    {
      node: "div1_el381316521232",
      element: DIV,
      data: {},
      elements: [
        {
          node: "ryha2i2dh",
          element: BUTTON,
          data: {
            name: "login_action",
            id: "button1_el518217622692",
            label: "Sign in",
            type: "primary",
            action: "login",
            class: "w-full",
            variant: "primary",
            size: "lg",
          },
        },
      ],
    },
    {
      node: "div3_el_forgot_user",
      element: DIV,
      data: { class: "flex justify-center gap-6 space-y-0" },
      elements: [
        {
          node: "link1_el70298224968",
          element: LINK,
          data: {
            label: "Forgot username?",
            class: "h-auto px-0 py-0 text-sm font-normal text-muted-foreground hover:bg-transparent hover:text-foreground hover:underline underline-offset-4",
            to: "/auth/recoveryUser",
            variant: "ghost",
          },
        },
        {
          node: "link2_el1369720268607",
          element: LINK,
          data: {
            label: "Forgot password?",
            class: "h-auto px-0 py-0 text-sm font-normal text-muted-foreground hover:bg-transparent hover:text-foreground hover:underline underline-offset-4",
            to: "/auth/recoveryPasswordRequest",
            variant: "ghost",
          },
        },
      ],
    },
  ],
  __ENTITY__: "Form Builder",
});
