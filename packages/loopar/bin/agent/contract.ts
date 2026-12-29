/**
 * What this Loopar and Loopar Studio say to each other. Studio is a
 * project of its own: one program for every Loopar of the machine, each with its own
 * version: it never loads their code, only asks through here.
 *
 *   bun packages/loopar/bin/agent.ts <op> '<json>'   → the last line it prints is a Reply
 *
 * Besides, straight from the project's folder: the supervisor's socket
 * (`ping`, `stats`), its logs and the source files.
 *
 * It only grows, and Studio has a copy. Adding an op or a field changes nothing; what an older
 * Builder counts on isn't renamed nor taken away without raising CONTRACT.
 */
export const CONTRACT = 1;

export type Reply<T = unknown> = { agent: number; ok: true; result: T } | { agent: number; ok: false; error: string; code?: string };

export interface Site { name: string; domain: string; url: string; on: boolean; controlPlane: boolean }

export interface About {
  contract: number;
  version: string;
  mode: "development" | "production";
  /** Apps aren't changed here: only where they are developed. */
  locked: boolean;
  port: number;
  /** The ports of its front door; null: only `port`. */
  edge: { http: number; https: number | null } | null;
  sites: Site[];
  /** `check` also knows the framework itself, as the app "loopar". */
  framework?: boolean;
}

export interface Problem { file: string; line: number; text: string }
export interface CheckResult { name: "types" | "layers" | "tests"; ok: boolean; note: string; problems: Problem[]; output?: string }

export interface CodeTypes { project: "client" | "server"; files: { path: string; content: string; hash: string }[]; modules: Record<string, string> }

export interface Account { name: string; author: { name: string; email: string } }

/** What a plan makes, for the terminal: the plan itself comes back as it was given. */
export interface PlanView { summary: string; next: string; app: string; apps: string[]; modules: string[]; entities: { name: string; new: boolean; purpose: string; fields: string[] }[]; pages: string[]; /** Apps it comes to require, and fields it takes away with what they hold. */ needs?: string[]; removes?: string[] }
export interface Checked { problems: string[]; plan: unknown; view: PlanView | null }
/** `app`: the one it is for, when it was asked for one that exists. */
export interface Kit { app?: string; site: string; system: string; tools: any[]; proposes: string }
export interface Built { made: string[]; failed: { name: string; error: string } | null; undo: string | null; site: string }

/** Each op, with what it takes and what it gives back. */
export interface Ops {
  about: [Record<string, never>, About];
  start: [Record<string, never>, true];
  stop: [Record<string, never>, true];
  restart: [Record<string, never>, true];
  /** null: the app has none (tests). */
  check: [{ app: string; what: CheckResult["name"] }, CheckResult | null];
  "has-tests": [{ app: string }, boolean];
  /** What an editor needs to check a file as it is being written: the sources its imports reach. `known`: the ones it has, by hash. */
  "code-types": [{ file: string; content: string; known?: Record<string, string> }, CodeTypes];
  configure: [{ port?: number; edge?: boolean }, true];
  /** From here on, the server has to be running. */
  account: [{ app: string }, { account: Account | null }];
  push: [{ app: string }, { message: string }];
  /** The cookies of a session of a few minutes, to look at the desk of a site: only in development. */
  visit: [{ site: string }, { cookies: Record<string, string>; until: number }];
  /** Making apps, as the desk's assistant does: what the model is told, its tools, and building what was approved. With `app`: what that one lacks. */
  "build-kit": [{ app?: string }, Kit];
  "build-tool": [{ site: string; name: string; args: any }, unknown];
  "build-check": [{ site: string; plan: any; app?: string }, Checked];
  build: [{ site: string; plan: any }, Built];
  "build-undo": [{ site: string; id: string }, { undone: string[] }];
}
