import { omit } from "solid-js";
import type { ComponentProps } from "@solidjs/web";
import { useWorkspace } from "@workspace/workspace-context";
import { Toaster as Sonner } from "solid-sonner";

type ToasterProps = ComponentProps<typeof Sonner>;

const Toaster = (props: ToasterProps) => {
  const workspace = useWorkspace();

  return (
    <Sonner
      theme={(props.theme ?? workspace.theme ?? "system") as ToasterProps["theme"]}
      class="lptoaster lpgroup"
      toastOptions={{
        classes: {
          toast:
            "group toast group-[.toaster]:bg-background group-[.toaster]:text-foreground group-[.toaster]:border-border group-[.toaster]:shadow-lg",
          description: "group-[.toast]:text-muted-foreground",
          actionButton:
            "group-[.toast]:bg-primary group-[.toast]:text-primary-foreground",
          cancelButton:
            "group-[.toast]:bg-muted group-[.toast]:text-muted-foreground",
        },
      }}
      {...omit(props, "theme")}
    />
  );
};

export { Toaster };
