/**
 * What Loopar Studio (a project of its own) asks the running core, through
 * bin/agent.ts: which Git account an app's repository uses and to push with
 * it, and to make apps. The accounts and their tokens are in the owner's
 * tenant; the token never leaves the core.
 *
 * Same trust as backup/ipc.ts: only who can reach this project's supervisor
 * socket (same OS user) can ask. As in App Manager, code is only pushed where
 * it is developed (source lock).
 *
 * Request  (supervisor `send`):          { type: 'process:msg', topic: 'loopar:builder', data: { id, op, app } }
 * Reply    (process.send → subscribers): { type: 'process:msg', data: { topic: 'loopar:builder:reply', id, ok, account? | message?, error? } }
 * ops: account → who signs (no token), or null · push → pushes the app's commits
 *      visit → the session of a few minutes with which a page of the desk is looked at, in development
 *      build-kit, build-tool, build-check, build, build-undo → a new app, or what one lacks (apps/loopar/modules/ai/build-kit.ts)
 */
import path from 'node:path';
import { getOrCreateTenantInstance, loopar } from '../loopar.ts';
import { controlPlaneTenants, tenants } from '../../bin/tenant/tenant-builder.ts';
import { isPrimaryCore } from '../cluster/cluster.ts';
import { coreEnv, sourceLockEnabled } from '../config/core-config.ts';
import { requestContext } from './router/request-context.ts';

export const BUILDER_IPC_TOPIC = 'loopar:builder';

const gitActions = () => import(path.join(process.cwd(), 'apps/loopar/modules/developer/entities/app-manager/git-actions.ts'));

/** On the owner's tenant with an account for the app's repository (the first one, when several have it). */
async function onOwner(op: string, app: string) {
  const { serverAccount, pushApp } = await gitActions();
  for (const name of controlPlaneTenants()) {
    await getOrCreateTenantInstance(name);
    const done = await requestContext.run({ tenant: { name } } as any, async () => {
      const account = await serverAccount(app);
      if (!account) return null;
      if (op === 'account') return { account: { name: account.name, author: account.author } };
      if (op !== 'push') throw new Error(`unknown op "${op}"`);
      if (sourceLockEnabled()) throw new Error('This server is in production: apps are pushed from where they are developed.');
      // Files you left out of the commit don't stop it.
      return { message: (await pushApp(app, { account, dirty: true })).message };
    });
    if (done) return done;
  }
  if (op === 'account') return { account: null };
  throw new Error('No Git account for that repository. Add one in the desk: Developer › Git Account.');
}

const buildKit = () => import(path.join(process.cwd(), 'apps/loopar/modules/ai/build-kit.ts'));

/** In the owner's site, as its Administrator: whoever asks has the server's files at hand. */
async function making(op: string, { site, ...data }: Record<string, any>) {
  const name = controlPlaneTenants().find((t: string) => !site || t === site);
  if (!name) throw new Error('No site here runs the control plane: apps are made in it.');
  if (sourceLockEnabled() && op !== 'build-kit') throw new Error('This server is in production: apps are made where they are developed.');
  await getOrCreateTenantInstance(name);
  return await requestContext.run({ tenant: { name }, req: { __authUserName__: 'Administrator', headers: {} } } as any, async () => ({ ...(await (await buildKit()).buildOp(op, data)), site: name }));
}

/** Whoever asks has the files of the site, its secret too; even so, not where people work. */
async function visit(site: string) {
  if (sourceLockEnabled() || coreEnv() === 'production') throw new Error('This server is in production: its desk is only seen by who signs in.');
  const one = tenants().find((t: { name: string }) => t.name === site);
  if (!one) throw new Error(`There is no site "${site}".`);
  await getOrCreateTenantInstance(site);
  return await requestContext.run({ tenant: { name: site } } as any, async () => loopar.auth.pass('Administrator'));
}

let installed = false;

export function installBuilderIpc() {
  if (installed || typeof process.send !== 'function' || !isPrimaryCore()) return;
  installed = true;
  process.on('message', async (packet: { topic?: string; data?: Record<string, any> }) => {
    if (packet?.topic !== BUILDER_IPC_TOPIC) return;
    const { id, op, app, ...data } = packet.data || {};
    const reply = (data: Record<string, unknown>) => {
      try { process.send!({ type: 'process:msg', data: { topic: `${BUILDER_IPC_TOPIC}:reply`, id, ...data } }); }
      catch { /* the requester went away */ }
    };
    try {
      if (/^build/.test(String(op))) return reply({ ok: true, ...(await making(op, { ...data, app })) });
      if (op === 'visit') return reply({ ok: true, ...(await visit(String(data.site || ''))) });
      if (!/^[\w .-]+$/.test(String(app || '')) || String(app).startsWith('.')) throw new Error('app is required');
      reply({ ok: true, ...(await onOwner(op, app)) });
    } catch (e) {
      reply({ ok: false, error: String((e as Error)?.message || e).replace(/<[^>]+>/g, '') });
    }
  });
}
