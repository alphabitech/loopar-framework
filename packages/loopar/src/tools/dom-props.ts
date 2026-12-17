/**
 * The props of a component that may go on its DOM root: plain values
 * (strings, numbers, booleans), `style` and `ref`. Objects (data, meta,
 * parent…), children, element lists and handlers stay out: on a DOM node a
 * function prop would be bound as an attribute, an object stringified.
 */
const SKIP = new Set(["e", "els", "element", "elements", "type", "key", "id", "children", "Component", "node", "data", "meta"]);

export function domProps(props: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const key of Object.keys(props)) {
    if (SKIP.has(key) || key.startsWith("on")) continue;
    const value = props[key];
    if (key === "style" || key === "ref") { if (value != null) out[key] = value; continue; }
    if (value === null || value === undefined) continue;
    const t = typeof value;
    if (t === "string" || t === "number" || t === "boolean") out[key] = value;
  }
  return out;
}
