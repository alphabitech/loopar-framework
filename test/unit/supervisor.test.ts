import { test, expect, beforeAll, beforeEach, afterEach, afterAll } from "bun:test";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { spawnSync } from "node:child_process";
import type { ProcessConfig, ProcessInfo } from "loopar/bin/supervisor/protocol";

// The supervisor (packages/loopar/bin/supervisor/) against real processes, in a
// project folder of its own: never the one of the repo, which may be running.
// Short path on purpose: a unix socket's can't go past ~100 characters.
const root = `/tmp/lpr-sup-${process.pid}`;
const state = path.join(root, ".loopar");
const child = path.join(import.meta.dir, "../support/supervisor-child.ts");
const repo = process.cwd();

type Client = typeof import("loopar/bin/supervisor/client");
let sup: Client;
let daemonScript: string;

const sleep = (ms: number) => Bun.sleep(ms);
const until = async (check: () => unknown, ms = 10_000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await check()) return true; await sleep(50); }
  return false;
};
const running = (pid: number | null | undefined) => {
  if (!pid) return false;
  try { process.kill(pid, 0); return true; } catch { return false; }
};
/** PIDs whose command line names this run's folder or its child processes. */
const pidsOf = (what: string) => spawnSync("ps", ["-A", "-o", "pid=", "-o", "command="], { encoding: "utf8" }).stdout
  .split("\n").filter((l) => l.includes(what)).map((l) => Number(l.trim().split(/\s+/)[0]));
/** Every child says which run it belongs to in its last argument. */
const children = () => pidsOf(`run-${process.pid}`);

type Child = { ready?: number; exit?: number; drain?: number; lines?: boolean };
const config = ({ ready = 50, exit = 0, drain = 50, lines = false }: Child = {}, more: Partial<ProcessConfig> = {}): ProcessConfig => ({
  name: "app",
  script: child,
  args: [ready, exit, drain, lines ? "lines" : "quiet", `run-${process.pid}`].map(String),
  waitReady: true,
  listenTimeout: 5000,
  killTimeout: 2000,
  ...more,
});
const overlap = (c: Child = {}, more: Partial<ProcessConfig> = {}) => config(c, { overlapReload: true, ...more });
const app = () => sup.describeProcess("app") as Promise<ProcessInfo>;
const failure = (p: Promise<unknown>) => p.then(() => null, (e: Error) => e.message);
const daemonPid = async () => (await sup.command<{ pid: number }>("ping", {}, { autostart: false })).pid;
const logText = (kind: "out" | "error") => fs.readFileSync(path.join(state, "logs", `app-${kind}.log`), "utf8");

beforeAll(async () => {
  fs.mkdirSync(root, { recursive: true });
  process.chdir(root); // the supervisor's folder is the one it is used from
  sup = await import("loopar/bin/supervisor/client");
  daemonScript = (await import("loopar/bin/supervisor/protocol")).DAEMON_SCRIPT;
});
beforeEach(() => { fs.mkdirSync(state, { recursive: true }); });
afterEach(async () => {
  await sup.killDaemon();
  for (const pid of children()) { try { process.kill(pid, "SIGKILL"); } catch { /* gone */ } }
  fs.rmSync(state, { recursive: true, force: true });
}, 30_000);
afterAll(() => {
  process.chdir(repo);
  fs.rmSync(root, { recursive: true, force: true });
});

// ── commands that cross ──────────────────────────────────────

test("two restarts at once leave one process, and both answer with it", async () => {
  await sup.startProcess(config());
  const [a, b] = await Promise.all([sup.restartProcess("app"), sup.restartProcess("app")]);
  expect(a.pid).toBe(b.pid);
  expect(children()).toEqual([a.pid!]);
  await sup.stopProcess("app");
  expect(children()).toEqual([]);
}, 20_000);

test("a start while it stops waits, then starts it", async () => {
  await sup.startProcess(config({ drain: 600 }));
  const stopping = sup.stopProcess("app");
  await sleep(100);
  const started = await sup.startProcess(config());
  await stopping;
  expect(started.status).toBe("online");
  expect((await app()).pid).toBe(started.pid);
  expect(children()).toEqual([started.pid!]);
}, 20_000);

test("a stop doesn't wait for a process that is still starting", async () => {
  const starting = failure(sup.startProcess(config({ ready: -1 }, { listenTimeout: 30_000 })));
  await until(async () => (await app())?.status === "launching");
  const at = Date.now();
  expect((await sup.stopProcess("app"))!.status).toBe("stopped");
  expect(Date.now() - at).toBeLessThan(3000);
  expect(await starting).toContain("stopped before it was ready");
  expect(children()).toEqual([]);
}, 20_000);

test("a stop during a reload stops both processes", async () => {
  await sup.startProcess(overlap());
  const reloading = failure(sup.reloadProcess("app", overlap({ ready: 3000 })));
  await until(() => children().length === 2);
  await sup.stopProcess("app");
  expect(await reloading).toContain("stopped");
  expect((await app()).status).toBe("stopped");
  expect(children()).toEqual([]);
}, 20_000);

// ── reload ───────────────────────────────────────────────────

test("a reload hands over once the new process is ready", async () => {
  const first = await sup.startProcess(overlap());
  const reloading = sup.reloadProcess("app", overlap({ ready: 600 }));
  await until(() => children().length === 2);
  expect(await app()).toMatchObject({ pid: first.pid, status: "online" });
  const second = await reloading;
  expect(second.pid).not.toBe(first.pid);
  expect(await until(() => !running(first.pid))).toBe(true);
  expect(running(second.pid)).toBe(true);
}, 20_000);

test("a new process that dies, or is never ready, leaves the old one serving", async () => {
  const first = await sup.startProcess(overlap());
  expect(await failure(sup.reloadProcess("app", overlap({ ready: -1, exit: 200 })))).toContain("did not start");
  expect(await failure(sup.reloadProcess("app", overlap({ ready: -1 }, { listenTimeout: 500 })))).toContain("not ready in time");
  expect(await app()).toMatchObject({ pid: first.pid, status: "online", startedAt: first.startedAt });
  expect(children()).toEqual([first.pid!]);
}, 20_000);

test("from one that doesn't share its port to one that does, the old one stops first", async () => {
  const first = await sup.startProcess(config()); // development
  const second = await sup.reloadProcess("app", overlap()); // production
  expect(second.pid).not.toBe(first.pid);
  expect(running(first.pid)).toBe(false);
  expect(logText("out") + logText("error")).not.toContain("the current process serves until it is ready");
  // From there on, without a gap.
  await sup.reloadProcess("app", overlap());
  expect(logText("out") + logText("error")).toContain("the current process serves until it is ready");
});

test("if both die during a reload, it is started again", async () => {
  await sup.startProcess(overlap({ exit: 700 }));
  expect(await failure(sup.reloadProcess("app", overlap({ ready: -1, exit: 1500 })))).toContain("keeps trying");
  expect(await until(async () => { const i = await app(); return i.status === "online" && running(i.pid); })).toBe(true);
}, 20_000);

// ── crashes ──────────────────────────────────────────────────

test("a start whose process dies fails, and it is tried again later each time", async () => {
  expect(await failure(sup.startProcess(config({ ready: -1, exit: 100 })))).toContain("exited while starting (code 1)");
  await until(async () => (await app()).crashes >= 4);
  const starts = logText("out").split("\n").filter((l) => l.includes("started (pid"))
    .map((l) => new Date(l.slice(0, 23).replace(" ", "T")).getTime());
  const gaps = starts.slice(1).map((t, i) => t - starts[i]);
  expect(gaps[2]).toBeGreaterThan(gaps[0] * 1.8);
}, 20_000);

test("a process whose executable doesn't exist can be stopped", async () => {
  expect(await failure(sup.startProcess(config({}, { interpreter: "/nowhere/bun" })))).toContain("exited while starting");
  expect((await sup.stopProcess("app"))!.status).toBe("stopped");
}, 20_000);

test("a one-shot job is not started again", async () => {
  await sup.startProcess(config({ exit: 150 }, { autorestart: false, waitReady: false }));
  expect(await until(async () => (await app()).status === "errored")).toBe(true);
  await sleep(600);
  expect(await app()).toMatchObject({ status: "errored", exitCode: 1, restarts: 0 });
}, 20_000);

// ── the daemon ───────────────────────────────────────────────

test("clients that start it at once get the same daemon", async () => {
  for (let i = 0; i < 4; i++) {
    const pids = await Promise.all([1, 2, 3, 4].map(() => sup.command<{ pid: number }>("ping").then((r) => r.pid)));
    expect(new Set(pids).size).toBe(1);
    await sup.killDaemon();
  }
}, 40_000);

test("a start sent while it ends goes to the next daemon", async () => {
  await sup.startProcess(config({ drain: 800 }));
  const before = await daemonPid();
  const ending = sup.killDaemon();
  await sleep(200);
  const started = await sup.startProcess(config());
  await ending;
  expect(await daemonPid()).not.toBe(before);
  expect(running(started.pid)).toBe(true);
  expect(children()).toEqual([started.pid!]);
}, 30_000);

test("log files that can't be written don't stop anything", async () => {
  // A folder where the file goes: every write fails, as on a full disk.
  fs.mkdirSync(path.join(state, "logs", "app-out.log"), { recursive: true });
  const started = await sup.startProcess(config({ lines: true }));
  const pid = await daemonPid();
  await sleep(1000);
  expect(await daemonPid()).toBe(pid);
  expect(running(started.pid)).toBe(true);
}, 20_000);

test("a subscriber that stops reading is disconnected", async () => {
  await sup.startProcess(config({ lines: true }));
  const socket = net.createConnection(path.join(state, "supervisor.sock"));
  let closed = false;
  socket.on("close", () => { closed = true; }).on("error", () => { closed = true; });
  await new Promise<void>((r) => socket.once("connect", () => r()));
  socket.write('{"id":1,"cmd":"subscribe"}\n');
  socket.pause();
  await sleep(4000);
  socket.resume();
  expect(await until(() => closed)).toBe(true);
  expect((await app()).status).toBe("online");
}, 30_000);

test("after dying hard, it stops what it left running, and only that", async () => {
  // Ignores the disconnect, like a core that hangs.
  const stuck = path.join(root, "stuck.js");
  fs.writeFileSync(stuck, "setInterval(() => {}, 1000);");
  const ours = await sup.startProcess(config({}, { script: stuck, waitReady: false }));
  const other = Bun.spawn([process.execPath, stuck, `run-${process.pid}`], { stdio: ["ignore", "ignore", "ignore"] });
  process.kill(await daemonPid(), "SIGKILL");
  await until(async () => !(await sup.daemonRunning()));
  expect(running(ours.pid)).toBe(true);

  // The other one runs the same script, but its PID was recorded for a process of another time.
  const file = path.join(state, "children.json");
  const list = JSON.parse(fs.readFileSync(file, "utf8"));
  fs.writeFileSync(file, JSON.stringify([...list, { pid: other.pid, script: stuck, startedAt: Date.now() - 3_600_000 }]));

  await sup.stopProcess("nothing"); // no daemon: nothing happens
  await sup.command("stop", { name: "nothing" }); // starts it, and waits for the cleanup
  expect(await until(() => !running(ours.pid))).toBe(true);
  expect(running(other.pid)).toBe(true);
  other.kill();
}, 30_000);

test("the boot service brings back what was saved; a restart asks it for a new daemon", async () => {
  await sup.startProcess(config());
  expect(await sup.saveProcesses()).toEqual(["app"]);
  expect(fs.statSync(path.join(state, "supervisor-dump.json")).mode & 0o777).toBe(0o600);
  await sup.killDaemon();

  const service = () => Bun.spawn([process.execPath, daemonScript, "--resurrect"], { cwd: root, stdio: ["ignore", "ignore", "ignore"] });
  let daemon = service();
  expect(await until(async () => (await app())?.status === "online")).toBe(true);

  const restarting = sup.killDaemon({ restart: true });
  expect(await daemon.exited).not.toBe(0); // the service starts another…
  daemon = service();
  await restarting;
  expect(await daemonPid()).toBe(daemon.pid);

  await sup.killDaemon();
  expect(await daemon.exited).toBe(0); // …and leaves a plain kill alone
}, 40_000);
