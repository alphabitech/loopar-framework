/*
 * A date_time is the Company's wall time in every engine, whatever zone the
 * server is in. Each combination is a process of its own: the server's zone is
 * the process's. Run it on the three engines after touching dates:
 *   LOOPAR_TEST_DIALECT=postgres LOOPAR_TEST_PG='{…}'      bun bin/test.ts test/integration/business-clock.test.ts
 *   LOOPAR_TEST_DIALECT=mysql    LOOPAR_TEST_MYSQL='{…}'   bun bin/test.ts test/integration/business-clock.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";

for (const [server, company] of [
  ["America/New_York", "America/New_York"],
  ["UTC", "America/New_York"],
  ["America/New_York", "America/Los_Angeles"],
  ["Asia/Tokyo", "America/Tegucigalpa"],
]) {
  test(`server in ${server}, Company in ${company}`, { timeout: 120_000 }, async () => {
    const child = spawn(process.execPath, ["test/support/business-clock.ts", company], { env: { ...process.env, TZ: server }, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    child.stdout.on("data", (d) => { out += d; });
    child.stderr.on("data", (d) => { out += d; });
    await once(child, "close");
    assert.match(out, /CLOCK OK/, out.split("\n").filter((l) => /error|expected|actual|^\s*[+-] /i.test(l)).slice(0, 12).join("\n") || out.slice(-1500));
  });
}
