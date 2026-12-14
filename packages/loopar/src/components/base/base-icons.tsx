import { DynamicIcon } from "../icon";

/** An icon by name (lucide or simple-icons): drawn from its SVG, see DynamicIcon. */
export function BaseIcon({ icon, className }: Record<string, any>) {
  if (!icon) return null;
  return <DynamicIcon icon={{ value: icon }} className={className} />;
}
