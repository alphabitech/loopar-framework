/**
 * The core's health over the supervisor's process messages — what the
 * terminal Tenant Manager (TUI) shows in its Server tab beside the CPU and
 * memory the supervisor measures from outside: what only the process itself
 * knows (heap, event-loop lag, requests in flight, tenants loaded).
 *
 * Same trust as backup/ipc.ts: only who can reach this project's supervisor
 * socket (same OS user) can ask. Read-only.
 *
 * Request  (supervisor `send`):          { type: 'process:msg', topic: 'loopar:health', data: { id } }
 * Reply    (process.send → subscribers): { type: 'process:msg', data: { topic: 'loopar:health:reply', id, ok, health } }
 */
import { coreCount, isPrimaryCore } from '../cluster/cluster.ts';
import { tenantRegistry } from './tenant-registry.ts';
import { tenantInstanceCount } from '../loopar.ts';

export const HEALTH_IPC_TOPIC = 'loopar:health';

export interface CoreHealth {
  pid: number;
  uptime: number;
  bun: string;
  env: string;
  cores: number;
  memory: { rss: number; heapUsed: number; heapTotal: number; external: number; arrayBuffers: number };
  /** Event-loop delay, ms: the last sample and the max/avg of the last minute. */
  lag: { now: number; max: number; avg: number };
  http: { requests: number; websockets: number } | null;
  tenants: { registered: number; loaded: number };
}

type ServerCounts = { pendingRequests?: number; pendingWebSockets?: number } | null | undefined;

// Event-loop delay: a timer that should fire every TICK_MS; how late it
// fires is how long something blocked the loop.
const TICK_MS = 500;
const WINDOW = 120; // samples: one minute
const lagSamples: number[] = [];

function watchLag() {
  let expected = performance.now() + TICK_MS;
  const timer = setInterval(() => {
    const now = performance.now();
    lagSamples.push(Math.max(0, now - expected));
    if (lagSamples.length > WINDOW) lagSamples.shift();
    expected = now + TICK_MS;
  }, TICK_MS);
  timer.unref?.();
}

export function coreHealth(server?: ServerCounts): CoreHealth {
  const m = process.memoryUsage();
  const n = lagSamples.length;
  return {
    pid: process.pid,
    uptime: process.uptime(),
    bun: typeof Bun !== 'undefined' ? Bun.version : process.version,
    env: process.env.NODE_ENV || 'development',
    cores: coreCount(),
    memory: { rss: m.rss, heapUsed: m.heapUsed, heapTotal: m.heapTotal, external: m.external, arrayBuffers: m.arrayBuffers },
    lag: {
      now: n ? Math.round(lagSamples[n - 1]) : 0,
      max: n ? Math.round(Math.max(...lagSamples)) : 0,
      avg: n ? Math.round(lagSamples.reduce((a, b) => a + b, 0) / n) : 0,
    },
    http: server ? { requests: server.pendingRequests ?? 0, websockets: server.pendingWebSockets ?? 0 } : null,
    tenants: { registered: tenantRegistry.all().length, loaded: tenantInstanceCount() },
  };
}

let installed = false;

/** Answer health requests (the primary core, under the supervisor). `getServer` gives Bun.serve's server. */
export function installHealthIpc(getServer: () => ServerCounts) {
  if (installed || typeof process.send !== 'function' || !isPrimaryCore()) return;
  installed = true;
  watchLag();
  process.on('message', (packet: { topic?: string; data?: Record<string, any> }) => {
    if (packet?.topic !== HEALTH_IPC_TOPIC) return;
    const id = packet.data?.id;
    let data: Record<string, unknown>;
    try { data = { ok: true, health: coreHealth(getServer()) }; }
    catch (e) { data = { ok: false, error: (e as Error)?.message || String(e) }; }
    try { process.send!({ type: 'process:msg', data: { topic: `${HEALTH_IPC_TOPIC}:reply`, id, ...data } }); }
    catch { /* the requester went away */ }
  });
}
