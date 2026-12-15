/**
 * Resource usage of the supervised processes, like pm2's monit: CPU and
 * memory of each process and of every process below it (the sibling cores a
 * clustered core starts, esbuild, a build's vite…).
 *
 * CPU is measured, not read: the cumulative CPU time of each process is
 * sampled and CPU% = Δcpu / Δwall (100% = one full core). `ps %cpu` would be
 * a lifetime average on Linux. Linux reads /proc (no subprocess); elsewhere
 * (macOS) one `ps` per sample.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

export interface ProcSample {
  pid: number;
  ppid: number;
  /** Cumulative CPU seconds (user + system). */
  cpu: number;
  /** Resident memory, bytes. */
  rss: number;
  args: string;
}

export interface TreeNode {
  pid: number;
  ppid: number;
  depth: number;
  label: string;
  /** % of one core since the previous sample; null on the first one. */
  cpu: number | null;
  rss: number;
}

const LINUX = process.platform === 'linux';
const CLOCK_TICKS = 100; // USER_HZ: 100 on every Linux build Loopar runs on

let pageSize: number | null = null;
function linuxPageSize() {
  if (pageSize) return pageSize;
  const r = spawnSync('getconf', ['PAGESIZE'], { encoding: 'utf8' });
  pageSize = Number(r.stdout?.trim()) || 4096;
  return pageSize;
}

function readLinux(): Map<number, ProcSample> {
  const out = new Map<number, ProcSample>();
  const page = linuxPageSize();
  let dirs: string[] = [];
  try { dirs = fs.readdirSync('/proc'); } catch { return out; }
  for (const d of dirs) {
    if (!/^\d+$/.test(d)) continue;
    let stat: string;
    try { stat = fs.readFileSync(`/proc/${d}/stat`, 'utf8'); } catch { continue; }
    // "pid (comm) state ppid …" — comm may hold spaces and parentheses.
    const f = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
    out.set(Number(d), {
      pid: Number(d),
      ppid: Number(f[1]),
      cpu: (Number(f[11]) + Number(f[12])) / CLOCK_TICKS,
      rss: Number(f[21]) * page,
      args: '',
    });
  }
  return out;
}

/** "[[dd-]hh:]mm:ss[.cc]" → seconds. */
function cpuTime(t: string) {
  let days = 0;
  const dash = t.indexOf('-');
  if (dash > 0) { days = Number(t.slice(0, dash)); t = t.slice(dash + 1); }
  const parts = t.split(':').map(Number).reverse();
  return days * 86400 + (parts[0] || 0) + (parts[1] || 0) * 60 + (parts[2] || 0) * 3600;
}

function readPs(): Map<number, ProcSample> {
  const out = new Map<number, ProcSample>();
  const r = spawnSync('ps', ['-A', '-o', 'pid=,ppid=,rss=,time=,args='], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  for (const line of (r.stdout || '').split('\n')) {
    const m = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/.exec(line);
    if (!m) continue;
    out.set(Number(m[1]), { pid: Number(m[1]), ppid: Number(m[2]), rss: Number(m[3]) * 1024, cpu: cpuTime(m[4]), args: m[5] });
  }
  return out;
}

function argsOf(p: ProcSample) {
  if (p.args || !LINUX) return p.args;
  try { p.args = fs.readFileSync(`/proc/${p.pid}/cmdline`, 'utf8').split('\0').filter(Boolean).join(' '); } catch { /* gone */ }
  return p.args;
}

/** A short name for a process: its script (core.js, run-vite.ts) or its executable (esbuild). */
export function labelOf(args: string) {
  const tokens = args.split(/\s+/).filter(Boolean);
  const script = tokens.slice(1).find((t) => /\.(m?[jt]sx?)$/.test(t));
  if (script) return path.basename(script);
  const exe = path.basename(tokens[0] || '?');
  const flag = tokens[1]?.startsWith('-') ? ` ${tokens[1]}` : tokens[1] && !tokens[1].includes('/') ? ` ${tokens[1]}` : '';
  return `${exe}${flag}`.slice(0, 32);
}

/** The previous sample of each pid, for CPU deltas. */
const previous = new Map<number, { cpu: number; at: number }>();

/**
 * One sample: for each root pid, its tree (root first, children below, in
 * depth-first order) with CPU% and memory. Pids that are gone are left out.
 */
export function sampleTrees(roots: number[]): Map<number, TreeNode[]> {
  const at = Date.now();
  const all = LINUX ? readLinux() : readPs();
  const children = new Map<number, number[]>();
  for (const p of all.values()) {
    const list = children.get(p.ppid);
    if (list) list.push(p.pid); else children.set(p.ppid, [p.pid]);
  }
  // Each root owns its tree; a root found below another one (every managed
  // process is a child of the daemon) is left to its own tree.
  const rootSet = new Set(roots);
  const seen = new Set<number>();
  const result = new Map<number, TreeNode[]>();
  for (const root of roots) {
    if (!all.has(root)) continue;
    const nodes: TreeNode[] = [];
    const walk = (pid: number, depth: number) => {
      const p = all.get(pid);
      if (!p || seen.has(pid) || depth > 6 || (depth > 0 && rootSet.has(pid))) return;
      seen.add(pid);
      const prev = previous.get(pid);
      const cpu = prev && at > prev.at ? Math.max(0, ((p.cpu - prev.cpu) / ((at - prev.at) / 1000)) * 100) : null;
      nodes.push({ pid, ppid: p.ppid, depth, label: labelOf(argsOf(p)), cpu, rss: p.rss });
      for (const c of (children.get(pid) || []).sort((a, b) => a - b)) walk(c, depth + 1);
    };
    walk(root, 0);
    result.set(root, nodes);
  }
  // Keep the deltas of the pids we follow only (pids are reused).
  for (const pid of [...previous.keys()]) if (!seen.has(pid)) previous.delete(pid);
  for (const pid of seen) previous.set(pid, { cpu: all.get(pid)!.cpu, at });
  return result;
}
