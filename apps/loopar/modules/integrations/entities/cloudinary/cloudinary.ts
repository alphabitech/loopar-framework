'use strict';

import { BaseStorage, CloudinaryDriver } from 'loopar';
import type definition from './cloudinary.def.ts';

export default interface Cloudinary extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], Cloudinary> {} }

export default class Cloudinary extends BaseStorage {
  constructor(props) {
    super(props);
  }

  async buildDriver() {
    return new CloudinaryDriver({
      provider_id: this.cloud_name,
      access_key: this.api_key,
      secret_key: this.api_secret,
      folder_root: this.folder_root || 'loopar',
    });
  }
}
