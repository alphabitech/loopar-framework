/**
 * SVG of an icon by name, on the server (entry-server sets it as the icon
 * manager's resolver): lucide by its component name ("House"), simple-icons
 * by "Si" + its slug ("SiGithub"). Both packages are external to the SSR
 * bundle, so this costs the client nothing.
 */
import * as lucide from "lucide-static";
import * as simpleIcons from "simple-icons";

export interface IconSvg { svg: string; source: "lucide" | "simple-icons"; hex: string | null }

const isSimpleIcon = (name: string) => /^Si[A-Z]/.test(name);

export function serverIconSvg(name?: string): IconSvg | null {
  if (!name) return null;
  if (isSimpleIcon(name)) {
    const icon = (simpleIcons as Record<string, any>)[name.charAt(0).toLowerCase() + name.slice(1)];
    return typeof icon?.svg === "string" ? { svg: icon.svg, source: "simple-icons", hex: icon.hex ?? null } : null;
  }
  const svg = (lucide as Record<string, any>)[name];
  return typeof svg === "string" ? { svg: svg.trim(), source: "lucide", hex: null } : null;
}
