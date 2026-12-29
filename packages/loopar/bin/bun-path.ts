/**
 * `bun`, by its name, is the one running this: imported first by what starts
 * other programs. The scripts of package.json call it that way, and a boot
 * service (systemd, launchd) starts with a PATH where ~/.bun/bin isn't. Bun
 * lends itself to them only where there is no Node: with one, "bun: command
 * not found".
 */
import path from 'node:path';

if (Bun.which('bun', { PATH: process.env.PATH ?? '' }) !== process.execPath) {
  process.env.PATH = [path.dirname(process.execPath), process.env.PATH].filter(Boolean).join(path.delimiter);
}
