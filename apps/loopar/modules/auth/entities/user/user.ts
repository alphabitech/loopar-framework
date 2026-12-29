'use strict'

import { assertUserLimit } from 'loopar/core/auth/tenant-limits';
import { systemPolicy, passwordProblem } from 'loopar/core/global/system-policy';
import { BaseDocument, loopar, Op, setLanguageCookie, deleteRecords, renameRecord, PermissionManager, assertUserReach } from "loopar";
import { requestEmailChange, adminSetEmail } from "../../controllers/auth/email-change.ts";
import { generateInvitationToken, INVITATION_TTL_HOURS } from "../../controllers/auth/recovery.ts";
import { sendInvitationEmail, invitationUrl } from "../../controllers/auth/recovery-email.ts";
import type definition from './user.def.ts';

export const ACCOUNT_STATUS = Object.freeze({ ACTIVE: 'Active', INVITED: 'Invited' });

export default interface User extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], User> {} }

export default class User extends BaseDocument {
  constructor(props) {
    super(props);
  }

  /** System Settings → Security decides the length and complexity required. */
  async validatePasswordStrong(password) {
    const problem = passwordProblem(password, await systemPolicy());
    if (problem) loopar.throw(problem);
  }

  async validateUserName() {
    // `name` is the document ID: either an email (web signup) or a plain
    // username (e.g. "Administrator"). The person's name lives in first_name/last_name.
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const usernameRegex = /^[\p{L}\p{N}._-]{3,}$/u;
    const personNameRegex = /^[\p{L} '\-]+$/u;

    const excludeSelf = this.id ? { id: { [Op.ne]: this.id } } : {};

    const name = (this.name || '').trim();
    if (!emailRegex.test(name) && !usernameRegex.test(name)) {
      loopar.throw('User name must be a valid email or at least 3 characters (letters, numbers, ".", "_" or "-").');
    }

    for (const field of ['first_name', 'last_name']) {
      const value = (this[field] || '').trim();
      if (value && !personNameRegex.test(value)) {
        loopar.throw(`${field === 'first_name' ? 'First' : 'Last'} name may only contain letters, spaces, apostrophes and hyphens.`);
      }
    }

    if (!loopar.installing && this.__IS_NEW__ && this.name === 'Administrator') {
      loopar.throw('User name "Administrator" is not allowed');
    }

    if (await loopar.db.getValue('User', 'id', { name: this.name, ...excludeSelf })) {
      loopar.throw(`The name <strong>${this.name}</strong> is invalid`);
    }

    if (await loopar.db.getValue('User', 'id', { email: this.email, ...excludeSelf })) {
      loopar.throw(`The email <strong>${this.email}</strong> is invalid`);
    }
  }

  async validate() {
    if (this.disabled && this.name === 'Administrator') {
      loopar.throw('The "Administrator" user cannot be disabled.');
    }

    if (this.disabled && this.name == loopar.auth.authUser()?.name) {
      loopar.throw('You cannot disable your own account.');
    }

    // An account with permissions beyond the editor's is out of their reach
    // (auth/grant-guard.ts): they could take it over, or lock it out.
    if (!this.__IS_NEW__) await assertUserReach(this.name);

    await super.validate();
    await this.validateUserName();
    await assertUserLimit(this);
  }

  async save(options?) {
    const password = this.password;
    const confirmPassword = this.confirm_password;

    if (password !== confirmPassword) {
      loopar.throw('The password and confirmation password do not match.');
    }

    // Hashing is done by the core (password fields in `hash` mode). For an
    // existing user, an empty password means "unchanged", not "remove it".
    if (!this.__IS_NEW__ && !password) {
      this.password = this.protectedPassword;
      this.confirm_password = this.protectedPassword;
    }

    // A new account without a password is an invitation: the person chooses
    // it through an emailed link (nobody else ever knows it). Until then it
    // can't sign in. Accounts the installer or a migration creates are left
    // as they come.
    const invite = this.__IS_NEW__ && !password && !loopar.installing;
    // The form sends the masked placeholder back on every save: only a real
    // new password counts as "the account has one now".
    const newPassword = !!password && password !== this.protectedPassword;
    if (this.__IS_NEW__) this.account_status = invite ? ACCOUNT_STATUS.INVITED : ACCOUNT_STATUS.ACTIVE;
    else if (newPassword && this.account_status === ACCOUNT_STATUS.INVITED) {
      // Only this flow changes the status (write policy `system`).
      this.authorize('account_status');
      this.account_status = ACCOUNT_STATUS.ACTIVE;
    }

    const existed = !this.__IS_NEW__;
    await super.save(options);

    // With another password, or disabled, the account is out of everywhere but here.
    if (existed && (newPassword || this.disabled)) loopar.auth.closeSignedIn(this.name);

    if (invite) {
      // Best effort: the account exists either way; with no outgoing email
      // the admin copies the link from the user's form (invitationLink).
      await this.sendInvitation().catch((e) => {
        console.warn(`[user] invitation to ${this.email} not sent: ${e.message}`);
      });
    }

    // Saving your own language switches the desk to it on the next load.
    if (this.name === loopar.auth.authUser()?.name) setLanguageCookie(this.language);
  }

  /**
   * `protected` fields of a user (write_policy), reached through
   * <Entity>/changeProtected AFTER the actor re-authenticated:
   *  - email: on your own account → confirmation link to the new address
   *    (the change happens when it is opened); on someone else's (an admin
   *    with `update` on User) → direct change + notice to the old address.
   *  - password: new value + confirmation, strength rules apply.
   */
  async changeProtectedField(field, value, { confirm, actor }: Record<string, any> = {}) {
    if (field === 'email') {
      return actor === this.name
        ? await requestEmailChange(this.name, value)
        : await adminSetEmail(this.name, value);
    }

    if (field === 'password' || field === 'confirm_password') {
      const password = String(value ?? '');
      if (!password || password !== String(confirm ?? '')) {
        loopar.throw('The password and confirmation password do not match.');
      }
      await this.validatePasswordStrong(password);
      this.authorize('password', 'confirm_password');
      this.password = password;
      this.confirm_password = password;
      // An admin setting the password ends a pending invitation.
      if (this.account_status === ACCOUNT_STATUS.INVITED) {
        this.authorize('account_status');
        this.account_status = ACCOUNT_STATUS.ACTIVE;
        await loopar.db.updateRow('User', this.name, { reset_password_token: null });
      }
      await this.save();
      return { message: 'Password updated.' };
    }

    return null;
  }

  /** Is the account still waiting for its owner to choose a password? */
  get invited() {
    return this.account_status === ACCOUNT_STATUS.INVITED;
  }

  /** A fresh invitation link (the previous one stops working). */
  async invitationLink() {
    if (!this.invited) loopar.throw(`${this.name} already has a password: there is no invitation to send.`);
    return invitationUrl(await generateInvitationToken(this.name));
  }

  /** Email a fresh invitation to the account's address. */
  async sendInvitation() {
    if (!this.invited) loopar.throw(`${this.name} already has a password: there is no invitation to send.`);
    if (!this.email) loopar.throw(`${this.name} has no email address to invite.`);
    const rawToken = await generateInvitationToken(this.name);
    const inviter = loopar.auth.authUser?.();
    await sendInvitationEmail(
      { name: this.name, email: this.email, first_name: this.first_name },
      rawToken,
      { invitedBy: inviter?.first_name || inviter?.name || null, hours: INVITATION_TTL_HOURS },
    );
  }

  /**
   * Has the account done anything the audit trail points to? Its own
   * writes (Document History) and its comments carry its name: deleting or
   * renaming it would leave them pointing to nobody, or to someone else.
   */
  async hasActivity() {
    for (const table of ['Document History', 'Comment']) {
      if (!loopar.getRef(table)) continue;
      if (await loopar.db.qx()(table).where({ user: this.name }).first('id')) return true;
    }
    return false;
  }

  /**
   * Corrects a mistyped user name while the invitation is pending: nobody
   * has used the account yet, so nothing in the audit trail is in its
   * name. Roles, grants and every connection to the user follow it
   * (renameRecord), the old invitation link stops working and a new one is
   * emailed. Once the owner chose a password the name is permanent.
   */
  async rename(newName) {
    const from = this.name;
    const to = String(newName ?? '').trim();
    if (from === 'Administrator') loopar.throw('The "Administrator" user cannot be renamed.');
    if (!this.invited) loopar.throw(`${from} is already in use: its user name can't change. Disable it and create a new user instead.`);
    if (!to || to === from) loopar.throw('Enter a different user name.');
    if (await this.hasActivity()) loopar.throw(`${from} already has activity: its user name can't change.`);

    // Same rules as on creation, for the new name.
    this.name = to;
    try { await this.validateUserName(); } finally { this.name = from; }

    const report = await renameRecord('User', from, to, {
      // Direct grants name the user in a plain column, not a connection.
      extra: async ({ repoint, bump }) => {
        if (loopar.getRef('Permission')) {
          bump('Permission.relation_name', await repoint('Permission', 'relation_name', { relation: 'User' }));
        }
      },
    });
    // The invitation was issued for the old name: it can't be used anymore.
    await loopar.db.updateRow('User', to, { reset_password_token: null });

    PermissionManager.invalidate(from);
    await PermissionManager.reload(to);

    this.name = to;
    let invited = false;
    if (this.email) {
      try { await this.sendInvitation(); invited = true; }
      catch (e) { console.warn(`[user] invitation to ${this.email} not sent after rename: ${e.message}`); }
    }
    return { from, to, references: report.references, invited };
  }

  async delete(options: Record<string, any> = {}) {
    if (this.name === 'Administrator') {
      loopar.throw('The "Administrator" user cannot be deleted.');
      return;
    }

    await assertUserReach(this.name);

    // A pending invitation goes away freely. An account that was used is
    // part of the audit trail: it is disabled, not deleted.
    if (!this.invited && await this.hasActivity()) {
      loopar.throw(`${this.name} has activity in the system: disable the account instead of deleting it.`);
    }

    // What belongs to the user goes with it, each through its own model:
    // roles, grants and personal desk settings. Notifications it sent keep
    // existing for their recipients, without the sender.
    const same = { sofDelete: options.sofDelete };
    await loopar.db.withTransaction(async () => {
      await deleteRecords('User Role', { user: this.name }, same);
      await deleteRecords('Permission', { relation: 'User', relation_name: this.name }, same);
      for (const entity of ['Desk Pin', 'List View Setting', 'Saved View']) {
        await deleteRecords(entity, { owner_user: this.name }, same);
      }
      await deleteRecords('Notification', { user: this.name }, same);
      if (loopar.getRef('Notification')) {
        for (const row of await loopar.db.getAll('Notification', ['name'], { from_user: this.name })) {
          await loopar.db.updateRow('Notification', row.name, { from_user: null });
        }
      }
      await super.delete(options);
    });
    loopar.auth.closeSignedIn(this.name);
  }
}