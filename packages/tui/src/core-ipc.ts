/**
 * Ask the running core to do something (pm2 process messages) — see
 * packages/loopar/core/backup/ipc.ts for the other end. Uses its own pm2
 * client so connecting/disconnecting here never drops the Logs tab's bus.
 */
import "loopar/bin/pm2-home";
import pm2 from "pm2";
import { CORE_PROCESS_NAME, projectName } from "loopar/bin/pm2";

const TOPIC = "loopar:backup";

function client() {
  // `custom` is PM2's API class (one client per PM2_HOME); @types lack it.
  return new (pm2 as any).custom({ pm2_home: process.env.PM2_HOME });
}
const call = (c, fn, ...args): Promise<any> => new Promise((res, rej) => c[fn](...args, (e, r) => (e ? rej(e) : res(r))));

/**
 * One request → one reply. Rejects when the core is not online, doesn't
 * answer in `timeoutMs` (an older core without the handler), or replies ok:false.
 */
export async function askCore(op, data: Record<string, any> = {}, { timeoutMs = 8000 } = {}): Promise<any> {
  const c = client();
  await call(c, "connect");
  let bus = null;
  try {
    const procs = await call(c, "describe", CORE_PROCESS_NAME);
    const proc = (procs || []).find((p) => p.pm2_env?.status === "online" && (!p.pm2_env?.namespace || p.pm2_env.namespace === projectName))
      || (procs || []).find((p) => p.pm2_env?.status === "online");
    if (!proc) throw Object.assign(new Error("the server is not running"), { code: "CORE_DOWN" });

    bus = await call(c, "launchBus");
    const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const reply = new Promise<any>((resolve, reject) => {
      const timer = setTimeout(() => reject(Object.assign(new Error("the server did not answer (restart it to load the new code)"), { code: "CORE_TIMEOUT" })), timeoutMs);
      bus.on("process:msg", (p) => {
        // pm2 forwards only the reply's `data` (the topic rides inside it).
        const d = p?.data;
        if (d?.topic !== `${TOPIC}:reply` || d.id !== id) return;
        clearTimeout(timer);
        resolve(d);
      });
    });
    await call(c, "sendDataToProcessId", proc.pm_id, { type: "process:msg", topic: TOPIC, data: { id, op, ...data } });
    const d = await reply;
    if (!d.ok) throw new Error(d.error || "the server refused");
    return d;
  } finally {
    try { bus?.close?.(); } catch { /* gone */ }
    try { c.disconnect(); } catch { /* gone */ }
  }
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
