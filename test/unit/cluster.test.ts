import { test, expect, describe, beforeAll, afterAll } from "bun:test";
import path from "node:path";
import type { Subprocess } from "bun";

// Several cores on one port (core/cluster/cluster.ts). Only Linux balances a
// shared port (Bun.serve reusePort): elsewhere this suite is skipped.
const linux = process.platform === "linux";
const CORES = 3;
const PORT = 20000 + Math.floor(Math.random() * 20000);
const base = `http://127.0.0.1:${PORT}`;

/** A fresh connection each time, so the kernel picks a core each time. */
const get = async (p: string) => (await fetch(base + p, { keepalive: false, headers: { connection: "close" } })).json() as Promise<any>;

/** Ask until every core has answered once (the kernel spreads new connections). */
async function fromEveryCore(p: string, tries = 300) {
  const byIndex = new Map<number, any>();
  for (let i = 0; i < tries && byIndex.size < CORES; i++) {
    const answer = await get(p);
    byIndex.set(answer.index, answer);
  }
  return byIndex;
}

const until = async (check: () => Promise<boolean>, ms = 15_000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await check()) return true; await Bun.sleep(100); }
  return false;
};

describe.skipIf(!linux)("several cores on one port", () => {
  let primary: Subprocess;

  beforeAll(async () => {
    primary = Bun.spawn([process.execPath, path.join(import.meta.dir, "../support/cluster-core.ts")], {
      env: { ...process.env, PORT: String(PORT), LOOPAR_CORE_COUNT: String(CORES) },
      stdout: "pipe",
      stderr: "inherit",
    });
    const reader = (primary.stdout as ReadableStream<Uint8Array>).getReader();
    let out = "";
    while (!out.includes("READY")) {
      const { value, done } = await reader.read();
      if (done) throw new Error(`the primary stopped: ${out}`);
      out += new TextDecoder().decode(value);
    }
    reader.releaseLock();
  }, 30_000);

  afterAll(async () => {
    primary?.kill("SIGTERM");
    await primary?.exited;
  });

  test("every core serves the port, each in its own process", async () => {
    const cores = await fromEveryCore("/whoami");
    expect([...cores.keys()].sort()).toEqual([0, 1, 2]);
    expect(new Set([...cores.values()].map((c) => c.pid)).size).toBe(CORES);
  });

  test("a broadcast from any core reaches every other core, once", async () => {
    // Sent from whichever core gets the connection — a sibling half the time.
    for (const v of ["a", "b", "c", "d"]) await get(`/note?v=${v}`);
    const ok = await until(async () => {
      const cores = await fromEveryCore("/seen");
      return cores.size === CORES && [...cores.values()].every((c) =>
        ["a", "b", "c", "d"].every((v) => c.seen.filter((s: string) => s === v || s === `self:${v}`).length === 1));
    });
    expect(ok).toBe(true);
  });

  test("askCores collects the answer of every other core", async () => {
    const cores = await fromEveryCore("/ask");
    for (const [index, { answers }] of cores) {
      expect([...answers].sort()).toEqual([0, 1, 2].filter((i) => i !== index));
    }
  });

  test("a sibling that crashes is started again, and every core is told", async () => {
    const before = await fromEveryCore("/whoami");
    let crashed = -1;
    for (let i = 0; i < 100 && crashed < 0; i++) {
      const res = await fetch(base + "/crash", { keepalive: false, headers: { connection: "close" } });
      if (res.ok) crashed = (await res.json()).index;
    }
    expect(crashed).toBeGreaterThan(0);
    // Back with a new process in the same place.
    const back = await until(async () => {
      const now = await fromEveryCore("/whoami");
      return now.size === CORES && now.get(crashed).pid !== before.get(crashed).pid;
    });
    expect(back).toBe(true);
    const told = await until(async () => {
      const cores = await fromEveryCore("/seen");
      return [...cores.entries()].filter(([i]) => i !== crashed).every(([, c]) => c.seen.includes(`exit:${crashed}`));
    });
    expect(told).toBe(true);
  }, 30_000);
});
