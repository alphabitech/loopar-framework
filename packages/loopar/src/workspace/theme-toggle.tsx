import { Moon as MoonIcon, Sun as SunIcon } from "@@tools/icons";
import { Button } from "@cn/components/ui/button";
import { useWorkspace } from "@workspace/workspace-context";
import { __ } from "@global/i18n";

export function ThemeToggle() {
  const workspace = useWorkspace();

  const toggle = () => {
    workspace.setTheme(workspace.theme === "dark" ? "light" : "dark");
  };

  return (
    <Button
      variant="ghost"
      size="icon"
      class="cursor-pointer hover:text-primary"
      onClick={toggle}
      aria-label={__("Toggle theme")}
      title={workspace.theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
    >
      <SunIcon class="h-[1.2rem] w-[1.2rem] rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
      <MoonIcon class="absolute h-[1.2rem] w-[1.2rem] rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
      <span class="sr-only">{__("Toggle theme")}</span>
    </Button>
  );
}
