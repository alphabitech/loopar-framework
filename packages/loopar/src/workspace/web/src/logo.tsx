import React from "react";
import { useWorkspace } from "@workspace/workspace-context";
import { getImage } from "@@file/file-manager";
import { Link } from "@link";

export const Logo = ({ variant = "all", size = "sm" }: Record<string, any>) => {
  const { webApp } = useWorkspace();

  // Four variants (light/dark × full/mini) and only one shows. `lazy` keeps
  // the hidden ones from downloading (a display:none lazy image is never
  // fetched) and keeps React from preloading all four in the SSR <head>; the
  // visible one is in the header, so it still loads right away.
  const imageProps = {
    alt: webApp.name,
    loading: "lazy" as const,
    decoding: "async" as const,
  };

  const showFull = variant === "all" || variant === "desktop";
  const showMini = variant === "all" || variant === "mobile";

  const heightClass = { sm: "h-8", md: "h-10", lg: "h-14" }[size] || "h-8";
  const height = parseInt(webApp.logo_height || 55);


  return (
    <div className='p-1 flex items-center'>
      <Link className='flex items-center dark:hidden' to="/">
        {showFull && (
          <img
            {...imageProps}
            src={getImage(webApp, "logo")}
            className={`hidden ${heightClass} md:block`}
            style={{height}}
          />
        )}
        {showMini && (
          <img
            {...imageProps}
            src={getImage(webApp, "logo_mini")}
            className="h-8 w-20 md:hidden"
            style={{ minWidth: 40, maxWidth: 40 }}
          />
        )}
      </Link>
      <Link className='hidden dark:flex items-center' to="/">
        {showFull && (
          <img
            {...imageProps}
            src={getImage(webApp, "logo_dark")}
            className={`hidden ${heightClass} md:block`}
            style={{height}}
          />
        )}
        {showMini && (
          <img
            {...imageProps}
            src={getImage(webApp, "logo_mini_dark")}
            className="h-8 w-20 md:hidden"
            style={{ minWidth: 40, maxWidth: 40 }}
          />
        )}
      </Link>
    </div>
  );
};
