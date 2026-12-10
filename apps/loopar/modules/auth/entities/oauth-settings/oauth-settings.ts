'use strict';

import { BaseDocument } from 'loopar';
import type definition from './oauth-settings.def.ts';

/**
 * OAuth Settings — one row per social provider (google, github, …).
 * Pure config holder; the OAuth dance lives in the Auth controller
 * (controllers/auth/oauth.ts + oauth-providers.ts). No outward coupling.
 */
export default interface OauthSettings extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], OauthSettings> {} }

export default class OauthSettings extends BaseDocument {
  constructor(props) {
    super(props);
  }
}
