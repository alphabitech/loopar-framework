'use strict';

import { SingleController, loopar } from 'loopar';

export default class CloudinaryController extends SingleController {
  constructor(props) {
    super(props);
  }

  /** "Test connection" button: checks the saved settings reach the storage and can write there. */
  async actionTestConnection() {
    const doc = await loopar.getDocument('Cloudinary');
    try {
      await doc.testConnection();
    } catch (err) {
      if (err?.status) throw err;
      loopar.throw({ status: 422, code: 'STORAGE_TEST_FAILED', title: 'Connection failed', message: err?.message || String(err) });
    }
    return await this.success('Connection successful: the storage answers and accepts writes.');
  }
}
