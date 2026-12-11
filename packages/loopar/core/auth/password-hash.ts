/**
 * Password hashing — Bun.password (argon2id), no native addon.
 *
 * Hashes made before Loopar ran on Bun (the `argon2` package) write their
 * parameters as `m=…,p=…,t=…`; Bun's parser only reads them in the PHC
 * order `m=…,t=…,p=…`. The parameters are named, so reordering them reads
 * the very same hash: existing passwords keep working.
 */

/** Same cost as the `argon2` package's defaults: 64 MiB, 3 passes. */
const OPTIONS = { algorithm: 'argon2id', memoryCost: 65536, timeCost: 3 } as const;

/** `$argon2id$v=19$m=65536,p=4,t=3$…` → `$argon2id$v=19$m=65536,t=3,p=4$…` */
export function normalizeArgon2(stored: string): string {
  return stored.replace(/^(\$argon2(?:id|i|d)\$v=\d+\$)([^$]+)/, (whole, head: string, params: string) => {
    const kv = Object.fromEntries(params.split(',').map((p) => p.split('=')));
    if (!kv.m || !kv.t || !kv.p) return whole;
    return `${head}m=${kv.m},t=${kv.t},p=${kv.p}`;
  });
}

export const isArgon2 = (stored: string) => stored.startsWith('$argon2');

export function hashPassword(plain: string): Promise<string> {
  return Bun.password.hash(plain, OPTIONS);
}

export function verifyArgon2(plain: string, stored: string): Promise<boolean> {
  return Bun.password.verify(plain, normalizeArgon2(stored));
}
