'use strict'

import { BaseDocument, loopar } from "loopar";
import type definition from './login.def.ts';

export default interface Login extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], Login> {} }

export default class Login extends BaseDocument {
  constructor(props) {
    super(props);
  }

  /**
   * First factor only: returns the User row when the credentials are valid.
   * The session is opened by the controller (auth/mfa.ts completeLogin),
   * which may still ask for a second factor.
   */
  async verifyCredentials() {
    const user = await loopar.auth.getUser(this.user_name);
  
    // An account without a password (an invitation not accepted yet) never
    // signs in with one; the dummy hash keeps the timing the same.
    const hasPassword = !!user?.password;
    const storedHash = hasPassword ? user.password : await loopar.hash('dummy');
    const isValidPassword = await loopar.verifyHash(this.password, storedHash);
  
    if (user && hasPassword && isValidPassword && !(user.disabled && user.name !== 'Administrator') &&
      (this.user_name === user.name || this.user_name === user.email)
    ) {
      return user;
    } else {
      loopar.auth.killSession();
      loopar.throw({ code: 401, title: 'Login Error', message: 'Invalid user or password' });
    }
  }

  async logout() {
    loopar.auth.killSession();
  }
}