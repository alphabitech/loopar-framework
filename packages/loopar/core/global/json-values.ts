/**
 * Values of fields kept together in one JSON column, instead of a column
 * each: what a single holds (`Single`.data), and any set of fields that isn't
 * the columns of a table. The fields' meta (EntityRef.__FIELD_META__, or the
 * same shape from anywhere else) says how each one is written and read:
 *
 *   in the JSON                              read back in code
 *   numbers       8.5                        8.5
 *   flags         true / false               1 / 0, as a column's
 *   JSON formats  the object itself          its JSON text
 *   the rest      text                       text
 *
 * A value JSON can't hold exactly (more digits than a double has) or that
 * isn't what its field says ("abc" in a number) stays as its text: writing
 * never loses what was given; validating is the document's job.
 *
 * A field without meta (an app that isn't installed, a field already
 * removed) is kept as it comes.
 */
import { COLUMN_FORMATS, elementsDict, resolveColumnFormatKey } from "./element-definition.ts";
import { trueValue } from "./helper.ts";
import type { FieldMeta } from "../types.ts";

type Values = Record<string, any>;
type FieldsMeta = Record<string, FieldMeta> | null | undefined;

/** Digits a double keeps exactly. */
const EXACT_DIGITS = 15;
const PLAIN_NUMBER = /^-?\d+(?:\.\d+)?$/;

function kindOf(meta: FieldMeta): "string" | "numeric" | "flag" | "any" {
  const def = elementsDict[meta.element]?.def;
  if (def?.value === "flag") return "flag";
  if (def?.value === "structure") return "any";
  return COLUMN_FORMATS[resolveColumnFormatKey({ element: meta.element, data: meta })]?.kind || "string";
}

function exactNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const text = String(value).trim();
  if (!PLAIN_NUMBER.test(text)) return null;
  const digits = text.replace(/[-.]/g, "").replace(/^0+/, "");
  return digits.length <= EXACT_DIGITS ? Number(text) : null;
}

/** JSON text of an object or a list as that object; any other text as it is. */
function parsed(value: unknown): unknown {
  if (typeof value !== "string" || !/^\s*[[{]/.test(value)) return value;
  try { return JSON.parse(value); } catch { return value; }
}

const asText = (value: unknown): string =>
  typeof value === "boolean" ? (value ? "1" : "0")
    : typeof value === "object" ? JSON.stringify(value)
      : String(value);

/** One value as the JSON keeps it. */
export function encodeValue(value: unknown, meta?: FieldMeta | null): unknown {
  if (value === null || value === undefined) return null;
  if (!meta) return value;
  switch (kindOf(meta)) {
    case "flag": return value === "" ? null : !!trueValue(value);
    case "numeric": {
      if (value === "") return null;
      if (typeof value === "boolean") return value ? 1 : 0;
      return exactNumber(value) ?? (typeof value === "number" ? null : asText(value));
    }
    case "any": return parsed(value);
    default: return asText(value);
  }
}

/** One value as code reads it, whatever it was stored as (a field may have changed its format since). */
export function decodeValue(value: unknown, meta?: FieldMeta | null): any {
  if (value === null || value === undefined) return null;
  if (!meta) return value;
  switch (kindOf(meta)) {
    case "flag": return trueValue(value) ? 1 : 0;
    case "numeric": return value === "" ? null : (exactNumber(value) ?? value);
    default: return asText(value);
  }
}

export function encodeValues(values: Values, meta: FieldsMeta): Values {
  return Object.fromEntries(Object.entries(values).map(([field, value]) => [field, encodeValue(value, meta?.[field])]));
}

export function decodeValues(values: Values, meta: FieldsMeta): Values {
  return Object.fromEntries(Object.entries(values).map(([field, value]) => [field, decodeValue(value, meta?.[field])]));
}

/** A JSON column as an object: some drivers answer its text, others the object. */
export function jsonObject(value: unknown): Values {
  let v = value;
  if (Buffer.isBuffer(v)) v = v.toString("utf8");
  if (typeof v === "string") {
    try { v = JSON.parse(v); } catch { return {}; }
  }
  return v && typeof v === "object" && !Array.isArray(v) ? v as Values : {};
}
