/**
 * A stand-in core for test/unit/cluster.test.ts: the real cluster module, a
 * tiny HTTP server on the shared port. The primary (LOOPAR_CORE_INDEX unset)
 * starts its siblings with this same file.
 */
import { askCores, broadcast, coreIndex, isPrimaryCore, onCluster, startSiblings, stopSiblings } from "loopar/core/cluster/cluster";

const seen: string[] = [];
onCluster("note", (value: string) => { seen.push(value); });
onCluster("who", () => coreIndex());
onCluster("cluster:core-exit", (index: number) => { seen.push(`exit:${index}`); });

const server = Bun.serve({
  port: Number(process.env.PORT),
  reusePort: true,
  async fetch(req) {
    const url = new URL(req.url);
    const index = coreIndex();
    switch (url.pathname) {
      case "/whoami": return Response.json({ index, pid: process.pid });
      case "/note": {
        const value = url.searchParams.get("v") ?? "";
        seen.push(`self:${value}`);
        broadcast("note", value);
        return Response.json({ index });
      }
      case "/seen": return Response.json({ index, seen });
      case "/ask": return Response.json({ index, answers: await askCores("who") });
      case "/crash":
        if (index === 0) return new Response("not the primary", { status: 400 });
        setTimeout(() => process.exit(1), 20);
        return Response.json({ index });
    }
    return new Response("?", { status: 404 });
  },
});

if (isPrimaryCore()) {
  await startSiblings({ script: import.meta.path, readyTimeoutMs: 15_000 });
  process.on("SIGTERM", () => { stopSiblings(); server.stop(true); process.exit(0); });
  console.log("READY");
} else {
  process.send?.("ready");
  process.on("disconnect", () => process.exit(0));
  process.on("SIGINT", () => process.exit(0));
}
