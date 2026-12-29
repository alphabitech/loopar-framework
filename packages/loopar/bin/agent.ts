#!/usr/bin/env bun
/**
 * This Loopar, for Loopar Studio (a project of its own that works on the
 * apps of any of them): one op per run (agent/contract.ts). Each one
 * loads only what it needs: with the server down, or an app that breaks it,
 * the rest still answers.
 */
import path from "node:path";
import type { Ops, Reply } from "./agent/contract.ts";
import { CONTRACT } from "./agent/contract.ts";

const print = (r: Reply) => new Promise<void>((done) => { process.stdout.write(`\n${JSON.stringify(r)}\n`, () => done()); });
// Only the reply is read.
for (const k of ["log", "info", "warn", "error"] as const) console[k] = () => {};

const stop = new AbortController();
for (const signal of ["SIGTERM", "SIGINT"] as const) process.on(signal, () => { stop.abort(new Error("stopped")); setTimeout(() => process.exit(1), 2000).unref(); });

const core = () => import("../core/config/core-config.ts");
const manager = () => import("./process-manager.ts");
const checks = () => import("./agent/checks.ts");
const did = (ok: boolean | undefined) => { if (!ok) throw new Error("The server doesn't start: its log says why."); return true as const; };

/** Ask the running core (core/server/builder-ipc.ts). */
async function ask(op: string, data: Record<string, unknown>, timeoutMs = 120_000): Promise<any> {
  const { askProcess, CORE_PROCESS_NAME } = await manager();
  const topic = "loopar:builder", id = `${process.pid}-${Date.now().toString(36)}`;
  const reply = await askProcess(CORE_PROCESS_NAME, { type: "process:msg", topic, data: { ...data, id, op } }, (m) => m?.data?.topic === `${topic}:reply` && m.data.id === id, { timeoutMs });
  if (!reply.data.ok) throw new Error(reply.data.error || "Loopar refused");
  const { topic: _t, id: _i, ok: _o, ...rest } = reply.data;
  return rest;
}

const OPS: { [K in keyof Ops]: (a: Ops[K][0]) => Promise<Ops[K][1]> } = {
  async about() {
    const [c, { tenants, tenantUrl, isLocalDomain }] = await Promise.all([core(), import("./tenant/tenant-builder.ts")]);
    const { version } = await Bun.file(path.join(process.cwd(), "package.json")).json();
    const edge = c.edgeEnabled() ? c.edgeConfig() : null;
    // Without :80 of its own, a local domain is on the core's port.
    const port = (url: string, domain: string) => (!isLocalDomain(domain) || edge?.httpPort === 80 ? url : `${url}:${edge?.httpPort ?? c.corePort()}`);
    return {
      contract: CONTRACT, version, mode: c.coreEnv() === "production" ? "production" : "development", locked: c.sourceLockEnabled(),
      port: c.corePort(), edge: edge ? { http: edge.httpPort, https: edge.https ? edge.httpsPort : null } : null,
      sites: tenants().map((t) => ({ name: t.name, domain: t.domain, url: port(tenantUrl(t.name), t.domain), on: t.status === "active", controlPlane: !!t.controlPlane })),
      framework: true,
    };
  },
  async start() { return did(await (await manager()).startCoreProcess()); },
  async stop() { const m = await manager(); await m.stopProcess(m.CORE_PROCESS_NAME); return true; },
  async restart() { return did(await (await manager()).ensureCoreProcess()); },
  async check({ app, what }) {
    const c = await checks();
    if (what === "types") return c.checkTypes(app, stop.signal);
    if (what === "layers") return c.checkLayers(app, stop.signal);
    return c.hasTests(app) ? c.checkTests(app, stop.signal) : null;
  },
  async "has-tests"({ app }) { return (await checks()).hasTests(app); },
  async "code-types"({ file, content, known = {} }) {
    const { codeTypes, projectOf } = await import("../core/document/code-types.ts");
    const project = projectOf(file);
    return { project, ...codeTypes(process.cwd(), file, content, { known, project }) };
  },
  async configure({ port, edge }) {
    (await core()).setCoreConfig({ ...(port ? { port } : {}), ...(edge === undefined ? {} : { edge: { enabled: edge } }) });
    return true;
  },
  account: (a) => ask("account", a, 4000),
  push: (a) => ask("push", a),
  visit: ({ site }) => ask("visit", { site }, 15_000),
  "build-kit": (a) => ask("build-kit", a, 20_000),
  "build-tool": async (a) => (await ask("build-tool", a)).result,
  "build-check": (a) => ask("build-check", a),
  build: (a) => ask("build", a, 10 * 60_000),
  // `id` is the question's own.
  "build-undo": ({ site, id }) => ask("build-undo", { site, made: id }, 10 * 60_000),
};

const [op = "", given = ""] = process.argv.slice(2);
let code = 0;
try {
  if (!Object.hasOwn(OPS, op)) throw Object.assign(new Error(`This Loopar doesn't know "${op}".`), { code: "UNKNOWN_OP" });
  // A plan doesn't fit in a command line.
  const text = given === "-" ? await Bun.stdin.text() : given;
  await print({ agent: CONTRACT, ok: true, result: await OPS[op as keyof Ops](text ? JSON.parse(text) : {}) });
} catch (e: any) {
  code = 1;
  await print({ agent: CONTRACT, ok: false, error: String(e?.message || e).replace(/<[^>]+>/g, ""), ...(typeof e?.code === "string" ? { code: e.code } : {}) });
}
process.exit(code);
