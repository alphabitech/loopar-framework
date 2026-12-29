import { useSyncExternalStore } from "react";
import type { Subject } from "./assistant-about";

/** A plan as the server sends it (core/entities/entity/plan-spec.ts). */
export interface PlanField {
  name: string; label?: string; type?: string; options?: string[]; entity?: string; required?: boolean; section?: string;
  unique?: boolean; in_list?: boolean; read_only?: boolean; default?: string; description?: string; formula?: string;
}
export interface PlanEntity {
  action: "create" | "edit"; name: string; module?: string; purpose?: string; is_child?: boolean; is_single?: boolean; naming_series?: string; fields: PlanField[];
  arrange?: { title?: string; rows: string[][] }[];
  losses?: { field: string; label: string; records: number; usages: string[] }[];
}
export interface PlanPage { action: "create" | "edit"; name: string; module?: string; purpose?: string; menu?: string; elements: any[] }
export interface PlanCode {
  entity: string; file: string; purpose?: string; created: boolean; server: boolean;
  diff?: { t: " " | "+" | "-" | "…"; s: string }[];
}
export interface Plan {
  summary: string;
  next?: string;
  apps: { name: string; description?: string; has_website?: boolean; requires?: string[] }[];
  modules: { name: string; app: string; label?: string }[];
  requires?: { app: string; needs: string[] }[];
  entities: PlanEntity[];
  pages: PlanPage[];
  code: PlanCode[];
  /** Made from a design not saved: only seen in the designer. */
  unsaved?: boolean;
  /** Of the one being created in the designer. */
  fresh?: boolean;
}
export interface Built { kind: "app" | "module" | "entity" | "page" | "code"; name: string; action: "create" | "edit"; file?: string }

/** A message of a conversation, as the server keeps it (ai/conversations.ts). */
export interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  plan?: Plan;
  /** The plan can't be built from here any more. */
  closed?: boolean;
  discarded?: boolean;
  /** It was put in the designer. */
  designed?: boolean;
  uncommitted?: string[];
  /** What the plan changes and somebody changed after it was made. */
  changed?: string[];
  /** Here: the page in the designer isn't the one the plan was made from. */
  stale?: boolean;
  built?: Built[];
  undo?: string;
  /** Server code was saved and the core running now doesn't have it. */
  restart?: boolean;
  next?: string;
  error?: boolean;
  auto?: boolean;
  stopped?: boolean;
  at?: string;
  activity?: Activity;
  files?: string[];
  /** Reports to save or not (ai/report-helper.ts). */
  proposal?: { reports: { title: string; description?: string; update?: string; /** What to say when nothing matches, and whether nothing did. */ if_none?: string; none?: boolean }[]; dashboard?: { name: string; action: "create" | "add" } };
  saved?: { reports: { name: string; title: string }[]; dashboard?: string };
  /** To be done with a button (ai/prepared-actions.ts), and what was done. */
  prepared?: { action: string; done?: { document: string; name: string; title: string; link?: string; said: string[] } };
  /** Who answered, when it isn't the one for everybody (ai/agents.ts). */
  by?: string;
  /** Files given with it (ai/attachments.ts). */
  attached?: Attached[];
  /** Code files that were in the editor. */
  code?: string[];
}
export interface Attached { id: string; name: string; kind: "image" | "pdf" | "sheet"; pages?: number; rows?: number; /** Of the browser, while it is the one that gave it. */ picture?: string }
/** What an app lets it prepare (core/document/assistant-actions.ts). Its card is asked for apart. */
export interface CardField { key: string; label: string; kind: "choice" | "number" | "text" | "long" | "shown"; value: string; options?: { value: string; label: string }[]; note?: string }
export interface CardButton { step: string | null; label: string; primary?: boolean; disabled?: string }
export interface Card {
  title: string; fields: CardField[]; rows: { fields: CardField[]; amount?: string }[];
  totals: { label: string; value: string; strong?: boolean }[]; missing: string[]; notes?: string[]; buttons: CardButton[];
}
/** What it is for: building in the site, or reports and help for who uses it. */
export type Kind = "build" | "help";
/** What was done to answer. */
export interface Activity { seconds: number; steps: { t: number; text: string; said?: boolean; aside?: boolean }[] }
/** `included`: the one of the plan, which has no name here. */
export interface Model { name: string; provider: string | null; included?: boolean }

/**
 * The assistant's panel in this tab: whether it is open and which
 * conversation it shows, kept through a reload. What was said is the
 * server's.
 */
/** Where it is: beside the page, in a window over it, or the whole screen. */
export type View = "side" | "window" | "full";
const VIEWS: View[] = ["side", "window", "full"];

interface State {
  open: boolean;
  view: View;
  kind: Kind;
  /** help: the saved report it talks about, until another conversation starts. */
  report: string | null;
  name: string | null;
  /** Of the conversation, and what it is about. */
  title: string | null;
  about: Subject | null;
  /** What was on the screen when it came to be the one shown; "*": whatever is there now. */
  group: string | null;
  /** It stays, whatever is on the screen. */
  pinned: boolean;
  /** The one another screen took the place of. */
  before: { name: string; title: string } | null;
  messages: Message[];
  /** Who answers it: chosen when it starts. */
  model: Model | null;
  /** The agent chosen (ai/agents.ts); null: the one for everybody. */
  agent: string | null;
  job: Record<string, any> | null;
  /** What is being written: another panel may take its place meanwhile. */
  draft: string;
}

const KEY = "loopar-assistant";
const EMPTY: State = { open: false, view: "side", kind: "build", report: null, name: null, title: null, about: null, group: null, pinned: false, before: null, messages: [], model: null, agent: null, job: null, draft: "" };
const listeners = new Set<() => void>();
let state = EMPTY;
let loaded = false;

const load = () => {
  if (loaded) return;
  loaded = true;
  try {
    const { open, name, view, kind, group, pinned } = JSON.parse(sessionStorage.getItem(KEY) || "{}");
    state = { ...EMPTY, open: open === true, view: VIEWS.includes(view) ? view : "side", kind: kind === "help" ? "help" : "build", name: typeof name === "string" ? name : null, group: typeof group === "string" ? group : null, pinned: pinned === true };
  } catch { /* a private window: nothing kept */ }
};

export function setAssistant(next: Partial<State> | ((s: State) => Partial<State>)) {
  load();
  state = { ...state, ...(typeof next === "function" ? next(state) : next) };
  try { sessionStorage.setItem(KEY, JSON.stringify({ open: state.open, view: state.view, kind: state.kind, name: state.name, group: state.group, pinned: state.pinned })); } catch { /* full or blocked */ }
  listeners.forEach((fn) => fn());
}

/** Another conversation. */
export const NEW = { name: null, title: null, about: null, group: null, pinned: false, before: null, messages: [], model: null, agent: null, job: null, report: null };
/** A new conversation about a saved report. */
export const askAbout = (report: string) => setAssistant({ ...NEW, group: "*", open: true, kind: "help", report });
/** A new conversation with one of the agents. */
export const askAgent = (kind: Kind, agent: string) => setAssistant({ ...NEW, group: "*", open: true, kind, agent });

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  // After hydration: the server renders it closed.
  if (!loaded) { load(); queueMicrotask(fn); }
  return () => { listeners.delete(fn); };
};

/** It has the dock's room: the panels of the screen wait (components/dock). */
const docked = () => state.open && state.view === "side";
export const useAssistantDocked = () => useSyncExternalStore(subscribe, docked, () => false);
/** Another panel comes to the dock. */
export const leaveDock = () => { if (docked()) setAssistant({ open: false }); };

export const assistantNow = () => state;
export const useAssistant = () => useSyncExternalStore(subscribe, () => state, () => EMPTY);
