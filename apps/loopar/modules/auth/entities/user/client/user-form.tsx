'use strict';

import { createEffect, createSignal, Show, untrack } from 'solid-js';
import { useDocument } from '@loopar/document';
import { FormLayout } from '@loopar/form';
import { loopar } from 'loopar';
import { Button } from '@cn/components/ui/button';
import { RolePermissionManager } from '../../../pages/role-permission-manager/client/src/role-permission-manager';
import { __ } from "loopar";

/** Admin escape hatch for a user who lost the phone and the recovery codes. */
function MfaNotice(props: { name: string; enabled: any }) {
  const [on, setOn] = createSignal(untrack(() => !!Number(props.enabled)), { ownedWrite: true });
  // A refreshed record brings the server's state.
  createEffect(() => !!Number(props.enabled), (enabled) => { setOn(enabled); });

  const reset = () => loopar.confirm(
    `Turn off two-factor authentication for ${props.name}? They will sign in with the password only until they turn it on again.`,
    () => loopar
      .call('User', 'resetMfa', { query: { name: props.name }, followRedirect: false })
      .then(() => setOn(false))
      .catch(() => {}),
  );

  return (
    <Show when={on()}>
      <div class="m-4 flex flex-wrap items-center justify-between gap-2 rounded-md border px-4 py-3 text-sm">
        <span>{__("This user has two-factor authentication turned on.")}</span>
        <Button type="button" variant="outline" size="sm" onClick={reset}>{__("Reset 2FA")}</Button>
      </div>
    </Show>
  );
}

/**
 * An account created without a password waits for its owner to choose one
 * (the emailed invitation). From here: email it again, or copy the link to
 * hand it over another way (e.g. no outgoing email configured yet). Either
 * makes the previous link stop working.
 */
function InvitationNotice(props: { name: string; email?: string; status?: string }) {
  const [busy, setBusy] = createSignal(false, { ownedWrite: true });
  const call = (action: string) => loopar.call('User', action, { query: { name: props.name }, followRedirect: false });

  const resend = () => {
    setBusy(true);
    call('resendInvitation').catch(() => {}).finally(() => setBusy(false));
  };

  const copyLink = () => {
    setBusy(true);
    call('invitationLink')
      .then((r) => {
        const url = r?.invitation_url;
        if (!url) return;
        navigator.clipboard?.writeText(url)
          .then(() => loopar.notify({ type: 'success', message: __('Invitation link copied. It works once and expires in 72 hours.') }))
          .catch(() => loopar.dialog?.({ title: __('Invitation link'), message: url }));
      })
      .catch(() => {})
      .finally(() => setBusy(false));
  };

  // While nobody has used the account, a mistyped user name can still be
  // corrected (User.rename): roles and grants follow it, and a new
  // invitation replaces the old one.
  const changeName = () => loopar.prompt({
    title: __('Change user name'),
    label: __('New user name for "{0}"', [props.name]),
    placeholder: props.name,
    validate: (value?) => {
      if (!value || !value.trim()) loopar.throw(__('The new user name is required'));
      return true;
    },
    ok: async (value?) => {
      const r = await loopar.call('User', 'changeName', {
        query: { name: props.name }, body: { new_name: value.trim() }, followRedirect: false,
      });
      const to = r?.renamed?.to;
      if (to) loopar.navigate(`/desk/User/update?name=${encodeURIComponent(to)}`);
    },
  });

  return (
    <Show when={props.status === 'Invited'}>
      <div class="m-4 flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-500/40 bg-amber-500/5 px-4 py-3 text-sm">
        <span>
          {__('Invitation pending')}: <Show when={props.email} fallback={__('the account has no password yet.')}>
            {__('we emailed')} <strong>{props.email}</strong> {__('a link to choose a password. The account can\'t sign in until then.')}
          </Show>
        </span>
        <div class="flex gap-2">
          <Button type="button" variant="outline" size="sm" disabled={busy()} onClick={changeName}>{__('Change user name')}</Button>
          <Button type="button" variant="outline" size="sm" disabled={busy()} onClick={copyLink}>{__('Copy link')}</Button>
          <Button type="button" size="sm" disabled={busy() || !props.email} onClick={resend}>{__('Resend invitation')}</Button>
        </div>
      </div>
    </Show>
  );
}

export default function UserForm() {
  const document = useDocument();
  const Document = () => document.Document;

  return (
    <>
      <InvitationNotice name={Document().name} email={Document()?.data?.email} status={Document()?.data?.account_status} />
      <MfaNotice name={Document().name} enabled={Document()?.data?.mfa_enabled} />
      <FormLayout
        slots={{
          user_roles: () => <RolePermissionManager manager="user" user={Document().name} />,
        }}
      />
    </>
  );
}
