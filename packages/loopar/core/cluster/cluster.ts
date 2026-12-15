/**
 * Several cores on one port — config/core.json `instances` (production, Linux).
 *
 * The supervisor still runs ONE `loopar-core`: that process is the primary
 * (index 0). It starts the other cores itself (siblings, index 1…n-1), and
 * they all bind the same port (Bun.serve reusePort): the kernel spreads the
 * connections. Siblings are children of the primary: they stop when it stops
 * (core.js drains on 'disconnect'), and it starts again any that crashes.
 * The primary tells the supervisor it is ready once every sibling is (or the
 * wait times out), so an overlap reload hands over to a full set.
 *
 * Only the primary runs what must run once: the edge (:80/:443 and its
 * certificates), the scheduler and the queues (shouldRunJobs()).
 *
 * State kept in memory (caches, page cache, a tenant's refs, jobs) is per
 * process. A change made in one core reaches the others on a bus: siblings
 * send to the primary, which delivers and relays to every other sibling.
 * Topics are plain strings; payloads must survive IPC (JSON-like values).
 *
 *   const invalidate = clusterwide('perm:invalidate', (tenant) => …);
 *   invalidate('dev');            // here, and in every other core
 *
 * With one core (the default) everything here is a no-op: broadcast() sends
 * nothing and clusterwide() just calls the function.
 */
import type { Subprocess } from 'bun';

const INDEX = Number(process.env.LOOPAR_CORE_INDEX || 0) || 0;
const COUNT = Math.max(1, Number(process.env.LOOPAR_CORE_COUNT || 1) || 1);

/** This core's index: 0 is the primary (the process the supervisor runs). */
export const coreIndex = () => INDEX;
/** How many cores serve the port. */
export const coreCount = () => COUNT;
/** More than one core? */
export const clustered = () => COUNT > 1;
/** Is this the core that runs what must run once (edge, scheduler, queues)? */
export const isPrimaryCore = () => INDEX === 0;

type Handler = (data: any) => unknown;
type Packet = { __cluster: string; data: unknown; from: number; ask?: string; answer?: string };

const handlers = new Map<string, Handler>();
const siblings = new Map<number, Subprocess>();

/** Handle `topic` when another core broadcasts it. One handler per topic. */
export function onCluster(topic: string, handler: Handler) {
  handlers.set(topic, handler);
}

async function deliver(packet: Packet) {
  const handler = handlers.get(packet.__cluster);
  if (!handler) return undefined;
  try {
    return await handler(packet.data);
  } catch (e) {
    console.warn(`[cluster] ${packet.__cluster}: ${(e as Error)?.message || e}`);
    return undefined;
  }
}

function sendTo(child: Subprocess, packet: Packet) {
  try { child.send(packet); } catch { /* exiting */ }
}

/** Tell every other core (not this one). */
export function broadcast(topic: string, data: unknown = null) {
  if (!clustered()) return;
  const packet: Packet = { __cluster: topic, data, from: INDEX };
  if (isPrimaryCore()) for (const child of siblings.values()) sendTo(child, packet);
  else process.send?.(packet);
}

/**
 * `fn` here and in every other core: the returned function runs `fn`, then
 * broadcasts its arguments; the other cores run `fn` with them (without
 * broadcasting again).
 */
export function clusterwide<A extends unknown[], R>(topic: string, fn: (...args: A) => R): (...args: A) => R {
  onCluster(topic, (args: A) => fn(...args));
  return (...args: A) => {
    const result = fn(...args);
    broadcast(topic, args);
    return result;
  };
}

// ── asks: a question every other core answers ──────────────────────

const ASK_TIMEOUT_MS = 2000;
const pending = new Map<string, { answers: unknown[]; expected: number; done: (a: unknown[]) => void; timer: ReturnType<typeof setTimeout> }>();
let askSeq = 0;

/**
 * Ask every other core: resolves with their answers (handlers registered with
 * onCluster; a core without one answers undefined, left out). Cores that don't
 * answer within the timeout are left out too.
 */
export function askCores<T = unknown>(topic: string, data: unknown = null, { timeoutMs = ASK_TIMEOUT_MS } = {}): Promise<T[]> {
  if (!clustered()) return Promise.resolve([]);
  const id = `${INDEX}:${++askSeq}`;
  return new Promise<T[]>((resolve) => {
    const finish = (answers: unknown[]) => {
      const p = pending.get(id);
      if (p) clearTimeout(p.timer);
      pending.delete(id);
      resolve(answers.filter((a) => a !== undefined) as T[]);
    };
    if (isPrimaryCore()) {
      const targets = [...siblings.values()];
      if (!targets.length) return resolve([]);
      pending.set(id, { answers: [], expected: targets.length, done: finish, timer: setTimeout(() => finish(pending.get(id)?.answers || []), timeoutMs) });
      for (const child of targets) sendTo(child, { __cluster: topic, data, from: INDEX, ask: id });
    } else {
      // The primary collects the other siblings' answers and its own: one reply.
      pending.set(id, { answers: [], expected: 1, done: (a) => finish((a[0] as unknown[]) || []), timer: setTimeout(() => finish([]), timeoutMs + 500) });
      process.send?.({ __cluster: topic, data, from: INDEX, ask: id });
    }
  });
}

function collect(id: string, answer: unknown) {
  const p = pending.get(id);
  if (!p) return;
  p.answers.push(answer);
  if (p.answers.length >= p.expected) p.done(p.answers);
}

// ── siblings: receiving from the primary ───────────────────────────

if (clustered() && !isPrimaryCore()) {
  process.on('message', async (packet: Packet) => {
    if (!packet || typeof packet !== 'object' || !('__cluster' in packet)) return;
    if (packet.answer) return collect(packet.answer, packet.data);
    const result = await deliver(packet);
    if (packet.ask) process.send?.({ __cluster: packet.__cluster, data: result, from: INDEX, answer: packet.ask });
  });
}

// ── the primary: starting siblings, relaying between them ──────────

/** Answer a sibling's ask: every other sibling's answers plus the primary's. */
async function answerFor(from: number, packet: Packet) {
  const others = [...siblings.entries()].filter(([i]) => i !== from).map(([, c]) => c);
  const local = await deliver(packet);
  let answers: unknown[] = [];
  if (others.length) {
    const id = `${INDEX}:${++askSeq}`;
    answers = await new Promise<unknown[]>((resolve) => {
      pending.set(id, { answers: [], expected: others.length, done: resolve, timer: setTimeout(() => resolve(pending.get(id)?.answers || []), ASK_TIMEOUT_MS) });
      for (const child of others) sendTo(child, { ...packet, from: INDEX, ask: id });
    }).finally(() => pending.delete(id));
  }
  const child = siblings.get(from);
  if (child) sendTo(child, { __cluster: packet.__cluster, data: [local, ...answers].filter((a) => a !== undefined), from: INDEX, answer: packet.ask });
}

function fromSibling(index: number, message: unknown, onReady: () => void) {
  if (message === 'ready') return onReady();
  const packet = message as Packet;
  if (!packet || typeof packet !== 'object' || !('__cluster' in packet)) return;
  if (packet.answer) return collect(packet.answer, packet.data);
  if (packet.ask) return void answerFor(index, packet);
  void deliver(packet);
  for (const [i, child] of siblings) if (i !== index) sendTo(child, packet);
}

let stopping = false;
const RESPAWN_MIN_MS = 1000;
const RESPAWN_MAX_MS = 30_000;

/**
 * Start the siblings (primary only, when clustered). Resolves once every one
 * of them is ready, or after `readyTimeoutMs` — a sibling that is slow to
 * warm up never blocks the primary.
 */
export async function startSiblings({ readyTimeoutMs = 60_000, script = new URL('../../bin/core.js', import.meta.url).pathname } = {}) {
  if (!clustered() || !isPrimaryCore()) return;
  const readies: Promise<void>[] = [];

  const spawnOne = (index: number, attempt = 0): Promise<void> => new Promise<void>((resolve) => {
    const startedAt = Date.now();
    const child = Bun.spawn([process.execPath, script], {
      cwd: process.cwd(),
      env: { ...process.env, LOOPAR_CORE_INDEX: String(index), LOOPAR_CORE_COUNT: String(COUNT), LOOPAR_REUSE_PORT: '1' },
      stdio: ['ignore', 'inherit', 'inherit'],
      ipc: (message) => fromSibling(index, message, resolve),
      onExit: (_proc, code, signal) => {
        siblings.delete(index);
        resolve();
        // What it held in memory (its running jobs…) is gone: every core is told.
        const gone: Packet = { __cluster: 'cluster:core-exit', data: index, from: INDEX };
        void deliver(gone);
        for (const other of siblings.values()) sendTo(other, gone);
        if (stopping) return;
        // Crashed: start it again, waiting longer while it keeps crashing quickly.
        const quick = Date.now() - startedAt < 10_000;
        const wait = quick ? Math.min(RESPAWN_MAX_MS, RESPAWN_MIN_MS * 2 ** attempt) : RESPAWN_MIN_MS;
        console.warn(`[cluster] core ${index} exited (${signal || code}) — starting it again in ${wait}ms`);
        setTimeout(() => { if (!stopping) void spawnOne(index, quick ? attempt + 1 : 0); }, wait).unref?.();
      },
    });
    siblings.set(index, child);
  });

  for (let i = 1; i < COUNT; i++) readies.push(spawnOne(i));
  const all = Promise.all(readies).then(() => true);
  const timeout = new Promise<false>((r) => setTimeout(() => r(false), readyTimeoutMs).unref?.());
  const ready = await Promise.race([all, timeout]);
  console.log(`[cluster] ${ready ? `${COUNT} cores serving` : `started ${COUNT - 1} sibling core(s); some are still warming up`} on the same port`);
}

/** Stop the siblings (the primary drains): they drain too. */
export function stopSiblings(signal: NodeJS.Signals = 'SIGINT') {
  stopping = true;
  for (const child of siblings.values()) {
    try { child.kill(signal); } catch { /* gone */ }
  }
}

/** Live sibling count (primary), for status pages. */
export const siblingCount = () => siblings.size;
