'use strict';

import { BaseStorage, S3Driver } from 'loopar';
import type definition from './s3-storage.def.ts';

export default interface S3Storage extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], S3Storage> {} }

export default class S3Storage extends BaseStorage {
  constructor(props) {
    super(props);
  }

  async buildDriver() {
    return new S3Driver({
      endpoint: this.endpoint,
      region: this.region,
      bucket: this.bucket,
      access_key: this.access_key,
      secret_key: this.secret_key,
      public_url: this.public_url,
      folder_root: this.folder_root || 'loopar',
    });
  }
}
