'use strict';

import { BaseDocument } from 'loopar';
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './oauth-settings.def.ts';

/**
 * OAuth Settings — one row per social provider (google, github, …).
 * Pure config holder; the OAuth dance lives in the Auth controller
 * (controllers/auth/oauth.ts + oauth-providers.ts). No outward coupling.
 */
/** The entity's fields, read by TypeScript from its definition (oauth-settings.def.ts). */
export default interface OauthSettings extends FieldsOf<typeof entityDefinition> {}

export default class OauthSettings extends BaseDocument {
  constructor(props) {
    super(props);
  }
}
