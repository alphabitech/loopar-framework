
'use strict';

import {BaseDocument, loopar, tenant} from 'loopar';
import { bumpInheritedEmail } from 'loopar/core/email.js';

export default class EmailSettings extends BaseDocument {
    constructor(props){
        super(props);
    }

    async testConnection() {
      //const { emailService } = await import('loopar/core/email.js');
      loopar.mail.reset();
      return await loopar.mail.testConnection();
    }
  
    async afterSave() {
      loopar.mail.reset();
      // Workspaces under this control plane send through this server: they re-read it.
      if (tenant.isControlPlane(loopar.tenantId)) bumpInheritedEmail();
    }
}