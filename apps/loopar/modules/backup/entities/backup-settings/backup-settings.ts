'use strict';

import { loopar, BaseDocument } from 'loopar';
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './backup-settings.def.ts';

/**
 * Backup Settings (single): schedule, retention, encryption and the remote
 * destination of this site's backups. Read by the backup engine
 * (core/backup) — in the core and, without the framework, by the CLI/TUI.
 */
/** The entity's fields, read by TypeScript from its definition (backup-settings.def.ts). */
export default interface BackupSettings extends FieldsOf<typeof entityDefinition> {}

export default class BackupSettings extends BaseDocument {
  constructor(props) {
    super(props);
  }

  async validate(opts) {
    if (this.at && !/^([01]?\d|2[0-3]):[0-5]\d$/.test(String(this.at).trim())) {
      loopar.throw('"At" must be a time like 02:30.');
    }
    const destination = String(this.destination || 'local');
    if (destination !== 'local' && Number(this.encrypt) && !this.passphrase) {
      loopar.throw('Set an encryption passphrase before sending backups to a remote destination (or turn encryption off).');
    }
    return await super.validate(opts);
  }
}
