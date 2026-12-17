import { Show } from "solid-js";
import { useWorkspace } from "@workspace/workspace-context";
import { getImage } from "@@file/file-manager";
import { Link } from "@link";

export const Logo = (props: { variant?: "all" | "desktop" | "mobile"; size?: "sm" | "md" | "lg" }) => {
  const workspace = useWorkspace();
  const webApp = () => workspace.webApp;
  const variant = () => props.variant ?? "all";

  // Four variants (light/dark × full/mini) and only one shows. `lazy` keeps
  // the hidden ones from downloading (a display:none lazy image is never
  // fetched); the visible one is in the header, so it still loads right away.
  const imageProps = () => ({
    alt: webApp().name,
    loading: "lazy" as const,
    decoding: "async" as const,
  });

  const showFull = () => variant() === "all" || variant() === "desktop";
  const showMini = () => variant() === "all" || variant() === "mobile";

  const heightClass = () => ({ sm: "h-8", md: "h-10", lg: "h-14" }[props.size ?? "sm"] || "h-8");
  const height = () => `${parseInt(webApp().logo_height || 55)}px`;

  const Images = (p: { full: string; mini: string }) => (
    <>
      <Show when={showFull()}>
        <img {...imageProps()} src={getImage(webApp(), p.full)} class={`hidden ${heightClass()} md:block`} style={{ height: height() }} />
      </Show>
      <Show when={showMini()}>
        <img {...imageProps()} src={getImage(webApp(), p.mini)} class="h-8 w-20 md:hidden" style={{ "min-width": "40px", "max-width": "40px" }} />
      </Show>
    </>
  );

  return (
    <div class='p-1 flex items-center'>
      <Link class='flex items-center dark:hidden' to="/">
        <Images full="logo" mini="logo_mini" />
      </Link>
      <Link class='hidden dark:flex items-center' to="/">
        <Images full="logo_dark" mini="logo_mini_dark" />
      </Link>
    </div>
  );
};
