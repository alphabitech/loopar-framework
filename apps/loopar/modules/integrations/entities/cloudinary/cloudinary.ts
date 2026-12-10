'use strict';

import { BaseStorage, CloudinaryDriver } from 'loopar';
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './cloudinary.def.ts';

/** The entity's fields, read by TypeScript from its definition (cloudinary.def.ts). */
export default interface Cloudinary extends FieldsOf<typeof entityDefinition> {}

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
