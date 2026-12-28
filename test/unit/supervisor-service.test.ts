import { test, expect, beforeAll, afterEach, afterAll } from "bun:test";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

// `bun loopar supervisor install | uninstall` against a stand-in systemd: a
// `systemctl` and a `sudo` of this test, first in PATH, over a folder of its
// own. The supervisor and what it runs are real. Never the machine's systemd.
const root = `/tmp/lpr-svc-${process.pid}`;
const bin = path.join(root, "bin");
const sys = path.join(root, "system");
const marker = `svc-${process.pid}`;
const repo = process.cwd();
const env = { PATH: process.env.PATH, LOOPAR_SYSTEMD_ROOT: process.env.LOOPAR_SYSTEMD_ROOT };

const SYSTEMCTL = `#!/bin/sh
S="${sys}"; U="$S/etc/systemd/system"; R="$S/state"; mkdir -p "$R"
verb="$1"; shift
[ "$1" = "--now" ] && { now=1; shift; }
n="$1"
echo "$verb $n" >> "$R/calls"
stop() { touch "$R/$n.stop"; [ -f "$R/$n.pid" ] && kill -TERM "$(cat "$R/$n.pid")" 2>/dev/null; while [ -f "$R/$n.pid" ]; do sleep 0.05; done; }
case "$verb" in
  start)
    [ -f "$R/refuse" ] && { echo "Job for $n failed."; exit 1; }
    [ -f "$R/$n.pid" ] && exit 0
    cmd=$(sed -n 's/^ExecStart=//p' "$U/$n"); dir=$(sed -n 's/^WorkingDirectory=//p' "$U/$n")
    rm -f "$R/$n.stop"
    ( cd "$dir"; while :; do
        eval "exec $cmd" & echo $! > "$R/$n.pid"; wait $!; code=$?
        [ $code -eq 0 ] || [ -f "$R/$n.stop" ] && break
        sleep 0.3
      done; rm -f "$R/$n.pid" ) >/dev/null 2>&1 </dev/null &
    while [ ! -f "$R/$n.pid" ]; do sleep 0.05; done ;;
  stop) stop ;;
  enable) touch "$R/$n.enabled" ;;
  disable) rm -f "$R/$n.enabled"; [ -n "$now" ] && stop; exit 0 ;;
  show) echo "MainPID=$(cat "$R/$n.pid" 2>/dev/null || echo 0)"; [ -f "$R/$n.enabled" ] && echo UnitFileState=enabled || echo UnitFileState=disabled ;;
esac
`;
const SUDO = `#!/bin/sh
[ -f "${sys}/state/password" ] && { echo "sudo: a password is required"; exit 1; }
[ "$1" = "-n" ] && shift
exec "$@"
`;
// Stands for the core: ready at once, drains at once.
const CORE = `process.on("disconnect", () => process.exit(0));
process.on("SIGINT", () => process.exit(0));
process.send("ready"); setInterval(() => {}, 1000);
`;

let sup: typeof import("loopar/bin/supervisor/client");
let service: typeof import("loopar/bin/supervisor/service");
let setup: typeof import("loopar/bin/supervisor/service-setup");
let pm: typeof import("loopar/bin/process-manager");

const flag = (name: string, on = true) => (on
  ? fs.writeFileSync(path.join(sys, "state", name), "") : fs.rmSync(path.join(sys, "state", name), { force: true }));
const calls = () => { try { return fs.readFileSync(path.join(sys, "state", "calls"), "utf8"); } catch { return ""; } };
const daemonPid = async () => (await sup.command<{ pid: number }>("ping", {}, { autostart: false })).pid;
const core = () => sup.describeProcess("loopar-core");
const failure = (p: Promise<unknown>) => p.then(() => null, (e: Error) => e);
const until = async (check: () => unknown, ms = 10_000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await check()) return true; await Bun.sleep(50); }
  return false;
};
const quiet = { log: () => {} };

beforeAll(async () => {
  for (const d of [bin, `${sys}/run/systemd/system`, `${sys}/etc/systemd/system`, `${sys}/state`, `${root}/config`, `${root}/packages/loopar/bin`]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(bin, "systemctl"), SYSTEMCTL, { mode: 0o755 });
  fs.writeFileSync(path.join(bin, "sudo"), SUDO, { mode: 0o755 });
  fs.writeFileSync(path.join(root, "packages/loopar/bin/core.js"), `// ${marker}\n${CORE}`);
  // No edge: preparing the machine for it would touch the real one.
  fs.writeFileSync(path.join(root, "config/core.json"), JSON.stringify({ nodeEnv: "production", edge: { enabled: false } }));
  process.env.PATH = `${bin}:${process.env.PATH}`;
  process.env.LOOPAR_SYSTEMD_ROOT = sys;
  // Never past this point with the machine's own.
  if (["sudo", "systemctl"].some((b) => Bun.which(b, { PATH: process.env.PATH }) !== path.join(bin, b))) throw new Error("the stand-ins are not first in PATH");
  process.chdir(root);
  sup = await import("loopar/bin/supervisor/client");
  service = await import("loopar/bin/supervisor/service");
  setup = await import("loopar/bin/supervisor/service-setup");
  pm = await import("loopar/bin/process-manager");
});
afterEach(async () => {
  flag("refuse", false); flag("password", false);
  const name = service.serviceName();
  spawnSync(path.join(bin, "systemctl"), ["disable", "--now", name]);
  fs.rmSync(service.serviceFile(), { force: true });
  await sup.killDaemon();
  fs.rmSync(path.join(root, ".loopar"), { recursive: true, force: true });
  fs.rmSync(path.join(sys, "state"), { recursive: true, force: true });
  fs.mkdirSync(path.join(sys, "state"));
}, 30_000);
afterAll(() => {
  process.chdir(repo);
  process.env.PATH = env.PATH;
  if (env.LOOPAR_SYSTEMD_ROOT === undefined) delete process.env.LOOPAR_SYSTEMD_ROOT;
  fs.rmSync(root, { recursive: true, force: true });
});

test("install moves the running supervisor into the service, and it comes back when it dies", async () => {
  await pm.startCoreProcess();
  const before = await daemonPid();
  expect(await setup.installService(quiet)).toBe("installed");

  const pid = await daemonPid();
  expect(pid).not.toBe(before);
  expect(await service.serviceStatus()).toMatchObject({ installed: true, current: true, enabled: true, pid });
  expect((await core())!.status).toBe("online");

  process.kill(pid, "SIGKILL");
  expect(await until(async () => (await core())?.status === "online" && (await daemonPid()) !== pid)).toBe(true);
  expect((await service.serviceStatus()).pid).toBe(await daemonPid());
}, 40_000);

test("install starts the core when nothing runs, and again changes nothing", async () => {
  expect(await setup.installService(quiet)).toBe("installed");
  const pid = await daemonPid();
  expect(await setup.installService(quiet)).toBe("already");
  expect(await daemonPid()).toBe(pid);
}, 40_000);

test("an older service file is updated without stopping anything", async () => {
  await setup.installService(quiet);
  const pid = await daemonPid();
  fs.appendFileSync(service.serviceFile(), "# older\n");
  expect(await setup.installService(quiet)).toBe("updated");
  expect((await service.serviceStatus()).current).toBe(true);
  expect(await daemonPid()).toBe(pid);
}, 40_000);

test("after a kill it stays down, and the next start goes through the service", async () => {
  await setup.installService(quiet);
  await sup.killDaemon();
  await Bun.sleep(800);
  expect(await sup.daemonRunning()).toBe(false);
  await pm.startCoreProcess();
  expect((await service.serviceStatus()).pid).toBe(await daemonPid());
}, 40_000);

test("if the service can't start it, everything goes on without one", async () => {
  await pm.startCoreProcess();
  flag("refuse");
  const e = await failure(setup.installService(quiet));
  expect(e?.message).toContain("The server runs, without a service");
  expect(fs.existsSync(service.serviceFile())).toBe(false);
  expect((await core())!.status).toBe("online");
}, 40_000);

test("without a password for sudo, nothing is touched", async () => {
  await pm.startCoreProcess();
  const pid = await daemonPid();
  flag("password");
  const e = await failure(setup.installService(quiet));
  expect(e).toBeInstanceOf(setup.NeedsTerminal);
  expect(await daemonPid()).toBe(pid);
  expect(fs.existsSync(service.serviceFile())).toBe(false);
}, 40_000);

test("neither a running task nor another project's service is stepped on", async () => {
  await pm.startCoreProcess();
  fs.writeFileSync(path.join(root, "task.js"), "setInterval(() => {}, 1000);");
  await sup.startProcess({ name: "loopar-build", script: "task.js", autorestart: false });
  expect((await failure(setup.installService(quiet)))?.message).toContain("loopar-build is running");
  await sup.stopProcess("loopar-build");

  const theirs = service.systemdUnit({ project: "/srv/other" });
  fs.writeFileSync(service.serviceFile(), theirs);
  expect((await failure(setup.installService(quiet)))?.message).toContain("/srv/other");
  expect(await setup.uninstallService(quiet)).toBe(false);
  expect(fs.readFileSync(service.serviceFile(), "utf8")).toBe(theirs);
  expect(calls()).not.toContain("start");
}, 40_000);

test("uninstall leaves everything it ran running, without the service", async () => {
  expect(await setup.uninstallService(quiet)).toBe(false);
  await setup.installService(quiet);
  fs.writeFileSync(path.join(root, "helper.js"), "setInterval(() => {}, 1000);");
  await sup.startProcess({ name: "build-watch", script: "helper.js" });
  expect(await setup.uninstallService(quiet)).toBe(true);
  expect(await service.serviceStatus()).toMatchObject({ installed: false, pid: null });
  expect((await core())!.status).toBe("online");
  expect((await sup.describeProcess("build-watch"))!.status).toBe("online");
}, 40_000);

test("the summary asks for attention only when something is missing", () => {
  const s = { manager: "systemd" as const, name: "x", file: "", installed: true, current: true, enabled: true, pid: 7, foreign: null };
  const level = (over: object, daemonPid: number | null = 7, production = true) => service.serviceSummary({ ...s, ...over }, { daemonPid, production }).level;
  expect(level({})).toBe("ok");
  expect(level({}, 8)).toBe("warn"); // runs outside it
  expect(level({ enabled: false })).toBe("warn");
  expect(level({ installed: false, pid: null })).toBe("warn");
  expect(level({ installed: false, pid: null }, 7, false)).toBe("off"); // development
});

test("paths with spaces and symbols survive the service files", () => {
  const project = "/srv/my 100% & <site>";
  expect(service.projectOf(service.systemdUnit({ project }))).toBe(project);
  expect(service.projectOf(service.launchdPlist({ project }))).toBe(project);
  expect(service.systemdUnit({ project: "/srv/x", bun: "/opt/my bun/bun" })).toContain('ExecStart="/opt/my bun/bun" ');
});
