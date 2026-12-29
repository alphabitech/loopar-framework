/**
 * Loopar supervisor — shared definitions for the daemon and its clients.
 *
 * One small daemon per project keeps the core (and helpers such as
 * build-watch) running: restarts them when they crash, writes their
 * stdout/stderr to time-stamped, rotated log files, relays IPC messages and
 * reloads the core without downtime (Linux, production). Everything lives
 * under <project>/.loopar/, so two installs on one machine never see each
 * other. Outside it, systemd / launchd only keep the daemon itself alive
 * (`bun loopar supervisor install`, see service.ts).
 *
 * Wire format: newline-delimited JSON over a unix socket.
 *   request   { id, cmd, ...args }
 *   response  { id, ok: true, result } | { id, ok: false, error, code? }
 *   event     { event: 'message', name, data }   (after `subscribe`)
 *
 * Loopar Studio reads the socket and the logs of any Loopar from outside, with
 * its own version of this: `ping`, `stats` and the log files only grow
 * (../agent/contract.ts).
 */
import path from 'node:path';

export const projectPath = process.cwd();
export const projectName = path.basename(projectPath);

export const STATE_DIR = path.join(projectPath, '.loopar');
export const SOCKET_PATH = path.join(STATE_DIR, 'supervisor.sock');
export const PID_PATH = path.join(STATE_DIR, 'supervisor.pid');
export const DUMP_PATH = path.join(STATE_DIR, 'supervisor-dump.json');
/** PIDs of the running children: a daemon that starts finds leftovers of one that died hard. */
export const CHILDREN_PATH = path.join(STATE_DIR, 'children.json');
/** Held by the running daemon for as long as it lives: one per project. */
export const LOCK_PATH = path.join(STATE_DIR, 'supervisor.lock');
export const LOG_DIR = path.join(STATE_DIR, 'logs');
export const DAEMON_SCRIPT = path.join(import.meta.dirname, 'daemon.ts');

/** Exit code that asks the boot service (systemd / launchd) for a new daemon; 0 stays down. */
export const SERVICE_RESTART_CODE = 75;
/** Error code of a command sent to a daemon that is ending. */
export const SHUTTING_DOWN = 'SHUTTING_DOWN';

/** Every log line starts with this stamp (parsed by core/logging/tenant-log.ts STAMP_RE). */
export const LOG_DATE_FORMAT = 'YYYY-MM-DD HH:mm:ss.SSS';

export type ProcessStatus = 'launching' | 'online' | 'stopping' | 'stopped' | 'errored';

/** What a managed process is. Only `name` and `script` are required. */
export interface ProcessConfig {
  name: string;
  script: string;
  args?: string[];
  cwd?: string;
  /** Executable that runs `script`; defaults to the runtime running the daemon (Bun). */
  interpreter?: string;
  env?: Record<string, string | number | boolean>;
  /**
   * Stay 'launching' until the child sends 'ready'. Past `listenTimeout`, a
   * start takes it as online; an overlap reload gives up on it instead (the
   * current process keeps serving).
   */
  waitReady?: boolean;
  listenTimeout?: number;
  /** Grace period between SIGINT and SIGKILL when stopping. */
  killTimeout?: number;
  /**
   * false: never restarted, nor brought back by `resurrect` — a one-shot job
   * (the build). Its exit code says how it ended.
   */
  autorestart?: boolean;
  /**
   * Reload by overlap: the new process starts while the old one still serves
   * (it shares the port, Bun.serve reusePort), takes over once 'ready', then
   * the old one drains. Without it a reload is a stop + start.
   */
  overlapReload?: boolean;
}

export interface ProcessInfo {
  name: string;
  status: ProcessStatus;
  pid: number | null;
  restarts: number;
  startedAt: number | null;
  /** How the last child ended (null while it runs or before it ever exited). */
  exitCode: number | null;
  exitSignal: string | null;
  exitedAt: number | null;
  /** Exits nobody asked for (crashes), and the last one — `restarts` also counts the asked ones. */
  crashes: number;
  lastCrash: { at: number; code: number | null; signal: string | null } | null;
  out: string;
  err: string;
  config: ProcessConfig;
}

/** One process of a managed process's tree (see stats.ts). */
export interface ProcessTreeNode {
  pid: number;
  ppid: number;
  depth: number;
  label: string;
  /** % of one core since the previous `stats`; null on the first one. */
  cpu: number | null;
  /** Resident memory, bytes. */
  rss: number;
}

/** The `stats` reply: every managed process with its resource usage, and the daemon's. */
export interface SupervisorStats {
  at: number;
  daemon: { pid: number; startedAt: number; cpu: number | null; rss: number };
  processes: Array<ProcessInfo & {
    /** Totals of the process and everything below it. */
    cpu: number | null;
    rss: number;
    tree: ProcessTreeNode[];
  }>;
}

/** A log file is rotated past this size; the last ROTATE_KEEP files are kept (name.log.1 …). */
export const ROTATE_BYTES = 20 * 1024 * 1024;
export const ROTATE_KEEP = 3;

export const logPaths = (name: string) => ({
  out: path.join(LOG_DIR, `${name}-out.log`),
  err: path.join(LOG_DIR, `${name}-error.log`),
});

/** "YYYY-MM-DD HH:mm:ss.SSS: " in local time. */
export function stamp(d = new Date()): string {
  const p = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}: `;
}
