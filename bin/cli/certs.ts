/**
 * `bun loopar certs` — the edge's HTTPS certificates (core/edge), read from
 * certs/ and config/core.json; works with the core up or down.
 *
 *   bun loopar certs                                      status of every public domain
 *   bun loopar certs renew <domain>                       renew it on the core's next pass (≤ 1 min)
 *   bun loopar certs email <address> [--staging|--production]   contact for the CA; which Let's Encrypt
 */
import { CertStore } from 'loopar/core/edge/cert-store';
import { domainStatus, isPublicDomain } from 'loopar/core/edge/edge';
import { routingTable } from 'loopar/bin/tenant/tenant-builder';
import { edgeEnabled, edgeConfig, setCoreConfig } from 'loopar/core/config/core-config';

const c = (code: number) => (s: string) => process.stdout.isTTY ? `\x1b[${code}m${s}\x1b[0m` : s;
const [green, yellow, red, gray, cyan] = [32, 33, 31, 90, 36].map(c);

export async function certsCmd(args: string[]) {
  const [sub, arg] = args;
  const store = new CertStore();

  if (sub === 'email') {
    if (!arg || !arg.includes('@')) {
      console.error(red('Usage: bun loopar certs email <address> [--staging|--production]'));
      process.exit(1);
    }
    const staging = args.includes('--staging') ? true : args.includes('--production') ? false : undefined;
    setCoreConfig({ edge: { email: arg, ...(staging === undefined ? {} : { staging }) } });
    console.log(green(`Certificates: contact ${arg}${staging === undefined ? '' : staging ? ', Let\'s Encrypt staging' : ', Let\'s Encrypt production'}.`));
    console.log(gray('Apply it: bun loopar restart'));
    return;
  }

  if (sub === 'renew') {
    if (!arg) {
      console.error(red('Usage: bun loopar certs renew <domain>'));
      process.exit(1);
    }
    store.setState(arg.toLowerCase(), { forceRenew: true, nextAttempt: null });
    console.log(green(`${arg}: renewal requested — the core picks it up within a minute (bun loopar logs).`));
    return;
  }

  const cfg = edgeConfig();
  const state = !edgeEnabled() ? yellow('off (core port only)') : cfg.https ? green('HTTPS on') : yellow('HTTPS off');
  console.log(cyan(`\nEdge ${state}`) +
    gray(` · CA ${cfg.directoryUrl.includes('staging') ? 'Let\'s Encrypt staging' : new URL(cfg.directoryUrl).host}` +
    ` · ports ${cfg.httpPort}/${cfg.httpsPort}${cfg.email ? ` · ${cfg.email}` : ' · no contact email (bun loopar certs email <address>)'}\n`));

  const domains = [...new Set(routingTable().domains.map((d: string) => String(d).toLowerCase()).filter(isPublicDomain))].sort();
  if (!domains.length) {
    console.log(gray('No public domains in the tenant catalog.\n'));
    return;
  }
  const width = Math.max(...domains.map((d) => d.length));
  for (const d of domains) {
    const s = domainStatus(store, d, false);
    const expiry = s.daysLeft === null
      ? red('no certificate')
      : (s.daysLeft < 14 ? yellow : green)(`${s.daysLeft} days left`) + gray(` (${s.notAfter!.slice(0, 10)})`);
    console.log(`  ${d.padEnd(width)}  ${expiry}`);
    if (s.lastError) console.log(gray(`  ${''.padEnd(width)}  last error: ${s.lastError}`) + (s.nextAttempt ? gray(` · next try ${s.nextAttempt}`) : ''));
  }
  console.log();
}
