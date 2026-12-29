'use strict'

import { BaseController, loopar, Op, PermissionManager, grantActor, userWithinReach, assertUserReach } from "loopar";
import { resetMfa } from "../../controllers/auth/mfa.ts";
import { devices } from "../../controllers/auth/devices.ts";

const ADMIN = 'Administrator';
const ADMIN_READ_ACTIONS = new Set(['view', 'list', 'search', 'print', 'history', 'export']);

export default class UserController extends BaseController {
  static freeActions=["profile"]
  static postOnlyActions = ["resetMfa", "closeSessions", "resendInvitation", "invitationLink", "changeName"]
  constructor(props) {
    super(props);
  }

  /**
   * Only the Administrator changes the Administrator account: password, email,
   * 2FA, any field. A System Manager may see it but not take it over (and lock
   * the server owner out of the tenant). Opening its form shows it read-only.
   */
  async isAuthorized(user) {
    const authorized = await super.isAuthorized(user);
    if (authorized && user?.name !== ADMIN) await this.#assertReach();
    if (user?.name === ADMIN || !this.#targetsAdministrator()) return authorized;

    const action = String(this.action).toLowerCase();
    if (ADMIN_READ_ACTIONS.has(action)) return authorized;
    if (action === 'update' && !this.hasData() && typeof this.actionView === 'function') {
      this.action = 'view';
      return authorized;
    }
    loopar.throw({ code: 403, message: 'Only the Administrator can change the Administrator account.' });
  }

  /**
   * Changing an account (save, delete, email, 2FA, invitation, name) needs it
   * within the actor's reach: no permission the actor lacks (grant-guard.js).
   * Reading it doesn't.
   */
  async #assertReach() {
    const action = String(this.action).toLowerCase();
    if (['create', 'list', 'search', 'profile', 'logout', 'getroles', 'getuserroles'].includes(action)) return;
    const names = this.#targetNames();
    // Reading one: an account above the actor isn't shown at all.
    if (ADMIN_READ_ACTIONS.has(action) || (action === 'update' && !this.hasData())) {
      const actor = grantActor();
      for (const name of names) {
        if (actor && name !== actor && !(await userWithinReach(actor, name))) {
          loopar.throw({ code: 404, message: `User ${name}: not found` });
        }
      }
      return;
    }
    for (const name of names) await assertUserReach(name);
  }

  /**
   * The user list hides accounts above the actor (any permission they lack,
   * auth/grant-guard.ts); a grant with scope 'own' narrows it further to the
   * accounts they created. Who holds *:* sees everyone. Not for `search`:
   * picking a user in a connection field (an assignee, an owner) needs them.
   */
  async ownerFilters(user = loopar.auth.user()) {
    const base = await super.ownerFilters(user);
    if (String(this.action).toLowerCase() === 'search') return base;
    const actor = grantActor();
    if (!actor || PermissionManager.covers(actor, '*', '*')) return base;
    const users = await loopar.db.getAll('User', ['name']);
    const ok = await Promise.all(users.map(u => u.name === actor || userWithinReach(actor, u.name)));
    const hidden = users.filter((_, i) => !ok[i]).map(u => u.name);
    if (!hidden.length) return base;
    return { ...(base || {}), name: { [Op.notIn]: hidden } };
  }

  #targetNames() {
    const raw = this.body?.names;
    const names = Array.isArray(raw) ? raw : (loopar.utils.isJSON(raw) ? JSON.parse(raw) : []);
    const one = this.query?.name ?? this.name;
    return [...new Set([...(one ? [one] : []), ...names])].filter(Boolean);
  }

  #targetsAdministrator() {
    if ((this.query?.name ?? this.name) === ADMIN) return true;
    const raw = this.body?.names;
    const names = Array.isArray(raw) ? raw : (loopar.utils.isJSON(raw) ? JSON.parse(raw) : []);
    return names.includes(ADMIN);
  }

  async actionUpdate() {
    this.entry ??= 'form';
    // Field write policy (layer A, applied by getDocument): email/password are
    // `protected` and the mfa_* / oauth_* / reset fields `system` — never
    // taken from the form.
    const document = await loopar.getDocument("User", this.name, this.hasData() ? this.data : null);

    if (!this.hasData()) {
      document.password = document.protectedPassword;
      document.confirm_password = document.protectedPassword;
    }
    return await super.actionUpdate(document);
  }

  actionLogout() {
    loopar.session.destroy();
    this.redirect('/login/login');
  }

  /**
   * POST User/resetMfa?name=<user> — turns 2FA off for a user who lost the
   * phone and the recovery codes. Needs the `resetMfa` grant on User
   * (Administrator always has it).
   */
  async actionResetMfa() {
    if (!this.name) loopar.throw('User is required.');
    await resetMfa(this.name);
    return this.success(`Two-factor authentication was reset for ${this.name}`);
  }

  /** User/sessions?name=<user> — where that user is signed in. Granted with `update` on User. */
  async actionSessions() {
    if (!this.name) loopar.throw('User is required.');
    return this.success('ok', { sessions: devices(this.name), notify: false });
  }

  /** POST User/closeSessions?name=<user> — signs that user out of everywhere but here. Granted with `update` on User. */
  async actionCloseSessions() {
    if (!this.name) loopar.throw('User is required.');
    loopar.auth.closeSignedIn(this.name);
    return this.success(`${this.name} was signed out`, { sessions: devices(this.name) });
  }

  /**
   * POST User/resendInvitation?name=<user> — emails a fresh invitation to an
   * account that hasn't chosen its password yet (the previous link stops
   * working). Granted with `update` on User (auth/permission-aliases.ts).
   */
  async actionResendInvitation() {
    if (!this.name) loopar.throw('User is required.');
    const user = await loopar.getDocument("User", this.name);
    try {
      await user.sendInvitation();
    } catch (e) {
      loopar.throw({ code: 422, message: `The invitation could not be emailed (${e.message}). Copy the invitation link and send it yourself.` });
    }
    return this.success(`Invitation sent to ${user.email}`);
  }

  /**
   * POST User/invitationLink?name=<user> — a fresh invitation link for the
   * admin to hand over by other means (no outgoing email yet). The previous
   * link stops working. The answer carries no `message` (http.jsx would
   * keep only that).
   */
  async actionInvitationLink() {
    if (!this.name) loopar.throw('User is required.');
    const user = await loopar.getDocument("User", this.name);
    return { invitation_url: await user.invitationLink(), notify: false };
  }

  /**
   * POST User/changeName?name=<user> body { new_name } — corrects the user
   * name of an account whose invitation is still pending (User.rename).
   * Granted with `update` on User (auth/permission-aliases.ts). The answer
   * carries no `message` (http.jsx would keep only that).
   */
  async actionChangeName() {
    if (!this.name) loopar.throw('User is required.');
    const newName = this.body?.new_name ?? this.data?.new_name;
    const user = await loopar.getDocument("User", this.name);
    const renamed = await user.rename(newName);
    return {
      renamed,
      notify: renamed.invited
        ? `User renamed to ${renamed.to}. A new invitation was emailed to ${user.email}.`
        : `User renamed to ${renamed.to}. Copy the new invitation link to send it.`,
    };
  }

  async actionGetRoles(){
    return await loopar.db.getAll("Role", ["name"])
  }

  async actionGetUserRoles(){
    return await loopar.db.getAll("User Role", ["role"], {user: this.query.userId})
  }

  async publicActionProfile(){
    this.client = "form"
    const user = await loopar.newDocument("Profile")

    return await super.render(user)
  }
}