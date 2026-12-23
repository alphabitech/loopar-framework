'use strict';

/**
 * Where the edge keeps its certificates: `certs/` at the project root (out of
 * git, out of every tenant — a certificate belongs to a domain, and a domain
 * can move between tenants).
 *
 *   certs/accounts/<ca-host>.json    ACME account key + URL, per CA
 *   certs/live/<domain>/key.pem      private key (0600)
 *   certs/live/<domain>/cert.pem     chain, leaf first
 *   certs/live/<domain>/state.json   last attempt, failures, next try
 *
 * A certificate is only ever replaced by one that was issued, parsed and
 * matched against its key: a failed renewal leaves the working one in place.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export interface CertState {
  lastAttempt?: string | null;
  lastError?: string | null;
  failures?: number;
  /** ISO time before which no new attempt is made (backoff). */
  nextAttempt?: string | null;
  issuedAt?: string | null;
  /** Directory URL of the CA that issued it (staging vs production). */
  issuer?: string | null;
  /** Set by `bun loopar certs renew <domain>`: renew on the next pass. */
  forceRenew?: boolean;
}

export interface StoredCert {
  domain: string;
  keyPem: string;
  certPem: string;
  notBefore: Date;
  notAfter: Date;
  issuerName: string;
}

export interface AccountRecord {
  directoryUrl: string;
  keyPem: string;
  url: string | null;
  email: string | null;
}

/** A hostname that may become a file name (no traversal, no separators). */
export function isSafeDomain(domain: string) {
  return /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(domain);
}

/** ACME tokens are base64url. */
const isSafeToken = (token: string) => /^[A-Za-z0-9_-]{1,256}$/.test(token);

function writeAtomic(file: string, data: string, mode = 0o644) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, data, { mode });
  fs.renameSync(tmp, file);
}

const readText = (file: string) => {
  try { return fs.readFileSync(file, 'utf8'); } catch { return null; }
};

/**
 * Parse `certPem` and check it is usable for `domain` with `keyPem`. Throws
 * with the reason otherwise.
 */
export function inspectCert(domain: string, keyPem: string, certPem: string): StoredCert {
  const leafPem = certPem.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/)?.[0];
  if (!leafPem) throw new Error('No certificate in the PEM.');
  const x509 = new crypto.X509Certificate(leafPem);
  if (!x509.checkPrivateKey(crypto.createPrivateKey(keyPem))) throw new Error('The certificate does not match its key.');
  if (!x509.checkHost(domain)) throw new Error(`The certificate does not cover ${domain}.`);
  return {
    domain,
    keyPem,
    certPem,
    notBefore: new Date(x509.validFrom),
    notAfter: new Date(x509.validTo),
    issuerName: x509.issuer.replace(/\n/g, ', '),
  };
}

export class CertStore {
  readonly root: string;

  constructor(root = path.join(process.cwd(), 'certs')) {
    this.root = root;
  }

  #dir(domain: string) {
    if (!isSafeDomain(domain)) throw new Error(`Not a valid domain: ${domain}`);
    return path.join(this.root, 'live', domain);
  }

  /** The stored certificate for `domain`, or null when missing or unusable. */
  read(domain: string): StoredCert | null {
    const dir = this.#dir(domain);
    const keyPem = readText(path.join(dir, 'key.pem'));
    const certPem = readText(path.join(dir, 'cert.pem'));
    if (!keyPem || !certPem) return null;
    try {
      return inspectCert(domain, keyPem, certPem);
    } catch {
      return null;
    }
  }

  /** Store a certificate after checking it; the previous one stays if this throws. */
  write(domain: string, keyPem: string, certPem: string, issuer: string): StoredCert {
    const cert = inspectCert(domain, keyPem, certPem);
    const dir = this.#dir(domain);
    writeAtomic(path.join(dir, 'key.pem'), keyPem, 0o600);
    writeAtomic(path.join(dir, 'cert.pem'), certPem);
    this.setState(domain, {
      issuedAt: new Date().toISOString(),
      issuer,
      lastError: null,
      failures: 0,
      nextAttempt: null,
      forceRenew: false,
    });
    return cert;
  }

  state(domain: string): CertState {
    try {
      return JSON.parse(readText(path.join(this.#dir(domain), 'state.json')) || '{}');
    } catch {
      return {};
    }
  }

  setState(domain: string, patch: CertState): CertState {
    const next = { ...this.state(domain), ...patch };
    writeAtomic(path.join(this.#dir(domain), 'state.json'), JSON.stringify(next, null, 2) + '\n');
    return next;
  }

  /**
   * Record a failed attempt and when to try again: 5 min, 10, 20… capped at
   * 12 h, so a misconfigured domain never runs into the CA's rate limits.
   */
  recordFailure(domain: string, error: string, now = Date.now()): CertState {
    const failures = (this.state(domain).failures || 0) + 1;
    const delay = Math.min(5 * 60_000 * 2 ** (failures - 1), 12 * 3_600_000);
    return this.setState(domain, {
      lastAttempt: new Date(now).toISOString(),
      lastError: error,
      failures,
      nextAttempt: new Date(now + delay).toISOString(),
    });
  }

  /** Domains that have a directory under live/ (with or without a usable cert). */
  domains(): string[] {
    try {
      return fs.readdirSync(path.join(this.root, 'live')).filter(isSafeDomain).sort();
    } catch {
      return [];
    }
  }

  // http-01 tokens also live on disk: during the supervisor's overlap reload
  // two cores share :80 and the CA may reach the one that didn't publish it.

  putChallenge(token: string, value: string) {
    if (isSafeToken(token)) writeAtomic(path.join(this.root, 'challenges', token), value);
  }

  getChallenge(token: string): string | null {
    return isSafeToken(token) ? readText(path.join(this.root, 'challenges', token)) : null;
  }

  dropChallenge(token: string) {
    if (isSafeToken(token)) fs.rmSync(path.join(this.root, 'challenges', token), { force: true });
  }

  account(directoryUrl: string): AccountRecord | null {
    try {
      const rec = JSON.parse(readText(this.#accountFile(directoryUrl)) || 'null');
      return rec?.keyPem ? rec : null;
    } catch {
      return null;
    }
  }

  saveAccount(rec: AccountRecord) {
    writeAtomic(this.#accountFile(rec.directoryUrl), JSON.stringify(rec, null, 2) + '\n', 0o600);
  }

  #accountFile(directoryUrl: string) {
    const host = new URL(directoryUrl).host.replace(/[^a-z0-9.-]/gi, '_');
    return path.join(this.root, 'accounts', `${host}.json`);
  }
}
