
'use strict';

import {BaseDocument, loopar, tenant} from 'loopar';
import { bumpInheritedEmail } from 'loopar/core/email';
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './email-settings.def.ts';

/** The entity's fields, read by TypeScript from its definition (email-settings.def.ts). */
export default interface EmailSettings extends FieldsOf<typeof entityDefinition> {}

export default class EmailSettings extends BaseDocument {
    constructor(props){
        super(props);
    }

    /**
     * Own server or inherited mail: with an SMTP Host this workspace sends by
     * itself, so the server and sender are required. Without one it sends
     * through the control plane (Email Connect) and nothing here is needed.
     */
    async validate(options) {
      this.host = String(this.host || '').trim();
      if (this.host) {
        const missing = [['port', 'Port'], ['from_name', 'Sender Name'], ['from_email', 'Sender Email']]
          .filter(([f]) => !String(this[f] ?? '').trim()).map(([, label]) => label);
        if (missing.length) {
          loopar.throw({ code: 400, title: 'Email Settings', message: `With an SMTP Host set, ${missing.join(', ')} ${missing.length > 1 ? 'are' : 'is'} required. Leave the host empty to use the inherited mail.` });
        }
      }
      return await super.validate(options);
    }

    /**
     * Drops this workspace's own server, login and sender email: it then sends
     * with the mail inherited from the control plane. The sender name and the
     * notification email stay (the inherited mail uses them too).
     */
    async useInheritedMail() {
      Object.assign(this, {
        host: '', port: '', encryption: '', secure: 0,
        auth_enabled: 0, user: '', password: '',
        from_email: '',
      });
      await this.save();
    }

    async testConnection() {
      //const { emailService } = await import('loopar/core/email');
      loopar.mail.reset();
      return await loopar.mail.testConnection();
    }
  
    async afterSave() {
      loopar.mail.reset();
      // Workspaces under this control plane send through this server: they re-read it.
      if (tenant.isControlPlane(loopar.tenantId)) bumpInheritedEmail();
    }
}