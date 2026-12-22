import { __ } from './i18n.ts';
import {getTime, isValidDate} from './date-utils.ts';
import { evaluateCondition } from './condition.ts';

/** How a field's `format` stores its value: the column, the input, its type in code and its check. */
export interface ColumnFormatDef {
  description: string;
  /** How the value reads in code (definition-values.ts types fields with it). */
  kind: "string" | "numeric" | "flag" | "any";
  inputType?: string;
  /** Other names that mean this format. */
  aliases?: readonly string[];
  sql: (table: any, name: string, def: Record<string, any>) => any;
  /** Checks a value that isn't empty: true, or the message of what is wrong. */
  validate?: (value: any) => true | string;
  /** How its value prints; text when none. */
  print?: PrintKind;
  [key: string]: unknown;
}

/** How a field's value reads when its element decides it rather than its format. */
export type ElementValue = "flag" | "options" | "record" | "rows" | "structure";

/** How a field prints (print-value.ts); "skip": never printed. */
export type PrintKind =
  | "text" | "money" | "decimal" | "int" | "date" | "datetime" | "time" | "bool"
  | "multiline" | "markdown" | "images" | "files" | "keyvalue" | "option" | "table" | "skip";

/** An element of the palette, as elementsDefinition lists it. */
export interface ElementDefinition {
  element: string;
  icon?: string;
  /** Writable elements: the column format of a field that declares none. */
  format?: string;
  /** Writable elements whose value isn't the format's (a checkbox's flag, a select's options…). */
  value?: ElementValue;
  /** Writable elements that print their own way, whatever their format. */
  print?: PrintKind;
  droppable?: boolean;
  /** Page content written in markdown: the server renders its value to HTML for the published page. */
  markdownContent?: boolean;
  /** Paints its background image on a layer of its own (banner): gets the "Background Tailwind" field. */
  backgroundLayer?: boolean;
  designerClasses?: string | null;
  app?: string;
  [key: string]: any;
}

/** elementsDict[element].def: the definition with its group and what it implies. */
export interface ElementDef extends ElementDefinition {
  group: string;
  isWritable: boolean;
}

/** Where a document type's designer and the AI may place elements. */
interface DocumentContext {
  documentTypes: string[];
  extra?: string[];
  paletteExtra?: string[];
  exclude?: string[];
  aiGroups: string[];
  paletteGroups?: string[];
  /** Group the palette starts with. */
  paletteFirst?: string;
}

const EMAIL = /^(([^<>()\[\]\\.,;:\s@"]+(\.[^<>()\[\]\\.,;:\s@"]+)*)|(".+"))@((\[[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\])|(([a-zA-Z\-0-9]+\.)+[a-zA-Z]{2,}))$/;
const URL_ADDRESS = /^(?:(?:https?|ftp):\/\/)?(?:(?!(?:10|127)(?:\.\d{1,3}){3})(?!(?:169\.254|192\.168)(?:\.\d{1,3}){2})(?!172\.(?:1[6-9]|2\d|3[0-1])(?:\.\d{1,3}){2})(?:[1-9]\d?|1\d\d|2[01]\d|22[0-3])(?:\.(?:1?\d{1,2}|2[0-4]\d|25[0-5])){2}(?:\.(?:[1-9]\d?|1\d\d|2[0-4]\d|25[0-4]))|(?:(?:[a-z¡-￿0-9]-*)*[a-z¡-￿0-9]+)(?:\.(?:[a-z¡-￿0-9]-*)*[a-z¡-￿0-9]+)*(?:\.(?:[a-z¡-￿]{2,})))(?::\d{2,5})?(?:\/\S*)?$/;
const PHONE = /^\(?([0-9]{3})\)?[-. ]?([0-9]{3})[-. ]?([0-9]{4})$/;
/** Signed: stock adjustments, discounts. */
const WHOLE = /^-?\d+$/;
const NUMBER = /^-?\d+(?:\.\d+)?$/;

const wholeNumber = (v) => WHOLE.test(String(v).trim()) || "Please enter a whole number";
const number = (v) => NUMBER.test(String(v).trim()) || "Please enter a valid number";
const date = (v) => isValidDate(new Date(v)) || "Please enter a valid date";

/**
 * The column formats: each one is everything a field's format means — its
 * column, its input, how its value reads in code (`kind`, which types the
 * fields: definition-values.ts) and its check. `as const` keeps them literal
 * for TypeScript; COLUMN_FORMATS is the runtime registry (registerColumnFormat
 * adds to it).
 */
export const CORE_FORMATS = {
  data: {
    description: "Short generic text. VARCHAR (length default 255).",
    kind: "string",
    inputType: "text",
    aliases: ["read_only"],
    sql: (t, name, d) => t.string(name, d.length || 255),
  },
  email: {
    description: "Email address. VARCHAR.",
    kind: "string",
    inputType: "email",
    sql: (t, name, d) => t.string(name, d.length || 255),
    validate: (v) => EMAIL.test(v) || "Invalid email address",
  },
  phone: {
    description: "Phone number (opens the phone keypad on mobile). VARCHAR.",
    kind: "string",
    inputType: "tel",
    sql: (t, name, d) => t.string(name, d.length || 50),
    validate: (v) => PHONE.test(v) || "Please enter a valid phone number",
  },
  url: {
    description: "Web address. VARCHAR.",
    kind: "string",
    inputType: "url",
    sql: (t, name, d) => t.string(name, d.length || 2048),
    validate: (v) => URL_ADDRESS.test(v) || "Please enter a valid URL",
  },
  percent: {
    description: "Percentage (0–100, decimals allowed). DECIMAL.",
    kind: "numeric",
    print: "decimal",
    inputType: "number",
    sql: (t, name, d) => t.decimal(name, d.precision || 7, d.scale || 4),
    validate: (v) => {
      const n = Number(String(v).trim());
      return (!Number.isNaN(n) && n >= 0 && n <= 100) || "Please enter a percentage between 0 and 100";
    },
  },
  password: {
    description: "Hashed password. VARCHAR (never store in plain text).",
    kind: "string",
    print: "skip",
    inputType: "password",
    sql: (t, name, d) => t.string(name, d.length || 255),
  },
  text: {
    description: "Long-form text. SQL TEXT (no key-length on UNIQUE).",
    kind: "string",
    inputType: "text",
    sql: (t, name) => t.text(name),
  },
  mediumtext: {
    description: "Medium-sized text (MySQL MEDIUMTEXT, TEXT elsewhere).",
    kind: "string",
    inputType: "text",
    sql: (t, name) => t.text(name, "mediumtext"),
  },
  longtext: {
    description: "Large text blob (MySQL LONGTEXT, TEXT elsewhere).",
    kind: "string",
    inputType: "text",
    sql: (t, name) => t.text(name, "longtext"),
  },

  int: {
    description: "32-bit signed integer.",
    kind: "numeric",
    print: "int",
    inputType: "number",
    aliases: ["integer"],
    sql: (t, name) => t.integer(name),
    validate: wholeNumber,
  },
  long_int: {
    description: "64-bit signed integer.",
    kind: "numeric",
    print: "int",
    inputType: "number",
    aliases: ["bigint"],
    sql: (t, name) => t.bigInteger(name),
    validate: wholeNumber,
  },
  float: {
    description: "Single-precision float.",
    kind: "numeric",
    print: "decimal",
    inputType: "number",
    sql: (t, name) => t.float(name),
    validate: number,
  },
  double: {
    description: "Double-precision float (DOUBLE / DOUBLE PRECISION).",
    kind: "numeric",
    print: "decimal",
    inputType: "number",
    sql: (t, name) => t.double(name),
    validate: number,
  },
  decimal: {
    description: "Fixed-precision decimal. precision/scale from data.",
    kind: "numeric",
    print: "decimal",
    inputType: "number",
    sql: (t, name, d) => t.decimal(name, d.precision || 10, d.scale || 2),
    validate: number,
  },
  currency: {
    description:
      "Money amount. Stored as DECIMAL — no native CURRENCY type exists " +
      "across MySQL/PG/SQLite, so we fall back to fixed-precision decimal.",
    kind: "numeric",
    print: "money",
    inputType: "text",
    sql: (t, name, d) => t.decimal(name, d.precision || 18, d.scale || 4),
    // Money can be 0 (untouched totals), negative (discounts) and below 1:
    // any plain decimal number; rounding to cents is the caller's job.
    validate: (v) => NUMBER.test(String(v).trim()) || "Invalid Currency",
  },

  date: {
    description: "Calendar date (no time).",
    kind: "string",
    print: "date",
    inputType: "date",
    sql: (t, name) => t.date(name),
    validate: date,
  },
  datetime: {
    description: "Date + time (TIMESTAMP / DATETIME depending on dialect).",
    kind: "string",
    print: "datetime",
    inputType: "datetime-local",
    sql: (t, name) => t.timestamp(name),
    validate: date,
  },
  time: {
    description: "Time of day.",
    kind: "string",
    print: "time",
    inputType: "time",
    sql: (t, name) => t.time(name),
    validate: (v) => isValidDate(new Date(getTime(v) as any)) || "Please enter a valid time",
  },

  boolean: {
    description: "True/false (BOOLEAN — INTEGER on SQLite via Knex).",
    kind: "flag",
    print: "bool",
    inputType: "checkbox",
    sql: (t, name) => t.boolean(name),
  },
  json: {
    description: "JSON object. Maps to native JSON where supported.",
    kind: "any",
    print: "skip",
    inputType: "text",
    sql: (t, name) => t.json(name),
  },
  jsonb: {
    description: "Binary JSON (PG-only; falls back to JSON elsewhere).",
    kind: "any",
    print: "skip",
    inputType: "text",
    sql: (t, name) => t.jsonb(name),
  },
  uuid: {
    description: "UUID. CHAR(36) on most dialects, native UUID on PG.",
    kind: "string",
    inputType: "text",
    sql: (t, name) => t.uuid(name),
  },
  blob: {
    description: "Binary blob (BLOB / BYTEA).",
    kind: "any",
    print: "skip",
    inputType: "file",
    sql: (t, name) => t.binary(name),
  },
  increments: {
    description: "Auto-increment primary key (SERIAL / AUTO_INCREMENT).",
    kind: "numeric",
    inputType: "number",
    sql: (t, name) => t.increments(name),
  },
} as const satisfies Record<string, ColumnFormatDef>;

/** Every column format, the ones apps register included. */
export const COLUMN_FORMATS: Record<string, ColumnFormatDef> = { ...CORE_FORMATS };

/**
 * Register a new column format at runtime (plugins / extensions).
 * Throws on collision — formats are append-only by design so a plugin
 * can't silently change DDL semantics for an existing key.
 */
export function registerColumnFormat(name, def) {
  if (!name || !def) throw new Error("registerColumnFormat: name and def required");
  if (COLUMN_FORMATS[name]) {
    throw new Error(`registerColumnFormat: format '${name}' already exists`);
  }
  if (typeof def.sql !== "function") {
    throw new Error(`registerColumnFormat('${name}'): def.sql must be a function`);
  }
  COLUMN_FORMATS[name] = def;
  rebuildDerivedMaps();
}

export const inputType = {};
export const COLUMN_FORMAT = {};

function rebuildDerivedMaps() {
  const it  = {};
  const cf  = {};

  for (const [key, def] of Object.entries(COLUMN_FORMATS)) {
    it[key] = def.inputType || "text";
    cf[key] = key;
  }

  for (const [key, def] of Object.entries(COLUMN_FORMATS)) {
    for (const alias of def.aliases || []) {
      const lower = alias.toLowerCase();
      it[lower] = def.inputType || "text";
      cf[lower] = key;
    }
  }

  Object.keys(inputType).forEach(k => delete inputType[k]);
  Object.assign(inputType, it);
  Object.keys(COLUMN_FORMAT).forEach(k => delete COLUMN_FORMAT[k]);
  Object.assign(COLUMN_FORMAT, cf);
}
rebuildDerivedMaps();

export function resolveColumnFormat(field) {
  const format = field?.data?.format;
  if (!format) return null;
  // An exact key wins over aliases.
  const key = String(format).toLowerCase();
  return COLUMN_FORMATS[key] ? key : COLUMN_FORMAT[key] || null;
}

/** Whether a select / connection / radio group holds several values (JSON). */
const isMultiple = (field) => [1, "1", true, "true"].includes(field?.data?.multiple);

/**
 * Format key a field's column is built with: its own format, else its
 * element's (a multiple connection holds JSON text), else data. The ORM
 * builds the column from it; definition-values.ts types the field the same way.
 */
export function resolveColumnFormatKey(field) {
  const fmt = resolveColumnFormat(field);
  if (fmt && COLUMN_FORMATS[fmt]) return fmt;
  if (field?.element === "connection" && isMultiple(field)) return "text";
  const own = elementsDict[field?.element]?.def?.format;
  return own && COLUMN_FORMATS[own] ? own : "data";
}

/**
 * Element groups: palette categories for the designer sidebar.
 *
 * Classification criteria:
 *  - layout:     pure structure — no content or semantics of its own, only arranges children.
 *  - content:    text and inline content.
 *  - media:      images, video and visual media collections.
 *  - components: prefabricated blocks with their own internal style/layout.
 *  - data:       data-driven — render entity data or external services.
 *  - meta:       no visual output; page-level configuration.
 *  - form:       writable inputs — the ONLY group that persists DB columns
 *                (see `writable`, consumed by elementsDict.isWritable).
 *
 * `label` is the display name in the designer sidebar; `writable` drives
 * persistence semantics — reclassifying an element between non-writable
 * groups is purely a UI concern and can never change the DB schema.
 */
export const ELEMENT_GROUPS = Object.freeze({
  layout:     { label: "Layout",     writable: false },
  content:    { label: "Content",    writable: false },
  media:      { label: "Media",      writable: false },
  components: { label: "Components", writable: false },
  data:       { label: "Data",       writable: false },
  meta:       { label: "Meta",       writable: false },
  form:       { label: "Form",       writable: true },
  system:     { label: "System",     writable: true },
  // Print-format building blocks. `contextOnly`: offered only by a document
  // context that lists the group (Print Format Builder) — never on pages.
  print:      { label: "Print",      writable: false, contextOnly: true },
  // Dashboard building blocks (shortcuts, KPIs, lists): offered only by the
  // Dashboard Builder context — they read desk data, never on web pages.
  desk:       { label: "Dashboard",       writable: false, contextOnly: true },
} as const);

/**
 * The palette. Writable elements declare the format of a field that sets
 * none, and `value` when their value isn't that format's (definition-values.ts
 * types fields from both). `as const` keeps it literal for TypeScript;
 * elementsDefinition is the runtime list (apps add their elements to it).
 */
export const CORE_ELEMENTS = {
  layout: [
    { element: "section", icon: "GalleryVertical", content: { label: "line" } },
    { element: "div", icon: "Box", droppable: true, content: { text: "text", label: "line" } },
    { element: "grid", icon: "LayoutGrid" },
    { element: "row", icon: "Columns2" },
    { element: "col", icon: "RectangleVertical", parent: "row" },
    { element: "panel", icon: "PanelBottom", designerClasses: "min-h-[100px] w-full", content: { title: "line", description: "text" } },
    { element: "tabs", icon: "AppWindow", content: { label: "line" } },
    { element: "tab", icon: "PanelTop", show_in_design: false, parent: "tabs", content: { label: "line" } },
    { element: "menu_content", icon: "Menu" },
    { element: "modal", icon: "AppWindowMac", content: { title: "line", description: "text", trigger_label: "line" } },
  ],
  content: [
    { element: "heading", icon: "Heading1", droppable: false, content: { text: "line" } },
    { element: "paragraph", icon: "Pilcrow", droppable: false, content: { text: "text" } },
    { element: "text_block", icon: "Type" },
    { element: "markdown", icon: "BookOpenCheck", designerOnly: true, droppable: false, markdownContent: true, content: { value: "rich", label: "line" } },
    { element: "icon", icon: "Shapes" },
    { element: "link", icon: "Link", inline: true, droppable: false, content: { label: "line" } },
    { element: "button", icon: "SquareMousePointer", inline: true, content: { label: "line", slide_text: "line", slide_confirmed_text: "line" } },
    { element: "list", icon: "ListChecks", droppable: false, content: { items: "lines" } },
    { element: "separator", icon: "SeparatorHorizontal", droppable: false, content: { label: "line" } },
    { element: "spacer", icon: "MoveVertical", droppable: false },
  ],
  media: [
    { element: "image", icon: "Image", droppable: false, content: { alt: "line" } },
    { element: "gallery", icon: "Images", designerClasses: "pt-3" },
    { element: "carousel", icon: "GalleryHorizontalEnd", designerClasses: "pt-2" },
    { element: "video_embed", icon: "MonitorPlay", droppable: false, content: { title: "line" } },
    { element: "before_after", icon: "SquareSplitHorizontal", droppable: false, content: { before_label: "line", after_label: "line" } },
    { element: "embed", icon: "Frame", droppable: false, content: { title: "line" } },
    // A place on a map: a fixed one on a page, the record's own in a form (global/geo.ts).
    { element: "map", icon: "MapPin", droppable: false },
  ],
  components: [
    { element: "feature_card", icon: "BadgeCheck", content: { title: "line", text: "text" } },
    { element: "banner", icon: "GalleryHorizontalEnd", droppable:true, backgroundLayer: true, designerClasses: "h-full w-full p-3 py-6" },
    { element: 'review', icon: "Star", content: { title: "line", description: "text", message: "text" } },
    { element: "contact_form", icon: "Contact", content: { success_message: "text", button_text: "line", reset_button_text: "line" } },
    // Public booking on a Calendar (apps/loopar/modules/calendar): free times of its business hours.
    { element: "booking", icon: "CalendarCheck", droppable: false, content: { title: "line", description: "text", success_message: "text", button_text: "line" } },
    { element: 'particles', icon: 'Sparkles' },
    // Config input of `particles`, edited from its panel — not a page block.
    { element: 'particles_settings', icon: 'Settings2', show_in_design: false },
    { element: 'example_viewer', icon: 'Scan', content: { title: "line", description: "text" } },
    { element: "accordion", icon: "ListCollapse" },
    { element: "accordion_item", icon: "ChevronsUpDown", parent: "accordion", content: { title: "line", text: "text" } },
    { element: "steps", icon: "ListOrdered", droppable: false, content: { items: "lines" } },
    { element: "stats", icon: "ChartNoAxesColumnIncreasing", droppable: false, content: { items: "lines" } },
    { element: "pricing_plan", icon: "BadgeDollarSign", droppable: false, content: { title: "line", price: "line", period: "line", text: "text", features: "lines", button_label: "line", badge: "line" } },
    { element: "business_hours", icon: "Clock", droppable: false, content: { title: "line", items: "lines", note: "line" } },
    { element: "contact_links", icon: "BookUser", droppable: false, content: { address: "line" } },
    { element: "whatsapp_button", icon: "MessageCircle", droppable: false, content: { label: "line", message: "text" } },
  ],
  data: [
    { element: 'collection', icon: "LayoutGrid", content: { title: "line", description: "text", empty_message: "line" } },
    { element: 'collection_view', icon: "LayoutGrid", show_in_design: false},
    // In a record's form: the records of another entity that point at it
    // (a client's sites), added and edited from there (core/document/related-list.ts).
    { element: "related_list", icon: "ListTree", droppable: false, content: { label: "line", empty_message: "line" } },
    { element: "entity", icon: "Code"},
    { element: "form", icon: "ClipboardList", content: { title: "line", action_text: "line", success_message: "text", error_message: "text" } },
  ],
  meta: [
  ],
  form: [
    { element: "input", icon: "RectangleEllipsis", format: "data" },
    { element: "password", icon: "KeyRound", format: "text", print: "skip" },
    { element: "date", icon: "Calendar", format: "date" },
    { element: "date_time", icon: "CalendarClock", format: "datetime" },
    { element: "time", icon: "Clock10", format: "time" },
    { element: "select", icon: "ChevronDown", format: "text", value: "options", print: "option" },
    // Records of another entity (`options` = entity name).
    { element: "connection", icon: "Cable", format: "data", value: "record", print: "option" },
    { element: "textarea", icon: "FileText", format: "longtext", print: "multiline" },
    { element: "checkbox", icon: "SquareCheck", format: "int", value: "flag", print: "bool" },
    { element: "switch", icon: "ToggleLeft", format: "int", value: "flag", print: "bool" },
    // Child rows: read (a promise of the rows) and written (the rows) differently.
    { element: "form_table", icon: "Table", format: "data", value: "rows", print: "table" },
    { element: "markdown_input", icon: "BookOpenCheck", format: "text", print: "markdown", clientOnly: true },
    { element: "file_input", icon: "FileInput", format: "longtext", print: "files" },
    { element: "image_input", icon: "FileImage", format: "longtext", print: "images" },
    { element: "color_picker", icon: "Palette", format: "text" },
    { element: "icon_input", icon: "Shapes", format: "text", print: "skip" },
    { element: "radio_group", icon: "CircleDot", format: "text", value: "options", print: "option" },
    { element: "range", icon: "SlidersHorizontal", format: "decimal" },
    { element: "rating", icon: "Star", format: "int" },
  ],
  // Writable like `form` (they persist DB columns), but framework-facing:
  // style/config inputs and system-managed fields, not fields a person fills
  // in a business form. Kept out of every AI generation context.
  system: [
    { element: "id", icon: "BookKey", format: "increments", print: "skip", show_in_design: false },
    { element: "tailwind", icon: "SiTailwindcss", format: "longtext", print: "skip" },
    // ownsDraft: keeps its own unsaved-work persistence (undo history, server
    // base hash, conflict UI) — the generic form draft must leave it alone.
    // Its value: the structure's JSON text or its parsed nodes.
    { element: "designer", icon: "Brush", format: "longtext", value: "structure", print: "skip", ownsDraft: true },
    { element: "slot", icon: "Plug", format: "data", print: "skip" },
    { element: "metadata", icon: "Code", format: "json", print: "keyvalue" },
    // Element Editor only: picks another field of the form being designed.
    { element: "form_field", icon: "ListTree", format: "text", show_in_design: false },
  ],
  // Read the record being printed (src/document/print/record.jsx); outside a
  // print they render a design placeholder.
  print: [
    { element: "letterhead", icon: "Building2", droppable: false },
    { element: "doc_header", icon: "Heading", droppable: false },
    { element: "doc_field", icon: "Tag", droppable: false },
    { element: "doc_table", icon: "Table", droppable: false },
    { element: "doc_section", icon: "LayoutPanelTop" },
    { element: "doc_body", icon: "LayoutList", droppable: false },
    { element: "page_break", icon: "SeparatorHorizontal", droppable: false },
  ],
  // Read through the Dashboard's controller (core/document/dashboard.ts),
  // filtered by the viewer's permissions.
  desk: [
    { element: "shortcut", icon: "SquareArrowOutUpRight", droppable: false },
    { element: "number_card", icon: "Hash", droppable: false },
    { element: "quick_list", icon: "ListOrdered", droppable: false },
    { element: "module_cards", icon: "LayoutGrid", droppable: false },
    { element: "app_links", icon: "LayoutList", droppable: false },
    { element: "chart", icon: "ChartColumn", droppable: false },
    { element: "setup_checklist", icon: "ListChecks", droppable: false },
    { element: "recent_documents", icon: "History", droppable: false },
    { element: "desk_greeting", icon: "Hand", droppable: false },
    { element: "system_stats", icon: "Gauge", droppable: false },
    { element: "activity_feed", icon: "Activity", droppable: false },
  ]
} as const satisfies Record<string, readonly ElementDefinition[]>;

export const elementsDefinition: Record<string, ElementDefinition[]> = Object.fromEntries(
  Object.entries(CORE_ELEMENTS).map(([group, elements]) => [group, [...elements]]),
);

const makeDef = (element: ElementDefinition, group: string): { def: ElementDef } => ({
  def: {
    ...element,
    group,
    isWritable: ELEMENT_GROUPS[group]?.writable === true,
    droppable: element.droppable,
    designerClasses: element.designerClasses ?? null,
  }
});

/** `INPUT`, `SELECT`… — read-only globals naming each element. */
const defineElementConst = (name) => {
  const key = name.toUpperCase();
  if (global[key]) return;
  Object.defineProperty(global, key, {
    get: () => name,
    set: () => {
      throw (name + ' is a Safe CONST and cannot be re-declared.')
    }
  });
};

// Mutable only through registerElements (app-provided elements).
export const elementsDict = Object.entries(elementsDefinition).reduce<Record<string, { def: ElementDef }>>((acc, [key, value]) => {
  value.forEach(element => {
    acc[element.element] = makeDef(element, key);
  });

  return acc;
}, {});

/** Markdown page content: its value is markdown in the designer and HTML once the server renders it. */
export const isMarkdownContent = (element) => elementsDict[element]?.def?.markdownContent === true;

global.elementIsDroppable = (element) => {
  const def = elementsDict[element]?.def;
  if (!def) return false;
  return !def.isWritable && def.droppable !== false;
};

export const elementsNames = Object.values(elementsDefinition).flat().map(element => {
  defineElementConst(element.element);
  return element.element;
});

/**
 * Elements an app ships in `apps/<app>/elements/` (elements.json holds the
 * definitions, `<element>.jsx` each component). Registered on the server at
 * build time and in the browser by the components loader. Each definition
 * needs `element` and a non-writable `group`; `app` scopes it in the palette
 * to tenants that have that app installed. Core elements are never replaced.
 * Idempotent.
 */
export function registerElements(definitions = [], app = null) {
  for (const raw of Array.isArray(definitions) ? definitions : []) {
    const { group, ...element } = raw || {};
    if (!element.element || !ELEMENT_GROUPS[group] || ELEMENT_GROUPS[group].writable) continue;
    const existing = elementsDict[element.element]?.def;
    if (existing && !existing.app) continue;

    const def = { ...element, ...(app ? { app } : {}) };
    const list = elementsDefinition[group];
    const at = list.findIndex(e => e.element === def.element);
    at >= 0 ? (list[at] = def) : list.push(def);
    elementsDict[def.element] = makeDef(def, group);
    if (!elementsNames.includes(def.element)) elementsNames.push(def.element);
    defineElementConst(def.element);
  }
}

class DataInterface {
  declare value: any;
  /** The record's other field values (conditions). */
  declare values: Record<string, unknown>;
  #element: any = null;

  /** `values`: the other fields of the record, for conditions (`required_on`). */
  constructor(element, value, values: Record<string, any> = {}) {
    this.#element = element;
    this.value = value;
    this.values = values || {};
  }

  get data() {
    return this.#element.data || this.#element;
  }

  debugText(text) {
    return text.replace(/_/g, ' ').replace(/-/g, ' ').replace(/\b\w/g, l => l.toUpperCase()).replace(/\s/g, '');
  }

  replaceUnderscore(text) {
    return text.replace(/_/g, ' ');
  }

  replaceSpace(text) {
    return text.replace(/ /g, '_');
  }

  get element() {
    const def = this.#element.props?.def || this.#element.def || this.#element || {};
    return def.element;
  }

  /**
   * The field's format check (COLUMN_FORMATS[format].validate). Elements whose
   * value isn't their format's (checkbox, select…) have none.
   */
  validatorRules() {
    const field = { element: this.element, data: this.data };
    if (elementsDict[field.element]?.def?.value) return { valid: true };
    const validate = COLUMN_FORMATS[resolveColumnFormatKey(field)]?.validate;
    if (!validate) return { valid: true };
    // Every check is regex-based and only meaningful for short values. Bounding
    // the length BEFORE running any regex neutralizes catastrophic backtracking
    // (ReDoS) — these checks also run server-side on attacker-controlled input
    // (publicActionSubmitForm).
    if (String(this.value).length > 2048) return { valid: false, message: 'Value is too long' };
    const result = validate(this.value);
    return result === true ? { valid: true } : { valid: false, message: result };
  }

  isEmptyValue() {
    // 0 and false are real values (numeric/boolean fields), not "empty".
    if (this.value === 0 || this.value === false) return false;
    // A multiple with no values stores an empty JSON list.
    if ([true, 'true', 1, '1'].includes(this.data.multiple) && multipleValues(this.value).length === 0) return true;

    return typeof this.value === "undefined" ||
      this.value === null ||
      ["null", "undefined"].includes(this.value) ||
      (this.value || "").toString().trim().length === 0;
  }

  get isRequired() {
    if ([true, 'true', 1, '1'].includes(this.data.required)) return true;
    const condition = String(this.data.required_on ?? "").trim();
    return condition ? evaluateCondition(condition, this.values) : false;
  }

  /** min_length / max_length / pattern authored on the field; min/max values of a multiple. */
  validatorConstraints() {
    if ([true, 'true', 1, '1'].includes(this.data.multiple)) {
      const count = multipleValues(this.value).length;
      const minItems = parseInt(this.data.min_items, 10);
      const maxItems = parseInt(this.data.max_items, 10);
      if (!Number.isNaN(minItems) && minItems > 0 && count < minItems) {
        return { valid: false, message: __("{0} needs at least {1} values", [this.__label(), minItems]) };
      }
      if (!Number.isNaN(maxItems) && maxItems > 0 && count > maxItems) {
        return { valid: false, message: __("{0} allows at most {1} values", [this.__label(), maxItems]) };
      }
      return { valid: true, message: "" };
    }

    const text = String(this.value ?? "");
    const min = parseInt(this.data.min_length, 10);
    const max = parseInt(this.data.max_length, 10);
    if (!Number.isNaN(min) && min > 0 && text.length < min) {
      return { valid: false, message: __("{0} must have at least {1} characters", [this.__label(), min]) };
    }
    if (!Number.isNaN(max) && max > 0 && text.length > max) {
      return { valid: false, message: __("{0} must have at most {1} characters", [this.__label(), max]) };
    }
    const pattern = String(this.data.pattern ?? "").trim();
    if (pattern) {
      let re = null;
      try { re = new RegExp(`^(?:${pattern})$`); } catch { re = null; }
      if (re && text.length <= 2048 && !re.test(text)) {
        return { valid: false, message: this.data.pattern_message ? __(this.data.pattern_message) : __("{0} has an invalid format", [this.__label()]) };
      }
    }
    return { valid: true, message: "" };
  }

  validatorRequired() {
    const required = this.isRequired;
    // A checkbox or switch the website requires (a consent) must be on: for
    // any other required checkbox 0 is a value, like for numbers.
    const consent = [true, 'true', 1, '1'].includes(this.data.required_on_website);
    if (required && consent && ['checkbox', 'switch'].includes(this.element)) {
      return {
        valid: [true, 'true', 1, '1'].includes(this.value),
        message: __("{0} is required", [this.__label()])
      }
    }
    return {
      valid: !required || !this.isEmptyValue(),
      message: __("{0} is required", [this.__label()])
    }
  }

  validate() {
    const validatorRequired = this.validatorRequired();

    if (!validatorRequired.valid) {
      return this.#validatorMessage(validatorRequired);
    }

    // Accept both spellings: the designer's metaField switch is declared as
    // `not_validate_type` (input.jsx) while this check used `no_validate_type`.
    if (this.data.no_validate_type || this.data.not_validate_type) {
      return { valid: true, message: '' };
    }

    // An empty optional value has nothing to type-check: without this guard
    // an empty non-required email/phone/number field failed its format regex
    // ("'' is not a valid value...") and blocked the whole submission.
    if (this.isEmptyValue()) {
      return { valid: true, message: '' };
    }

    const constraints = this.validatorConstraints();
    if (!constraints.valid) return this.#validatorMessage(constraints);

    const validatorRules = this.validatorRules();

    // Keep the rule's specific message ("Invalid email address") and add the
    // field for context, instead of the raw "'<value>' is not a valid value".
    if (!validatorRules.valid) {
      validatorRules.message = validatorRules.message
        ? `${this.__label()}: ${__(validatorRules.message)}`
        : __("'{0}' is not a valid value in {1}", [this.value, this.__label()]);
    }

    return this.#validatorMessage(validatorRules);
  }

  #validatorMessage(validator) {
    return {
      valid: validator.valid,
      message: validator.message
    }
  }

  __label() {
    if (this.data.label) return __(this.data.label);
    const name = String(this.data.name || "").replace(/_/g, " ").trim();
    return __(name ? name.charAt(0).toUpperCase() + name.slice(1) : "This field");
  }
}

/** Values of a `multiple` select / connection / radio group (stored as a JSON array). */
export function multipleValues(value) {
  if (Array.isArray(value)) return value.map(String);
  if (value === null || value === undefined || value === "") return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.map(String) : [String(parsed)];
  } catch {
    return [String(value)];
  }
}

export const dataInterface = (element, value, values: Record<string, any> = {}) => {
  return new DataInterface(element, value, values);
}

global.ELEMENT_DEFINITION = function (element, or = null) {
  return (elementsDict[element] || elementsDict[or])?.def || new Error('Element ' + element + ' not found');
}

global.fieldIsWritable = (field) => {
  return elementsDict[field.element]?.def?.isWritable;
}

/**
 * A writable field that keeps a column in its table. Virtual fields
 * (`data.virtual`) are writable inputs of the document — shown, read-only —
 * but are computed on every read and never stored (global/formula.ts).
 */
global.fieldHasColumn = (field) => {
  return !!fieldIsWritable(field) && ![1, "1", true, "true"].includes(field?.data?.virtual);
}

/**
 * Document contexts — allowlists by GROUP, not blacklists by element.
 *
 * One context describes what a document type can hold, and drives BOTH:
 *  - the AI structure generator (`aiGroups` + `extra`, minus `exclude`), and
 *  - the designer's element palette (`paletteGroups` + `extra` + `paletteExtra`).
 *
 * The palette is a superset of the AI allowlist: a human may drag `system`
 * elements (id, padding, tailwind, designer…), the AI never authors them.
 * Any new element is therefore excluded from these documents by default
 * unless it lands in an allowed group — the inverse (and safer) failure
 * mode of the old SECTION/FORM blacklist.
 *
 * Document types with no matching context (pages): the palette shows every
 * group, and the AI gets everything minus the `system` group.
 */
const DOCUMENT_CONTEXTS: Readonly<Record<string, DocumentContext>> = Object.freeze({
  form: {
    documentTypes: ["Form Builder", "Entity", "Contact Form Builder"],
    // Minimal structure a form needs: grid + tabs. No section/card/banner/etc.
    extra: ["row", "col", "tabs", "tab"],
    // Offered to a human only: grouping, navigation and controller actions.
    // None of them is writable, so they never become a column or a value.
    paletteExtra: ["panel", "div", "link", "button", "map", "related_list"],
    aiGroups: ["form"],
    paletteGroups: ["form", "system"],
  },
  print: {
    documentTypes: ["Print Format Builder"],
    extra: [],
    aiGroups: ["layout", "content", "print"],
    paletteGroups: ["layout", "content", "media", "print"],
  },
  desk: {
    documentTypes: ["Dashboard Builder", "Dashboard"],
    extra: [],
    // What a dashboard is made of leads the palette.
    paletteFirst: "desk",
    aiGroups: ["layout", "content", "desk"],
    paletteGroups: ["layout", "content", "media", "desk"],
  },
});

/** Groups that only a context listing them may offer (see ELEMENT_GROUPS.print). */
const isContextOnly = (group) => ELEMENT_GROUPS[group]?.contextOnly === true;

const contextFor = (document_type) =>
  Object.values(DOCUMENT_CONTEXTS)
    .find(c => c.documentTypes.includes(document_type)) || null;

/** "form" | "print" | "desk" for documents rendered inside the desk; null for web pages. */
export const documentContextName = (document_type) =>
  Object.entries(DOCUMENT_CONTEXTS)
    .find(([, c]) => c.documentTypes.includes(document_type))?.[0] || null;

const aiAllowedElements = (document_type) => {
  const ctx = contextFor(document_type);

  const allowed = new Set(ctx?.extra || []);
  for (const [el, { def }] of Object.entries(elementsDict)) {
    if (ctx ? ctx.aiGroups.includes(def.group) : (def.group !== "system" && !isContextOnly(def.group))) {
      allowed.add(el);
    }
  }
  for (const el of ctx?.exclude || []) allowed.delete(el);

  return elementsNames.filter(e => allowed.has(e));
};

/**
 * Grouped element definition for the designer sidebar, filtered by the
 * document being designed. Keeps elementsDefinition's group order (after the
 * context's `paletteFirst`) and element objects; groups left with no elements are dropped.
 */
export const paletteDefinition = (document_type, installedApps = null) => {
  const ctx = contextFor(document_type);
  // App-provided elements only where their app is installed.
  const ofInstalledApps = (elements) => installedApps
    ? elements.filter(e => !e.app || installedApps.includes(e.app))
    : elements;

  if (!ctx) {
    return Object.fromEntries(
      Object.entries(elementsDefinition)
        .filter(([group]) => !isContextOnly(group))
        .map(([group, elements]) => [group, ofInstalledApps(elements)])
    );
  }

  const groups = ctx.paletteGroups || ctx.aiGroups;
  const extra = new Set([...(ctx.extra || []), ...(ctx.paletteExtra || [])]);

  const first = ([group]: [string, unknown]) => (group === ctx.paletteFirst ? 0 : 1);
  return Object.entries(elementsDefinition).sort((a, b) => first(a) - first(b)).reduce((acc, [group, elements]) => {
    const list = ofInstalledApps(groups.includes(group)
      ? elements
      : elements.filter(e => extra.has(e.element)));
    if (list.length) acc[group] = list;
    return acc;
  }, {});
};

// JSON Schema for the generated structure — one source for OpenAI structured
// outputs (json_schema) and Chrome's Prompt API (responseConstraint).
export const AIStructureSchema = (document_type) => {
  const elements = aiAllowedElements(document_type);
  const formats = [...new Set(Object.keys(inputType))];
  const nullable = (type) => ({ type: [type, "null"] });

  return {
    name: "doc_structure",
    schema: {
      type: "object",
      additionalProperties: false,
      properties: {
        elements: { type: "array", items: { "$ref": "#/$defs/element" } }
      },
      required: ["elements"],
      "$defs": {
        element: {
          type: "object",
          additionalProperties: false,
          properties: {
            element: { type: "string", enum: [...elements] },
            // node: only echoed back when editing an existing design; null for new elements
            node: nullable("string"),
            data: {
              type: "object",
              additionalProperties: false,
              properties: {
                name: { type: "string" },
                label: { type: "string" },
                format: { type: ["string", "null"], enum: [...formats, null] },
                options: nullable("string"),
                placeholder: nullable("string"),
                required: nullable("boolean"),
                // Content vocabulary shared by every element (see `content` in the definitions).
                title: nullable("string"),
                text: nullable("string"),
                description: nullable("string"),
                items: nullable("string"),
                value: nullable("string"),
                level: { type: ["string", "null"], enum: ["h1", "h2", "h3", "h4", "h5", "h6", null] }
              },
              required: ["name", "label", "format", "options", "placeholder", "required", "title", "text", "description", "items", "value", "level"]
            },
            elements: { type: "array", items: { "$ref": "#/$defs/element" } }
          },
          required: ["element", "node", "data", "elements"]
        }
      }
    }
  };
};

// Normalizes an AI-generated structure before it enters the designer: strips
// nulls/empties, coerces booleans to 1/0, drops duplicated node keys.
export const sanitizeAIStructure = (structure, seen = new Set()) => {
  if (!Array.isArray(structure)) return [];

  return structure.map((el) => {
    if (!el || typeof el !== "object" || !el.element) return null;

    const data: Record<string, any> = {};
    for (const [k, v] of Object.entries(el.data || {})) {
      if (v == null || v === "") continue;
      data[k] = typeof v === "boolean" ? (v ? 1 : 0) : v;
    }

    // `label` is the text of controls and fields only: elements whose content
    // has no label (headings, cards…) don't keep the one the schema forces.
    const def = elementsDict[el.element]?.def;
    if (def && !def.isWritable && !(def.content && "label" in def.content)) delete data.label;

    const out: { element: string; data: Record<string, any>; node?: string; elements?: unknown[] } = { element: el.element, data };

    if (typeof el.node === "string" && el.node && !seen.has(el.node)) {
      out.node = el.node;
      seen.add(el.node);
    }

    const children = sanitizeAIStructure(el.elements || [], seen);
    if (children.length) out.elements = children;

    return out;
  }).filter(Boolean);
};

export const AIPrompt = (prompt, document_type, current = null) => {
  const exampleJSON = [
    {
      element: "row",
      elements: [
        {
          element: "col",
          elements: [
            {
              element: "input",
              data: {
                label: "Name",
                name: "name"
              }
            },
            {
              element: "input",
              data: {
                label: "Input 1",
                name: "input1"
              }
            }
          ]
        },
        {
          element: "col",
          elements: [
            {
              element: "input",
              data: {
                label: "Input 2",
                name: "input2"
              }
            },
            {
              element: "input",
              data: {
                label: "Input 3",
                name: "input3"
              }
            }
          ]
        }
      ],
    }
  ];

  const elements = aiAllowedElements(document_type);
  // Which texts each allowed element shows, from its content schema.
  const contentGuide = elements
    .map((name) => {
      const content = elementsDict[name]?.def?.content;
      return content ? `${name}: ${Object.keys(content).filter((p) => ["title", "text", "label", "description", "items", "value"].includes(p)).join(", ")}` : null;
    })
    .filter((line) => line && !line.endsWith(": "))
    .join("; ");

  const editInstructions = current ? `
        You will receive the CURRENT design. Apply the request to it and return the FULL updated design:
        keep the "node" value of every element you keep, set "node" to null on new elements, and omit elements the request removes.` : "";

  const userContent = current
    ? `Current design:\n${JSON.stringify(current)}\n\nApply the following request to the current design:"${prompt}"`
    : `Resolve the following request:"${prompt}"`;

  return {
    system: {
      role: 'developer',
      content:
        `You are a strict JSON generator: example: ${JSON.stringify(exampleJSON)}. ALWAYS output valid JSON ONLY, nothing else (no commentary, no trailing commas, no explanation). If you cannot produce valid JSON, output {"error":"<short description>"} only.
        All elements MUST be objects with keys: "element" (string), data (object) {label, name}. If the element can have children, include an "elements" array. Follow the exact structure shown in examples.
        Use strict the following elements only: ${elements.join(",")}.
        If you need to use a element like: ${ [...new Set(Object.keys(inputType))].join(", ")} strict use element="input" and set format in data.format: ${ [...new Set(Object.keys(inputType))].join(", ")}.
        Use element="select" for a fixed list (options: one per line, value:Label) and element="connection" for records of another entity (options: the entity name).
        Visible texts use one vocabulary: "title" = main text of a block, "text" = body text, "label" = text of a control or form field, "description" = secondary text, "items" = a list (one entry per line), "value" = Markdown. A heading also takes "level" (one h1 per page). Texts per element: ${contentGuide}.${editInstructions}
        `,
    },
    user: {
      content: userContent
    }
  }
}

export const GlobalEnvironment = () => {
  global.VALIDATION_ERROR = { code: 400, title: 'Validation error' };
  global.NOT_FOUND_ERROR = { code: 404, title: 'Not found' };
  global.INTERNAL_SERVER_ERROR = { code: 500, title: 'Internal server error' };
  global.UNAUTHORIZED_ERROR = { code: 401, title: 'Unauthorized' };
  global.FORBIDDEN_ERROR = { code: 403, title: 'Forbidden' };
  global.BAD_REQUEST_ERROR = { code: 400, title: 'Bad request' };
  global.CONFLICT_ERROR = { code: 409, title: 'Conflict' };
  global.NOT_ACCEPTABLE_ERROR = { code: 406, title: 'Not acceptable' };
  global.UNPROCESSABLE_ENTITY_ERROR = { code: 422, title: 'Unprocessable entity' };
  global.SERVICE_UNAVAILABLE_ERROR = { code: 503, title: 'Service unavailable' };
  global.INTERNAL_SERVER_ERROR = { code: 500, title: 'Internal server error' };
  global.NOT_IMPLEMENTED_ERROR = { code: 501, title: 'Not implemented' };
  global.GATEWAY_TIMEOUT_ERROR = { code: 504, title: 'Gateway timeout' };
  global.UNSUPPORTED_MEDIA_TYPE_ERROR = { code: 415, title: 'Unsupported media type' };
  global.LENGTH_REQUIRED_ERROR = { code: 411, title: 'Length required' };
  global.REQUEST_ENTITY_TOO_LARGE_ERROR = { code: 413, title: 'Request entity too large' };
  global.REQUEST_URI_TOO_LONG_ERROR = { code: 414, title: 'Request URI too long' };
}