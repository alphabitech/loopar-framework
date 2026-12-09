'use strict';

import {BaseController, loopar} from 'loopar';

/**
 * SMTP problems answer 422, not 502: behind Cloudflare a 502 from the origin
 * is replaced by Cloudflare's own page, and the reason never reaches the toast.
 */
const smtpError = (code, title, message) => loopar.throw({ status: 422, code, title, message });

export default class EmailSettingsController extends BaseController {
    constructor(props){
      super(props);
    }

    /**
     * What the test buttons check: the form's own server when it has an SMTP
     * Host, else the mail this workspace inherits from the control plane.
     */
    async #settingsToTest() {
      const data = { ...(this.query || {}) };
      if (String(data.host || '').trim()) {
        if (data.password == "********") {
          // Stored encrypted: read through the document so it gets decrypted.
          data.password = (await loopar.getDocument("Email Settings")).password;
        }
        return { settings: data, inherited: false };
      }

      const inherited = await loopar.mail.inheritedSettings(loopar.requestSite);
      if (!inherited) {
        smtpError('NO_MAIL_SERVER', 'No mail server',
          "There is no SMTP Host here and this workspace has no inherited sender yet: run Email Connect on this domain's Mail Domain (control plane), or set a server.");
      }
      // The form's sender name (maybe unsaved) is what the inherited mail shows.
      if (String(data.from_name || '').trim()) inherited.from_name = data.from_name.trim();
      return { settings: inherited, inherited: true };
    }

    async actionTestConnection(){
      const { settings, inherited } = await this.#settingsToTest();
      const test = await loopar.mail.testConnection(settings);
      if (!test.success) smtpError('SMTP_CONNECTION_FAILED', 'Connection failed', test.error);
      return await this.success(inherited
        ? `Connection successful (inherited: ${settings.user} through ${settings.host})`
        : 'Connection successful');
    }

    /** Sends a real message to the notification address. */
    async actionSendTestEmail(){
      const { settings, inherited } = await this.#settingsToTest();
      const to = String(this.query?.notification_email || '').trim() || await loopar.mail.notificationEmail();
      if (!settings.from_email) smtpError('SENDER_REQUIRED', 'Sender missing', 'Set the Sender Email first.');
      if (!to) smtpError('RECIPIENT_REQUIRED', 'Recipient missing', 'Set the Notification Email first: the test is sent there.');

      const test = await loopar.mail.sendTest(settings, to);
      if (!test.success) smtpError('SMTP_SEND_FAILED', 'Test email not sent', test.error);
      return await this.success(`Test email sent to ${to}${inherited ? ` from ${settings.from_email} (inherited)` : ''}`);
    }

    /** "Use inherited mail": clears the own server so the control plane's is used. */
    async actionUseInheritedMail(){
      const doc = await loopar.getDocument('Email Settings');
      await doc.useInheritedMail();
      const inherited = await loopar.mail.resolve();
      return await this.success(inherited?.inherited
        ? `This workspace now sends as ${inherited.from_email} through the control plane.`
        : "Own server removed. No inherited sender yet: run Email Connect on this domain's Mail Domain (control plane).",
        { refresh: 'soft' });
    }
}
