/**
 * Test runs over the supervisor's process messages — how the terminal Tenant
 * Manager (TUI) runs and follows tests through the RUNNING core, so a run is
 * one run wherever it was started: the TUI and every Debugger in the desk see
 * it advance, and either can stop it.
 *
 * Same trust as backup/ipc.ts: only who can reach this project's supervisor
 * socket (same OS user) can ask. A run started here belongs to no tenant
 * (meta.server): every tenant's Debugger shows it.
 *
 * Request  (supervisor `send`):          { type: 'process:msg', topic: 'loopar:tests', data: { id, op, opts? } }
 * Reply    (process.send → subscribers): { type: 'process:msg', data: { topic: 'loopar:tests:reply', id, ok, run?, cancelled?, error? } }
 * Push     (process.send → subscribers): { type: 'process:msg', data: { topic: 'loopar:tests:push', push } }  (every run's progress)
 * ops: start { opts } → the new run · cancel → the active run, whoever started it · state → the active or latest run (full)
 */
import { testRuns } from './test-runner.ts';

export const TESTS_IPC_TOPIC = 'loopar:tests';

let installed = false;

const send = (data: Record<string, unknown>) => {
  try { process.send({ type: 'process:msg', data }); } catch { /* no one listening */ }
};

const snapshot = (h) => (h ? { ...h.state(), meta: h.meta } : null);

export function installTestIpc() {
  if (installed || typeof process.send !== 'function') return; // not under the supervisor
  installed = true;

  // Every run's progress, whoever started it (a Debugger or the terminal).
  testRuns.watch((push) => send({ topic: `${TESTS_IPC_TOPIC}:push`, push }));

  process.on('message', (packet: { topic?: string; data?: Record<string, any> }) => {
    if (packet?.topic !== TESTS_IPC_TOPIC) return;
    const { id, op, opts = {} } = packet.data || {};
    const reply = (data: Record<string, unknown>) => send({ topic: `${TESTS_IPC_TOPIC}:reply`, id, ...data });
    try {
      if (op === 'start') {
        const handle = testRuns.start(
          {
            files: Array.isArray(opts.files) ? opts.files.map(String) : [],
            suite: opts.suite || 'all',
            app: opts.app ? String(opts.app) : null,
            namePattern: opts.namePattern ? String(opts.namePattern) : null,
          },
          { server: true, requestedBy: 'terminal' },
        );
        return reply({ ok: true, run: snapshot(handle) });
      }
      if (op === 'cancel') return reply({ ok: true, cancelled: testRuns.cancelActive() });
      if (op === 'state') return reply({ ok: true, run: snapshot(testRuns.current()) });
      reply({ ok: false, error: `unknown op "${op}"` });
    } catch (e) {
      reply({ ok: false, error: e?.message || String(e), status: e?.status });
    }
  });
}
