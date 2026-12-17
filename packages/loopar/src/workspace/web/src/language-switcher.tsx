import { For, Show } from "solid-js";
import { buttonVariants } from "@cn/components/ui/button";
import { cn } from "@cn/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@cn/components/ui/dropdown-menu";
import { CheckIcon, GlobeIcon } from "@@tools/icons";
import { useWorkspace } from "@workspace/workspace-context";
import { __, currentLanguage, languageName, localizePath } from "@global/i18n";

/**
 * Website language menu (globe button in the header). Each option is the
 * same page under the other language's URL, as a real link: the page's
 * dictionary loads before hydration, so changing language is a full load.
 * Hidden on sites that publish a single language.
 */
export function LanguageSwitcher(props: { class?: string }) {
  const workspace = useWorkspace();
  const site = () => workspace.__META__?.site_languages;

  const active = currentLanguage();
  const hrefOf = (code?) => {
    if (typeof window === "undefined") {
      const alternates = new Map<string, string>((site().alternates || []).map((a) => [a.language, a.href]));
      return alternates.get(code) || "/";
    }
    const { pathname, search, hash } = window.location;
    return localizePath(pathname, code, site()) + search + hash;
  };

  return (
    <Show when={site() && (site().languages || []).length >= 2}>
      <DropdownMenu modal={false} placement="bottom-end">
        <DropdownMenuTrigger
          class={cn(buttonVariants({ variant: "ghost", size: "sm" }), "gap-1 px-2", props.class)}
          aria-label={__("Language")}
        >
          <GlobeIcon class="h-4 w-4" />
          <span class="text-xs font-semibold uppercase">{active.split("-")[0]}</span>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <For each={site().languages}>
            {(code: string) => (
              <DropdownMenuItem
                as="a"
                href={hrefOf(code)}
                hreflang={code}
                lang={code}
                class="flex items-center justify-between gap-6"
              >
                {languageName(code)}
                <Show when={code === active}><CheckIcon class="h-4 w-4" /></Show>
              </DropdownMenuItem>
            )}
          </For>
        </DropdownMenuContent>
      </DropdownMenu>
    </Show>
  );
}
