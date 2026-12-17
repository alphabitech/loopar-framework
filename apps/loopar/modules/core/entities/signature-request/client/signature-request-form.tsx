import { Show } from 'solid-js';
import { useForm, FormLayout } from '@loopar/form';
import { useDocument } from '@loopar/document';
import { loopar } from 'loopar';
import { Button } from '@cn/components/ui/button';
import { Ban, Copy, ExternalLink, Send } from '@@tools/icons';
import { __ } from "loopar";
import type definition from '../signature-request.def.ts';

/** The exact document sent to the signer, as stored (sandboxed: no scripts, no navigation). */
function Preview() {
  const { getValue } = useForm<typeof definition>();
  const document = useDocument();
  // Hidden field: not always registered in the form, the record data has it.
  const html = () => getValue('content_html') || document.Document?.data?.content_html;
  return (
    <Show when={html()} fallback={<p class="text-sm text-muted-foreground">{__("No document.")}</p>}>
      <iframe
        title={__("Document")}
        sandbox=""
        srcdoc={`<!doctype html><meta charset="utf-8"><style>body{font:14px/1.6 system-ui,sans-serif;max-width:820px;margin:24px auto;padding:0 16px;color:#111}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:4px 8px;text-align:left}</style>${html()}`}
        class="h-[70vh] w-full rounded-md border bg-white"
      />
    </Show>
  );
}

const SLOTS = { preview: Preview };

function LinkDialog(props: { url: string; emailed: boolean }) {
  const copy = () => navigator.clipboard?.writeText(props.url).then(() => loopar.notify('Link copied.'));
  return (
    <div class="space-y-3 text-left">
      <p class="text-sm">
        {props.emailed ? 'A new link was emailed to the signer.' : 'The email could not be sent; share this link with the signer.'}
        {' '}{__("The previous link no longer works.")}
      </p>
      <div class="flex gap-2">
        <input readonly value={props.url} class="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-xs" onFocus={(e) => e.currentTarget.select()} />
        <Button type="button" variant="secondary" size="sm" onClick={copy}><Copy class="size-4" /></Button>
      </div>
    </div>
  );
}

export default function SignatureRequestForm() {
  const { getValue } = useForm<typeof definition>();
  const name = () => getValue('name');
  const status = () => getValue('status');
  const source = () => getValue('document') && getValue('document_name');

  const resend = (e?) => {
    e.preventDefault();
    loopar.confirm('Send a new signing link? The current link will stop working.', () =>
      loopar.call('Signature Request', 'resend', {
        query: { name: name() },
        success: (r?) => {
          loopar.dialog({ type: 'alert', title: 'New signing link', content: () => <LinkDialog url={r.url} emailed={r.emailed} /> });
          loopar.refresh();
        },
      }));
  };

  const revoke = (e?) => {
    e.preventDefault();
    loopar.confirm('Revoke this request? The signer will no longer be able to sign it.', () =>
      loopar.call('Signature Request', 'revoke', { query: { name: name() }, success: () => loopar.refresh() }));
  };

  const open = (e?) => {
    e.preventDefault();
    loopar.navigate(`/desk/${getValue('document')}/update?name=${encodeURIComponent(getValue('document_name'))}`);
  };

  const actions = () => {
    if (!name()) return {};
    const list: Record<string, any> = {};
    if (source()) list.source = { label: `${__("Open")} ${getValue('document')}`, icon: ExternalLink, onClick: open };
    if (status() === 'Pending' || status() === 'Expired') list.resend = { label: __("Send new link"), icon: Send, onClick: resend };
    if (status() === 'Pending') list.revoke = { label: __("Revoke"), icon: Ban, onClick: revoke, danger: true };
    return list;
  };

  return <FormLayout slots={SLOTS} actions={actions()} />;
}
