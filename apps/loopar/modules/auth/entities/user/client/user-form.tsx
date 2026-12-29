'use strict';

import { useState } from 'react';
import { useDocument } from '@loopar/document';
import { FormLayout } from '@loopar/form';
import { loopar } from 'loopar';
import { Button } from '@cn/components/ui/button';
import { RolePermissionManager } from '../../../pages/role-permission-manager/client/src/role-permission-manager';
import { __ } from "loopar";

/** Admin escape hatch for a user who lost the phone and the recovery codes. */
function MfaNotice({ name, enabled }: Record<string, any>) {
  const [on, setOn] = useState(!!Number(enabled));
  if (!on) return null;

  const reset = () => loopar.confirm(
    `Turn off two-factor authentication for ${name}? They will sign in with the password only until they turn it on again.`,
    () => loopar
      .call('User', 'resetMfa', { query: { name }, followRedirect: false })
      .then(() => setOn(false))
      .catch(() => {}),
  );

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-4 py-3 m-4 text-sm">
      <span>{__("This user has two-factor authentication turned on.")}</span>
      <Button type="button" variant="outline" size="sm" onClick={reset}>{__("Reset 2FA")}</Button>
    </div>
  );
}

/** Who left, or lost a device: where they are signed in, and signing them out. */
function SessionsNotice({ name, status }: Record<string, any>) {
  const [list, setList] = useState<{ mine: boolean }[] | null>(null);
  if (!name || status === 'Invited') return null;
  const ask = (action: string) => { loopar.call('User', action, { query: { name }, followRedirect: false }).then((r) => setList(r.sessions)).catch(() => {}); };
  const count = list?.length ?? null;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-4 py-3 m-4 text-sm">
      <span>{count === null ? __("Where this user is signed in") : count === 0 ? __("Not signed in on any device.") : count === 1 ? __("Signed in on 1 device.") : __("Signed in on {0} devices.", [count])}</span>
      {count === null
        ? <Button type="button" variant="outline" size="sm" onClick={() => ask('sessions')}>{__("Look")}</Button>
        : list.some((s) => !s.mine) && <Button type="button" variant="outline" size="sm" onClick={() => ask('closeSessions')}>{__("Sign out everywhere")}</Button>}
    </div>
  );
}

/**
 * An account created without a password waits for its owner to choose one
 * (the emailed invitation). From here: email it again, or copy the link to
 * hand it over another way (e.g. no outgoing email configured yet). Either
 * makes the previous link stop working.
 */
function InvitationNotice({ name, email, status }: Record<string, any>) {
  const [busy, setBusy] = useState(false);
  if (status !== 'Invited') return null;

  const call = (action?) => loopar.call('User', action, { query: { name }, followRedirect: false });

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
    label: __('New user name for "{0}"', [name]),
    placeholder: name,
    validate: (value?) => {
      if (!value || !value.trim()) loopar.throw(__('The new user name is required'));
      return true;
    },
    ok: async (value?) => {
      const r = await loopar.call('User', 'changeName', {
        query: { name }, body: { new_name: value.trim() }, followRedirect: false,
      });
      const to = r?.renamed?.to;
      if (to) loopar.navigate(`/desk/User/update?name=${encodeURIComponent(to)}`);
    },
  });

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-500/40 bg-amber-500/5 px-4 py-3 m-4 text-sm">
      <span>
        {__('Invitation pending')}: {email
          ? <>{__('we emailed')} <strong>{email}</strong> {__('a link to choose a password. The account can\'t sign in until then.')}</>
          : __('the account has no password yet.')}
      </span>
      <div className="flex gap-2">
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={changeName}>{__('Change user name')}</Button>
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={copyLink}>{__('Copy link')}</Button>
        <Button type="button" size="sm" disabled={busy || !email} onClick={resend}>{__('Resend invitation')}</Button>
      </div>
    </div>
  );
}

export default function UserForm() {
  const { Document } = useDocument();

  return (
    <>
      <InvitationNotice name={Document.name} email={Document?.data?.email} status={Document?.data?.account_status} />
      <MfaNotice name={Document.name} enabled={Document?.data?.mfa_enabled} />
      <SessionsNotice name={Document?.data?.name && Document.name} status={Document?.data?.account_status} />
      <FormLayout
        slots={{
          user_roles: () => <RolePermissionManager manager="user" user={Document.name} />,
        }}
      />
    </>
  );
}
