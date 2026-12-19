import { test } from "node:test";
import assert from "node:assert/strict";
import "loopar"; // load the framework first: db-env and loopar import each other
import { testServerConnection } from "db-env";

test("SQL Server and Oracle say how to add the driver Loopar doesn't install", async () => {
  for (const [dialect, driver] of [["mssql", "tedious"], ["oracle", "oracledb"]]) {
    let installed = true;
    try { Bun.resolveSync(driver, process.cwd()); } catch { installed = false; }
    if (installed) continue; // added on this machine
    const { ok, error } = await testServerConnection({ dialect, connection: { host: "127.0.0.1" } });
    assert.equal(ok, false);
    assert.match(error, new RegExp(`bun add ${driver}`));
  }
});
