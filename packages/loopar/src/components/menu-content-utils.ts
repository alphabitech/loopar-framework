export function hasMenuLabel(label) {
  return typeof label === "string" ? label.trim().length > 0 : Boolean(label);
}
