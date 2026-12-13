/**
 * A minimal ACME CA for the edge's tests (test/integration/edge-acme.test.ts):
 * verifies every JWS like a real CA, rejects some nonces (clients must
 * retry), validates http-01 by connecting to the edge's http port with the
 * domain in the Host header (no DNS needed), and signs certificates with a
 * throwaway CA through the openssl CLI (OpenSSL 3: -copy_extensions).
 * Domains starting with `broken.` fail validation, like a domain whose DNS
 * points elsewhere.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

export function startFakeCa({ dir, validatePort, rejectNonceEvery = 4 }) {
  fs.mkdirSync(dir, { recursive: true });
  const caKey = path.join(dir, 'ca.key'), caCrt = path.join(dir, 'ca.crt');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:P-256', '-nodes',
    '-keyout', caKey, '-out', caCrt, '-days', '2', '-subj', '/CN=Fake ACME CA'], { stdio: 'ignore' });

  const nonces = new Set<string>();
  const accounts = new Map<string, any>();
  const orders = new Map<string, any>();
  const authzs = new Map<string, any>();
  const stats = { badNonces: 0, validations: 0, issued: 0, jwsChecked: 0 };
  let nonceCount = 0;
  let base = '';
  const nonce = () => { const n = crypto.randomBytes(12).toString('base64url'); nonces.add(n); return n; };
  const json = (body, init: any = {}) => new Response(JSON.stringify(body), {
    ...init, headers: { 'content-type': 'application/json', 'replay-nonce': nonce(), ...(init.headers || {}) },
  });
  const problem = (type, detail, status = 400) => json({ type: `urn:ietf:params:acme:error:${type}`, detail }, { status });

  async function verify(req: Request) {
    const body = await req.json();
    const header = JSON.parse(Buffer.from(body.protected, 'base64url').toString());
    if (header.alg !== 'ES256') throw ['badSignatureAlgorithm', 'ES256 only'];
    if (!nonces.delete(header.nonce)) throw ['badNonce', 'unknown nonce'];
    if (++nonceCount % rejectNonceEvery === 0) { stats.badNonces++; throw ['badNonce', 'random rejection']; }
    if (header.url !== req.url) throw ['malformed', `url mismatch ${header.url} vs ${req.url}`];
    const jwk = header.jwk || accounts.get(header.kid)?.jwk;
    if (!jwk) throw ['accountDoesNotExist', 'no such account'];
    const key = crypto.createPublicKey({ key: jwk, format: 'jwk' });
    const ok = crypto.verify('sha256', Buffer.from(`${body.protected}.${body.payload}`), { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(body.signature, 'base64url'));
    if (!ok) throw ['unauthorized', 'bad signature'];
    stats.jwsChecked++;
    const payload = body.payload === '' ? null : JSON.parse(Buffer.from(body.payload, 'base64url').toString());
    return { header, payload };
  }

  const server = Bun.serve({
    port: 0,
    async fetch(req) {
      const url = new URL(req.url);
      const p = url.pathname;
      if (p === '/dir') return json({ newNonce: `${base}/nonce`, newAccount: `${base}/account`, newOrder: `${base}/order` });
      if (p === '/nonce') return new Response(null, { headers: { 'replay-nonce': nonce() } });
      let header, payload;
      try { ({ header, payload } = await verify(req)); } catch (e) {
        if (Array.isArray(e)) return problem(e[0], e[1], e[0] === 'unauthorized' ? 403 : 400);
        throw e;
      }
      if (p === '/account') {
        if (!payload?.termsOfServiceAgreed) return problem('malformed', 'tos');
        const kid = `${base}/acct/${crypto.randomBytes(4).toString('hex')}`;
        accounts.set(kid, { jwk: header.jwk, contact: payload.contact });
        return json({ status: 'valid' }, { status: 201, headers: { location: kid } });
      }
      if (p === '/order') {
        const id = crypto.randomBytes(4).toString('hex');
        const order = { id, status: 'pending', identifiers: payload.identifiers, authorizations: [], finalize: `${base}/finalize/${id}`, kid: header.kid };
        for (const ident of payload.identifiers) {
          const aid = crypto.randomBytes(4).toString('hex');
          const token = crypto.randomBytes(16).toString('base64url');
          authzs.set(aid, { status: 'pending', identifier: ident, order: id, jwk: accounts.get(header.kid).jwk,
            challenges: [{ type: 'http-01', url: `${base}/chall/${aid}`, token, status: 'pending' }] });
          order.authorizations.push(`${base}/authz/${aid}`);
        }
        orders.set(id, order);
        return json(order, { status: 201, headers: { location: `${base}/orderobj/${id}` } });
      }
      if (p.startsWith('/authz/')) return json(authzs.get(p.split('/')[2]));
      if (p.startsWith('/chall/')) {
        const a = authzs.get(p.split('/')[2]);
        const ch = a.challenges[0];
        ch.status = 'processing'; a.status = 'pending';
        // Validate asynchronously, like a real CA.
        setTimeout(async () => {
          stats.validations++;
          const jwk = a.jwk;
          const thumb = crypto.createHash('sha256').update(JSON.stringify({ crv: jwk.crv, kty: jwk.kty, x: jwk.x, y: jwk.y })).digest('base64url');
          try {
            // broken.* simulates a domain whose DNS points elsewhere.
            const probeToken = a.identifier.value.startsWith('broken.') ? 'elsewhere' : ch.token;
            const r = await fetch(`http://127.0.0.1:${validatePort}/.well-known/acme-challenge/${probeToken}`, { headers: { host: a.identifier.value } });
            const text = (await r.text()).trim();
            const ok = r.status === 200 && text === `${ch.token}.${thumb}`;
            ch.status = a.status = ok ? 'valid' : 'invalid';
            if (!ok) ch.error = { type: 'urn:ietf:params:acme:error:unauthorized', detail: `got ${r.status} ${text.slice(0, 40)}` };
          } catch (e) { ch.status = a.status = 'invalid'; ch.error = { type: 'urn:ietf:params:acme:error:connection', detail: String(e) }; }
          const order = orders.get(a.order);
          const all = order.authorizations.map((u) => authzs.get(u.split('/').pop()));
          if (all.every((x) => x.status === 'valid')) order.status = 'ready';
          if (all.some((x) => x.status === 'invalid')) order.status = 'invalid';
        }, 50);
        return json(ch);
      }
      if (p.startsWith('/orderobj/')) {
        const o = orders.get(p.split('/')[2]);
        return json(o, { headers: o.status === 'pending' || o.status === 'processing' ? { 'retry-after': '1' } : {} });
      }
      if (p.startsWith('/finalize/')) {
        const o = orders.get(p.split('/')[2]);
        if (o.status !== 'ready') return problem('orderNotReady', o.status, 403);
        const csrFile = path.join(dir, `${o.id}.csr`);
        fs.writeFileSync(csrFile, Buffer.from(payload.csr, 'base64url'));
        const text = execFileSync('openssl', ['req', '-inform', 'DER', '-in', csrFile, '-noout', '-verify', '-text'], { stdio: ['ignore', 'pipe', 'pipe'] }).toString();
        const sans = [...text.matchAll(/DNS:([^,\s]+)/g)].map((m) => m[1]).sort();
        const wanted = o.identifiers.map((i) => i.value).sort();
        if (sans.join() !== wanted.join()) return problem('badCSR', `SAN ${sans} != ${wanted}`);
        const crt = path.join(dir, `${o.id}.crt`);
        execFileSync('openssl', ['x509', '-req', '-inform', 'DER', '-in', csrFile, '-CA', caCrt, '-CAkey', caKey,
          '-CAcreateserial', '-out', crt, '-days', '90', '-copy_extensions', 'copy'], { stdio: 'ignore' });
        o.status = 'processing';
        setTimeout(() => { o.status = 'valid'; o.certificate = `${base}/cert/${o.id}`; stats.issued++; }, 100);
        return json(o);
      }
      if (p.startsWith('/cert/')) {
        const id = p.split('/')[2];
        return new Response(fs.readFileSync(path.join(dir, `${id}.crt`), 'utf8') + fs.readFileSync(caCrt, 'utf8'),
          { headers: { 'content-type': 'application/pem-certificate-chain', 'replay-nonce': nonce() } });
      }
      return problem('malformed', `no route ${p}`, 404);
    },
  });
  base = `http://127.0.0.1:${server.port}`;
  return { server, directoryUrl: `${base}/dir`, caCrt, stats };
}
