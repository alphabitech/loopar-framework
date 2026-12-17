import { omit } from "solid-js";
import whatsapp from "simple-icons/icons/whatsapp.svg?raw";
import facebook from "simple-icons/icons/facebook.svg?raw";
import instagram from "simple-icons/icons/instagram.svg?raw";
import tiktok from "simple-icons/icons/tiktok.svg?raw";
import youtube from "simple-icons/icons/youtube.svg?raw";
import x from "simple-icons/icons/x.svg?raw";

type BrandIconProps = { class?: string; title?: string; color?: string; size?: number | string };

/** A Simple Icons brand logo as a component (single path, 24×24 view box, filled with currentColor). */
const brandIcon = (svg: string) => {
  const path = svg.match(/<path d="([^"]+)"/)?.[1] ?? "";
  const name = svg.match(/<title>([^<]+)<\/title>/)?.[1] ?? "";
  return (props: BrandIconProps) => (
    <svg
      role="img"
      viewBox="0 0 24 24"
      fill={props.color || "currentColor"}
      width={props.size}
      height={props.size}
      aria-hidden={props.title ? undefined : "true"}
      {...omit(props, "color", "size", "title")}
    >
      <title>{props.title || name}</title>
      <path d={path} />
    </svg>
  );
};

export const SiWhatsapp = brandIcon(whatsapp);
export const SiFacebook = brandIcon(facebook);
export const SiInstagram = brandIcon(instagram);
export const SiTiktok = brandIcon(tiktok);
export const SiYoutube = brandIcon(youtube);
export const SiX = brandIcon(x);
