/**
 * The Loopars of this machine, for the Loopar Builder: each one says it is here when
 * its supervisor starts. Only where it is, in ~/.loopar/instances.json; what
 * it has is asked to it (contract.ts).
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export interface Instance { path: string; seenAt: number }

export const home = () => process.env.LOOPAR_HOME || path.join(os.homedir(), ".loopar");
const file = () => path.join(home(), "instances.json");

/** A folder with a Loopar inside. */
export const isLoopar = (dir: string) => fs.existsSync(path.join(dir, "packages/loopar/package.json")) && fs.existsSync(path.join(dir, "package.json"));

export function readInstances(): Instance[] {
  try {
    const list = JSON.parse(fs.readFileSync(file(), "utf8"));
    return Array.isArray(list) ? list.filter((i) => typeof i?.path === "string") : [];
  } catch { return []; }
}

function writeInstances(list: Instance[]) {
  fs.mkdirSync(home(), { recursive: true, mode: 0o700 });
  const tmp = `${file()}.${process.pid}`;
  fs.writeFileSync(tmp, `${JSON.stringify(list, null, 2)}\n`, { mode: 0o600 });
  fs.renameSync(tmp, file());
}

/** It is here. The way there may be a link: one folder is one Loopar. */
export function noteInstance(dir: string) {
  const at = fs.realpathSync(dir);
  if (!isLoopar(at)) return;
  writeInstances([...readInstances().filter((i) => i.path !== at), { path: at, seenAt: Date.now() }].sort((a, b) => a.path.localeCompare(b.path)));
}
