/**
 * Source files the framework loads by convention — entity models and
 * controllers, `<entity>.api`, app installers, `jobs`, data migrations — can
 * be written in TypeScript or JavaScript. Node runs `.ts` itself (type
 * stripping), so a loader only has to find which of the two exists.
 *
 * Paths are given WITHOUT extension:
 *
 *   findSource('/abs/apps/erp/modules/sales/entities/invoice/invoice')
 *     → '/abs/.../invoice.ts' | '/abs/.../invoice.js' | null
 */
import fs from 'node:fs';

/** Tried in this order: a file moved to TypeScript wins over a leftover .js. */
export const SOURCE_EXTENSIONS = ['.ts', '.js'];

/** Extension of the source files the framework writes (models, controllers, installers, migrations). */
export const GENERATED_SOURCE_EXTENSION = 'ts';

/** A path that already names a source file (server or client). */
export const SOURCE_FILE_RE = /\.(ts|tsx|js|jsx|mjs)$/;

/** `name` without its source extension. */
export const stripSourceExtension = (file: string): string => String(file).replace(SOURCE_FILE_RE, '');

/** Is `ext` ('js', '.ts', …) one of the convention source extensions? */
export const isSourceExtension = (ext: string): boolean => SOURCE_EXTENSIONS.includes(`.${String(ext).replace(/^\./, '')}`);

/** The existing source file for `basePath` (no extension), or null. */
export function findSource(basePath: string): string | null {
  for (const ext of SOURCE_EXTENSIONS) {
    const file = basePath + ext;
    if (fs.existsSync(file)) return file;
  }
  return null;
}

/** The existing source file for `basePath`, or the path a new one would get. */
export function sourcePath(basePath: string): string {
  return findSource(basePath) ?? `${basePath}.${GENERATED_SOURCE_EXTENSION}`;
}
