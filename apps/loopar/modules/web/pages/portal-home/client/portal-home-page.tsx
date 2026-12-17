import { createSignal, For, onSettled, Show } from 'solid-js';
import { loopar, __ } from 'loopar';
import { Link } from '@link';
import { Button, buttonVariants } from '@cn/components/ui/button';
import { cn } from '@cn/lib/utils';
import { FileText, KeyRound, LayoutDashboard, RefreshCw, ShieldAlert } from '@@tools/icons';

/** Portal page: always opens at the top. */
export const config = { restoreScroll: false };

const call = (action?) => new Promise((resolve, reject) => {
  loopar.call('Portal Home', action, { freeze: false, success: resolve, error: reject });
});

const TONES = {
  green: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30',
  amber: 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30',
  red: 'bg-red-500/15 text-red-700 dark:text-red-400 border-red-500/30',
  blue: 'bg-sky-500/15 text-sky-700 dark:text-sky-400 border-sky-500/30',
  gray: 'bg-muted text-muted-foreground border-border',
};

/** Usual status words → tone; anything else is gray. */
const STATUS_TONE = {
  paid: 'green', approved: 'green', accepted: 'green', signed: 'green', completed: 'green', active: 'green',
  sent: 'blue', open: 'blue', pending: 'amber', 'partially paid': 'amber', draft: 'gray',
  overdue: 'red', declined: 'red', rejected: 'red', cancelled: 'gray', canceled: 'gray', expired: 'gray',
};

function Status(props: { value?: string }) {
  const tone = () => STATUS_TONE[String(props.value).toLowerCase()] || 'gray';
  return (
    <Show when={props.value}>
      <span class={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium', TONES[tone()])}>
        <span class="size-1.5 rounded-full bg-current" />
        {__(props.value)}
      </span>
    </Show>
  );
}

function Section(props: { section: any }) {
  const hasStatus = () => props.section.rows.some((r) => r.status);

  return (
    <section class="overflow-hidden rounded-xl border border-border bg-card">
      <header class="flex items-center justify-between gap-2 border-b px-4 py-3">
        <h2 class="flex items-center gap-2 font-semibold">
          <FileText class="h-4 w-4 text-muted-foreground" /> {__(props.section.label)}
          <span class="text-xs font-normal text-muted-foreground">({props.section.total})</span>
        </h2>
        <Show when={props.section.more}><Link to={props.section.more} variant="ghost" size="sm">{__("View all")}</Link></Show>
      </header>
      <div class="overflow-x-auto">
        <table class="w-full text-sm">
          <thead class="text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th class="px-4 py-2 font-medium">{__("Number")}</th>
              <For each={props.section.columns}>{(c: any) => (
                <th class={cn('px-4 py-2 font-medium', c.numeric && 'text-right')}>{__(c.label)}</th>
              )}</For>
              <Show when={hasStatus()}><th class="px-4 py-2 font-medium">{__("Status")}</th></Show>
              <th class="px-4 py-2" />
            </tr>
          </thead>
          <tbody>
            <For each={props.section.rows}>{(row: any) => (
              <tr class="border-t">
                <td class="px-4 py-2 font-medium">
                  <Show when={row.open} fallback={row.name}><a href={row.open} class="underline-offset-4 hover:underline">{row.name}</a></Show>
                </td>
                <For each={props.section.columns}>{(c: any) => (
                  <td class={cn('px-4 py-2', c.numeric && 'text-right tabular-nums')}>{row.cells[c.name] ?? '—'}</td>
                )}</For>
                <Show when={hasStatus()}><td class="px-4 py-2"><Status value={row.status} /></td></Show>
                <td class="px-4 py-2">
                  <div class="flex justify-end gap-2">
                    <For each={row.actions}>{(a: any) => (
                      <a href={a.href} class={buttonVariants({ size: 'sm', variant: a.primary ? 'default' : 'outline' })}>{__(a.label)}</a>
                    )}</For>
                    <Show when={row.open}>
                      <a href={row.open} class={buttonVariants({ size: 'sm', variant: 'ghost' })}>{__("Open")}</a>
                    </Show>
                  </div>
                </td>
              </tr>
            )}</For>
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default function PortalHomePage() {
  const [data, setData] = createSignal<any>(null, { ownedWrite: true });
  const [error, setError] = createSignal<string | null>(null, { ownedWrite: true });

  const load = () => {
    setError(null);
    call('summary').then(setData).catch((e) => setError(e?.message || __("We could not load your account.")));
  };

  onSettled(() => { load(); });

  const pages = () => data()?.pages || [];
  const sections = () => data()?.sections || [];
  const account = () => data()?.account || {};

  return (
    <Show
      when={!error()}
      fallback={
        <div class="mx-auto max-w-xl space-y-2 rounded-xl border border-border bg-card p-6 text-center">
          <ShieldAlert class="mx-auto h-8 w-8 text-muted-foreground" />
          <p class="text-sm">{error()}</p>
        </div>
      }
    >
      <Show when={data()} fallback={<p class="p-6 text-center text-sm text-muted-foreground">{__("Loading…")}</p>}>
        <div class="space-y-5 py-2">
          <header class="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h1 class="text-2xl font-bold">{__("Hello")}, {account().name}</h1>
              <Show when={account().email}><p class="text-sm text-muted-foreground">{account().email}</p></Show>
            </div>
            <Button size="sm" variant="ghost" onClick={load}><RefreshCw class="mr-1 h-4 w-4" /> {__("Refresh")}</Button>
          </header>

          <Show when={account().must_change_password}>
            <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm">
              <span class="flex items-center gap-2"><KeyRound class="h-4 w-4" /> {__("Choose a password so you can sign in any time.")}</span>
              <Link to="/portal/Profile/update" size="sm">{__("Set password")}</Link>
            </div>
          </Show>

          <Show when={pages().length > 0}>
            <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <For each={pages()}>{(p: any) => (
                <a href={p.href} class="group flex items-start gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/50">
                  <LayoutDashboard class="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                  <span class="min-w-0">
                    <span class="block font-semibold group-hover:text-primary">{__(p.label)}</span>
                    <Show when={p.description}><span class="block text-sm text-muted-foreground">{__(p.description)}</span></Show>
                  </span>
                </a>
              )}</For>
            </div>
          </Show>

          <For each={sections()}>{(s: any) => <Section section={s} />}</For>

          <Show when={!sections().length && !pages().length}>
            <div class="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
              {account().desk_user
                ? __("You are signed in with a staff account. This page lists the documents of portal users (customers).")
                : __("You have no documents yet. They will appear here as soon as we share them with you.")}
            </div>
          </Show>
        </div>
      </Show>
    </Show>
  );
}
