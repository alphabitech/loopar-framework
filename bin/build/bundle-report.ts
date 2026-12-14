/**
 * What the first load of any page downloads, by source: the entry chunk and
 * every chunk it imports statically (what main.html declares with
 * <script type="module"> and <link rel="modulepreload">). Anything else is
 * loaded later with import().
 *
 *   LOOPAR_SOURCEMAP=1 bun run build      (once: writes hidden .map files)
 *   bun run bundle-report                 (by folder)
 *   bun run bundle-report --files         (by source file)
 *   bun run bundle-report --all           (every chunk, initial and lazy)
 *
 * Bytes are minified bytes attributed to each source through the source map
 * (gzip is not attributable per module; the totals line gives it per chunk).
 * Don't deploy a build made with LOOPAR_SOURCEMAP: the .map files would be
 * served from /assets like any other file.
 */
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

const ROOT = process.cwd();
const CLIENT = path.join(ROOT, 'dist', 'client');
const args = new Set(process.argv.slice(2));
const byFile = args.has('--files');
const everything = args.has('--all');

const manifestPath = path.join(CLIENT, '.vite', 'manifest.json');
if (!fs.existsSync(manifestPath)) {
  console.error('❌ No dist/client/.vite/manifest.json — run a build first.');
  process.exit(1);
}
const manifest: Record<string, any> = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

// ---- chunks of the first load ------------------------------------------------
const entryKey = Object.keys(manifest).find((k) => manifest[k].isEntry);
const initial = new Set<string>();
const walk = (key: string) => {
  if (initial.has(key) || !manifest[key]) return;
  initial.add(key);
  for (const dep of manifest[key].imports || []) walk(dep);
};
walk(entryKey);

const chunkKeys = everything ? Object.keys(manifest).filter((k) => manifest[k].file?.endsWith('.js')) : [...initial];

// ---- source map → bytes per source ------------------------------------------
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_INDEX = new Map([...B64].map((c, i) => [c, i]));

/** Decodes one VLQ segment into its numbers. */
function decodeSegment(segment: string): number[] {
  const out: number[] = [];
  let value = 0;
  let shift = 0;
  for (const ch of segment) {
    const digit = B64_INDEX.get(ch);
    if (digit === undefined) break;
    value += (digit & 31) << shift;
    if (digit & 32) {
      shift += 5;
    } else {
      out.push(value & 1 ? -(value >>> 1) : value >>> 1);
      value = 0;
      shift = 0;
    }
  }
  return out;
}

/** Minified bytes of `code` attributed to each source of its map. */
function bytesBySource(code: string, map: any): Map<string, number> {
  const lines = code.split('\n');
  const result = new Map<string, number>();
  const add = (source: string, n: number) => result.set(source, (result.get(source) || 0) + n);
  let sourceIndex = 0;
  const mapLines = String(map.mappings || '').split(';');

  for (let li = 0; li < mapLines.length; li++) {
    const lineLength = (lines[li] || '').length;
    let col = 0;
    let current: string | null = null;
    let start = 0;
    let covered = 0;
    for (const seg of mapLines[li].split(',')) {
      if (!seg) continue;
      const v = decodeSegment(seg);
      col += v[0];
      if (current !== null) {
        add(current, col - start);
        covered += col - start;
      }
      if (v.length >= 4) {
        sourceIndex += v[1];
        current = map.sources[sourceIndex] ?? null;
      } else {
        current = null;
      }
      start = col;
    }
    if (current !== null) {
      add(current, lineLength - start);
      covered += lineLength - start;
    }
    if (lineLength > covered) add('(unmapped)', lineLength - covered);
  }
  return result;
}

// ---- grouping ---------------------------------------------------------------
/** A readable bucket for a source path. */
function bucketOf(source: string): string {
  if (source === '(unmapped)') return source;
  const clean = source.replace(/\\/g, '/').replace(/^(\.\.\/)+/, '').replace(/^\/?/, '');
  const nm = clean.lastIndexOf('node_modules/');
  if (nm >= 0) {
    const rest = clean.slice(nm + 'node_modules/'.length).split('/');
    return 'npm: ' + (rest[0].startsWith('@') ? `${rest[0]}/${rest[1]}` : rest[0]);
  }
  if (byFile) return clean;
  const parts = clean.split('/');
  // packages/loopar/src/<a>/<b>, packages/<pkg>/<a>, apps/<app>, app/<a>
  if (parts[0] === 'packages' && parts[1] === 'loopar' && parts[2] === 'src') return parts.slice(0, Math.min(parts.length - 1, 5)).join('/');
  if (parts[0] === 'packages') return parts.slice(0, Math.min(parts.length - 1, 3)).join('/');
  if (parts[0] === 'apps') return parts.slice(0, 2).join('/');
  return parts.slice(0, Math.min(parts.length - 1, 2)).join('/');
}

// ---- report -----------------------------------------------------------------
const totals = new Map<string, number>();
let minified = 0;
let gzipped = 0;
let withoutMap = 0;

for (const key of chunkKeys) {
  const file = path.join(CLIENT, manifest[key].file);
  if (!fs.existsSync(file)) continue;
  const code = fs.readFileSync(file, 'utf8');
  minified += code.length;
  gzipped += zlib.gzipSync(code).length;
  const mapFile = `${file}.map`;
  if (!fs.existsSync(mapFile)) {
    withoutMap++;
    totals.set(`(no map) ${manifest[key].name || key}`, (totals.get(`(no map) ${manifest[key].name || key}`) || 0) + code.length);
    continue;
  }
  const map = JSON.parse(fs.readFileSync(mapFile, 'utf8'));
  for (const [source, n] of bytesBySource(code, map)) {
    const bucket = bucketOf(source);
    totals.set(bucket, (totals.get(bucket) || 0) + n);
  }
}

if (withoutMap === chunkKeys.length) {
  console.error('❌ No .map files — build with: LOOPAR_SOURCEMAP=1 bun run build');
  process.exit(1);
}

const kb = (n: number) => (n / 1024).toFixed(1).padStart(7);
const rows = [...totals].sort((a, b) => b[1] - a[1]);
console.log(`\n${everything ? 'All chunks' : 'First load'}: ${chunkKeys.length} chunks · ${kb(minified).trim()} KB minified · ${kb(gzipped).trim()} KB gzipped\n`);
console.log('    KB  share  source');
for (const [bucket, n] of rows) {
  if (n < 512 && !byFile) continue;
  console.log(`${kb(n)}  ${((n / minified) * 100).toFixed(1).padStart(4)}%  ${bucket}`);
}
if (withoutMap) console.log(`\n(${withoutMap} chunk(s) had no .map)`);
