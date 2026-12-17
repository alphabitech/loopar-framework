/**
 * Ask the running core to do something (supervisor messages) — see
 * packages/loopar/core/backup/ipc.ts for the other end.
 */
import { askProcess, CORE_PROCESS_NAME } from "loopar/bin/process-manager";

const TOPIC = "loopar:backup";

/**
 * One request → one reply. Rejects when the core is not online, doesn't
 * answer in `timeoutMs` (an older core without the handler), or replies ok:false.
 */
export async function askCore(op, data: Record<string, any> = {}, { timeoutMs = 8000, topic = TOPIC } = {}): Promise<any> {
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  // The core replies with process.send({ type: 'process:msg', data: { topic, id, … } }).
  const reply = await askProcess(
    CORE_PROCESS_NAME,
    { type: "process:msg", topic, data: { id, op, ...data } },
    (msg) => msg?.data?.topic === `${topic}:reply` && msg.data.id === id,
    { timeoutMs },
  );
  const d = reply.data;
  if (!d.ok) throw Object.assign(new Error(d.error || "the server refused"), { status: d.status });
  return d;
}

/** Follow the tenant's job in the core until it finishes → its result. */
async function followJob(tenant, what, onStep) {
  for (;;) {
    await new Promise((r) => setTimeout(r, 600));
    const { job } = await askCore("job", { tenant });
    if (!job) throw new Error(`the server lost track of the ${what}`);
    onStep(job.step);
    if (job.finishedAt) {
      if (!job.ok) throw new Error(job.error || `${what} failed`);
      return job.result || {};
    }
  }
}

/** Start a restore in the core and follow its job until it finishes. */
export async function restoreInCore({ tenant, file, passphrase, onStep = () => {} }) {
  await askCore("restore", { tenant, file, passphrase });
  return await followJob(tenant, "restore", onStep);
}

/**
 * Clear data in the core (transactions; master data too with `masters`) and
 * follow its job → its report (core/document/clear-data.ts + snapshot).
 */
export async function clearInCore({ tenant, masters = false, onStep = () => {} }) {
  await askCore("clear", { tenant, masters: masters === true });
  return await followJob(tenant, "clear data", onStep);
}
