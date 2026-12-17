/**
 * What a test run leaves on disk, and how it is swept.
 *
 * Every artifact a test creates carries the pid of the test process at the
 * end of its name:
 *
 *   sites/__loopar_test_<pid>__/        (also _wizard_, _rollback_)
 *   backups/__loopar_test_<pid>__/
 *   apps/loopar-test-<pid>/             (bootTestTenant({ entities }))
 *   <folder>/loopar-test-<kind>-<pid>/  (anything else a test writes into apps/, sites/ or backups/)
 *
 * teardown() removes them, but a run that is interrupted (Ctrl+C, kill,
 * a crash) never gets there. So every run sweeps first: whatever belongs to
 * a process that no longer exists is removed. A live process's artifacts are
 * never touched, so two runs at the same time are safe.
 */
import fs from "node:fs";
import path from "node:path";

/** Throwaway tenants (sites/ and backups/): the pid is group 2. */
export const TEST_TENANT_PATTERN = /^__loopar_(test|wizard|rollback)_(\d+)__$/;
/** Throwaway apps, and any test folder in the dashed form: the pid is group 1. */
export const TEST_APP_PATTERN = /^loopar-test-(?:[a-z0-9]+-)*?(\d+)$/;

/** The pid a test artifact's name carries, or null when it isn't one. */
export function testArtifactPid(folder: "sites" | "backups" | "apps", name: string): number | null {
  const tenant = folder !== "apps" ? TEST_TENANT_PATTERN.exec(name) : null;
  if (tenant) return Number(tenant[2]);
  // The dashed form works anywhere (a restored tenant's name can't hold "_").
  const dashed = TEST_APP_PATTERN.exec(name);
  return dashed ? Number(dashed[1]) : null;
}

function isAlive(pid: number) {
  if (pid === process.pid) return true;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM"; // exists, owned by someone else
  }
}

/**
 * Removes the test artifacts of processes that are gone. `alsoPids`: pids
 * known to be finished even if the system hasn't reaped them yet (a child
 * that was just killed). Returns the removed paths, repo-relative.
 */
export function sweepTestLeftovers(root: string, { alsoPids = [] as number[] } = {}): string[] {
  const finished = new Set(alsoPids);
  const removed: string[] = [];
  for (const folder of ["sites", "backups", "apps"] as const) {
    let names: string[] = [];
    try { names = fs.readdirSync(path.join(root, folder)); } catch { continue; }
    for (const name of names) {
      const pid = testArtifactPid(folder, name);
      if (pid === null || (!finished.has(pid) && isAlive(pid))) continue;
      try {
        fs.rmSync(path.join(root, folder, name), { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
        removed.push(`${folder}/${name}`);
      } catch { /* best effort: the next run tries again */ }
    }
  }
  return removed;
}
