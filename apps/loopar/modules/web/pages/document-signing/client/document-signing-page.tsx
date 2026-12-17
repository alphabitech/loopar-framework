import { createSignal, onSettled, Show } from 'solid-js';
import { loopar } from 'loopar';
import { Button } from '@cn/components/ui/button';
import { Input } from '@cn/components/ui/input';
import { Textarea } from '@cn/components/ui/textarea';
import { cn } from '@cn/lib/utils';
import { CheckCircle2, FileSignature, Loader2, Printer, ShieldCheck, XCircle } from '@@tools/icons';
import { __ } from "loopar";
import { PrintSheet } from '@loopar/print';

/** Web page: always opens at the top, never restores the scroll position. */
export const config = { restoreScroll: false };

/** Wording by purpose (the consent statement itself comes from the server, which stores it). */
const WORDS = {
  Signature: { pending: 'Awaiting your signature', done: 'Signed', block: 'Electronically signed', form: 'Sign this document', action: 'Sign document', decline: 'Decline to sign' },
  Approval: { pending: 'Awaiting your approval', done: 'Approved', block: 'Electronically approved', form: 'Approve this document', action: 'Approve', decline: 'Decline' },
};
const wordsOf = (request?) => WORDS[request?.purpose] || WORDS.Signature;

const call = (action?, body?) => new Promise<any>((resolve, reject) => {
  loopar.call('Signature Request', action, { body, freeze: false, success: resolve, error: reject });
});

const tokenFromUrl = () => new URLSearchParams(window.location.search).get('token') || '';

function Status(props: { request: any }) {
  const entry = () => {
    const map = {
      Signed: ['bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300', wordsOf(props.request).done],
      Pending: ['bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300', wordsOf(props.request).pending],
      Declined: ['bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300', 'Declined'],
      Expired: ['bg-muted text-muted-foreground', 'Link expired'],
      Revoked: ['bg-muted text-muted-foreground', 'Withdrawn by the sender'],
    };
    return map[props.request.status] || map.Expired;
  };
  return <span class={cn('rounded-full px-3 py-1 text-xs font-semibold', entry()[0])}>{entry()[1]}</span>;
}

const when = (iso?) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'long', timeStyle: 'long' }) : '');

function SignatureBlock(props: { request: any }) {
  return (
    <div class="mt-8 rounded-lg border-2 border-green-600/40 p-5">
      <p class="text-xs uppercase tracking-wider text-muted-foreground">{__(wordsOf(props.request).block)}</p>
      <p class="mt-2 font-serif text-2xl italic">{props.request.signed_name}</p>
      <p class="text-sm">{[props.request.signed_title, props.request.signer_email].filter(Boolean).join(' · ')}</p>
      <p class="mt-2 text-xs text-muted-foreground">
        {when(props.request.signed_at)} {__("· Document SHA-256")} {String(props.request.content_hash || '').slice(0, 16)}…
      </p>
    </div>
  );
}

function SignForm(props: { request: any; token: string; onDone: (request: any) => void }) {
  const [name, setName] = createSignal(props.request.signer_name || '', { ownedWrite: true });
  const [title, setTitle] = createSignal('', { ownedWrite: true });
  const [agree, setAgree] = createSignal(false, { ownedWrite: true });
  const [declining, setDeclining] = createSignal(false, { ownedWrite: true });
  const [reason, setReason] = createSignal('', { ownedWrite: true });
  const [busy, setBusy] = createSignal(false, { ownedWrite: true });
  const [error, setError] = createSignal('', { ownedWrite: true });
  const words = () => wordsOf(props.request);

  const run = (action: string, body: Record<string, any>) => {
    setBusy(true); setError('');
    call(action, { token: props.token, ...body })
      .then((r) => props.onDone(r.request))
      .catch((e) => setError(e?.message || 'Something went wrong. Try again.'))
      .finally(() => setBusy(false));
  };

  return (
    <Show
      when={!declining()}
      fallback={
        <div class="space-y-3 rounded-xl border p-5 print:hidden">
          <p class="font-semibold">{__(words().decline)}</p>
          <Textarea value={reason()} onInput={(e) => setReason(e.currentTarget.value)} placeholder={__("Tell the sender why (optional)")} rows={4} />
          <Show when={error()}><p class="text-sm text-destructive">{error()}</p></Show>
          <div class="flex gap-2">
            <Button variant="destructive" disabled={busy()} onClick={() => run('decline', { reason: reason() })}>
              <Show when={busy()}><Loader2 class="mr-2 size-4 animate-spin" /></Show>{__("Decline")}
            </Button>
            <Button variant="ghost" onClick={() => setDeclining(false)}>{__("Back")}</Button>
          </div>
        </div>
      }
    >
      <div class="space-y-4 rounded-xl border p-5 print:hidden">
        <p class="flex items-center gap-2 font-semibold"><FileSignature class="size-5 text-primary" /> {__(words().form)}</p>
        <div class="grid gap-3 sm:grid-cols-2">
          <label class="space-y-1.5">
            <span class="text-sm font-medium">{__("Full name")}</span>
            <Input value={name()} onInput={(e) => setName(e.currentTarget.value)} autocomplete="name" />
          </label>
          <label class="space-y-1.5">
            <span class="text-sm font-medium">{__("Title")}</span>
            <Input value={title()} onInput={(e) => setTitle(e.currentTarget.value)} placeholder={__("e.g. Operations Manager")} autocomplete="organization-title" />
          </label>
        </div>
        <Show when={name().trim()}><p class="font-serif text-2xl italic">{name()}</p></Show>
        <label class="flex items-start gap-3 text-sm">
          <input type="checkbox" class="mt-1 size-4 accent-[hsl(var(--primary))]" checked={agree()} onChange={(e) => setAgree(e.currentTarget.checked)} />
          <span>{props.request.consent}</span>
        </label>
        <Show when={error()}><p class="text-sm text-destructive">{error()}</p></Show>
        <div class="flex flex-wrap items-center gap-3">
          <Button disabled={busy() || !agree() || !name().trim()} onClick={() => run('sign', { signed_name: name(), signed_title: title(), agree: agree() })}>
            <Show when={busy()}><Loader2 class="mr-2 size-4 animate-spin" /></Show>{__(words().action)}
          </Button>
          <button type="button" class="text-sm text-muted-foreground underline" onClick={() => setDeclining(true)}>{__("Decline")}</button>
        </div>
      </div>
    </Show>
  );
}

const PRINT_CSS = '@media print { header:not(.lp-print-sheet header), footer:not(.lp-print-sheet footer), nav, .inset-0.z-50.border-r { display: none !important; } .lp-signing > *:not(.lp-print-sheet), .lp-signing > *:not(.lp-print-sheet) * { color: #1a1a1a !important; background: transparent !important; border-color: #d9d9d9 !important; } }';

/** Public page behind a signing link (`?token=`): read, sign or decline; signed copies stay printable. */
export default function DocumentSigningPage() {
  const [token, setToken] = createSignal('', { ownedWrite: true });
  const [request, setRequest] = createSignal<any>(null, { ownedWrite: true });
  const [error, setError] = createSignal('', { ownedWrite: true });

  onSettled(() => {
    const t = tokenFromUrl();
    setToken(t);
    if (!t) { setError('This signing link is incomplete.'); return; }
    call('document', { token: t })
      .then((r) => setRequest(r.request))
      .catch((e) => setError(e?.message || 'This signing link is not valid.'));
  });

  return (
    <Show
      when={!error()}
      fallback={
        <div class="mx-auto max-w-xl px-4 py-24 text-center">
          <XCircle class="mx-auto size-10 text-muted-foreground" />
          <p class="mt-4 text-lg font-semibold">{error()}</p>
        </div>
      }
    >
      <Show when={request()} fallback={<div class="flex justify-center py-24"><Loader2 class="size-8 animate-spin text-muted-foreground" /></div>}>
        <div class="lp-signing mx-auto max-w-3xl px-4 py-10">
          {/* On paper: no site chrome (the sheet's own header and footer stay), and dark ink whatever the site's theme. */}
          <style>{PRINT_CSS}</style>
          {/* A sheet carries its own letterhead and title: on paper this heading would repeat them. */}
          <div class={cn("mb-6 flex flex-wrap items-center justify-between gap-3", request().snapshot && "print:hidden")}>
            <div>
              <p class="text-sm text-muted-foreground">{request().company}</p>
              <h1 class="text-2xl font-bold">{request().title}</h1>
            </div>
            <div class="flex items-center gap-2">
              <Status request={request()} />
              <Button variant="outline" size="sm" class="print:hidden" onClick={() => window.print()}>
                <Printer class="mr-2 size-4" /> {__("Print / PDF")}
              </Button>
            </div>
          </div>

          <Show when={request().status === 'Signed'}>
            <p class="mb-6 flex items-center gap-2 rounded-lg bg-green-50 p-3 text-sm text-green-900 dark:bg-green-900/30 dark:text-green-200 print:hidden">
              <CheckCircle2 class="size-5" /> {__(wordsOf(request()).done)}{__(". A confirmation was emailed to")} {request().signer_email}{__(". Keep this link to view or print your copy.")}
            </p>
          </Show>

          <Show
            when={request().snapshot}
            fallback={
              <article
                class="prose prose-sm max-w-none rounded-xl border bg-card p-6 dark:prose-invert sm:p-10 [&_.anchor]:hidden [&_table]:w-full"
                innerHTML={request().html}
              />
            }
          >
            {/* A record on its Print Format: the sheet the desk prints. */}
            <PrintSheet snapshot={request().snapshot} class="mx-auto shadow-sm" />
          </Show>

          <Show when={request().status === 'Signed'}><SignatureBlock request={request()} /></Show>

          <div class="mt-8">
            <Show when={request().status === 'Pending'}><SignForm request={request()} token={token()} onDone={setRequest} /></Show>
            <Show when={['Declined', 'Expired', 'Revoked'].includes(request().status)}>
              <p class="rounded-lg bg-muted p-4 text-sm">
                {request().status === 'Declined' ? 'You declined this document. ' : ''}
                {__("This document is no longer open with this link. Contact")} {request().company} {__("if you need a new one.")}
              </p>
            </Show>
          </div>

          <p class="mt-6 flex items-center gap-2 text-xs text-muted-foreground">
            <ShieldCheck class="size-4" /> {__("Sent to")} {request().signer_email}{__(". Integrity check:")} {request().intact ? 'the document is unchanged since it was sent.' : 'FAILED — contact the sender.'}
          </p>
        </div>
      </Show>
    </Show>
  );
}
