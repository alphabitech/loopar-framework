import nodemailer from 'nodemailer';
import { loopar, getOrCreateTenantInstance } from './loopar.ts';
import { shouldRunJobs } from './config/core-config.ts';
import { tenant } from '../bin/tenant/tenant-builder.ts';
import { requestContext } from './server/router/request-context.ts';
import { getCompany } from './global/company.ts';
import { Op } from 'db-env';

const isOn = (v) => [1, '1', true, 'true'].includes(v);
const hasHost = (s) => !!String(s?.host || '').trim();

/** Server fields a workspace takes from the control plane's Email Settings (never its login). */
const TRANSPORT_FIELDS = ['host', 'port', 'encryption', 'secure', 'timeout', 'max_connections', 'rate_limit', 'debug'];

/**
 * Version of the control plane's Email Settings. Its save bumps it, so every
 * workspace drops the copy it inherited (the core runs one process).
 */
let inheritedVersion = 0;
export const bumpInheritedEmail = () => { inheritedVersion++; };

/**
 * Who sends, in this order:
 *   1. The enabled Email Account of the request's web app (multi-site: each
 *      site mails as itself). Without its own host it borrows the server of
 *      Email Settings — or the control plane's, when Email Settings has none.
 *   2. The workspace's own Email Settings, when it has a server.
 *   3. Inherited: the control plane's server (its Email Settings) with the
 *      domain's sender from Email Connect (sites/<tenant>/config.json →
 *      mail.senders[<domain>], encrypted with this workspace's key).
 * The notification address of the workspace's record (Tenant Manager) wins
 * over every other one; inherited mail falls back to the domain's mailbox.
 */
/** One email: send() delivers it now, the queue later. */
export interface MailMessage {
  to: string | string[];
  subject: string;
  html?: string;
  text?: string;
  attachments?: { filename?: string; content?: unknown; path?: string; [key: string]: unknown }[];
  cc?: string | string[];
  bcc?: string | string[];
  replyTo?: string;
  /** The web app the email speaks for (its sender, its branding). */
  app?: string;
  /** Keep it in the outgoing log (default true). */
  record?: boolean;
}

/** An email for the queue (EmailService.queue): text or a template with its variables. */
export interface QueuedMail {
  to: string | string[];
  subject?: string;
  html?: string;
  template?: string;
  variables?: Record<string, unknown>;
  attachments?: MailMessage['attachments'];
  cc?: string | string[];
  bcc?: string | string[];
  priority?: "Low" | "Normal" | "High" | "Urgent";
  scheduledAt?: string | Date | null;
  maxAttempts?: number;
  app?: string;
}

export class EmailService {
  transporter = null;
  settings = null;
  /** web app → enabled Email Account name (null = not loaded yet). */
  accounts = null;
  accountDocs = new Map();
  /** Pooled transporter per sender account (the default one is `transporter`). */
  transporters = new Map();
  templateCache = new Map();
  /** control plane → { version, base }: its server, as last read. */
  inherited = new Map();
  /** domain → pool key of its inherited transporter (closed when the sender rotates). */
  inheritedKeys = new Map();
  isProcessing = false;
  processorInterval = null;

  priorityWeight = {
    'Urgent': 0,
    'High': 1,
    'Normal': 2,
    'Low': 3
  };

  retryDelays = [1, 5, 15, 30, 60];

  async getSettings() {
    if (!this.settings) {
      this.settings = await loopar.getDocument('Email Settings');
    }
    return this.settings;
  }

  /** The enabled Email Account of a web app, or null. */
  async accountFor(app) {
    if (!app) return null;
    if (!this.accounts) {
      const accounts = new Map();
      try {
        const rows = await loopar.db.getAll('Email Account', ['name', 'web_app', 'enabled']);
        for (const r of rows) if (r.web_app && isOn(r.enabled)) accounts.set(r.web_app, r.name);
      } catch (_) { /* entity not installed yet: everything uses Email Settings */ }
      this.accounts = accounts;
    }
    const name = this.accounts.get(app);
    if (!name) return null;
    if (!this.accountDocs.has(name)) this.accountDocs.set(name, await loopar.getDocument('Email Account', name));
    return this.accountDocs.get(name);
  }

  /** A new Email Queue record (history and queued mail). */
  newQueueEntry() {
    return loopar.newDocument('Email Queue');
  }

  /** Reads a credential encrypted with this workspace's key. */
  decrypt(value) {
    return loopar.decryptSecret(value);
  }

  /** This workspace's record (sites/<tenant>/config.json), or null. */
  tenantRecord() {
    return tenant.readTenant(loopar.tenantId);
  }

  /** The domain a web app is served on: its website entry, else the workspace's main domain. */
  domainFor(app, record = this.tenantRecord()) {
    if (!record) return null;
    const site = app && Object.entries(record.sites || {}).find(([, a]) => a === app)?.[0];
    return site || record.domain || null;
  }

  /**
   * Server settings (no login) of a control plane: `source` (the one that ran
   * Email Connect for the domain) when given and still a control plane, else
   * the first one. Null when this workspace is a control plane itself, there
   * is none, or it has no server configured.
   */
  async controlPlaneTransport(source = null) {
    const self = loopar.tenantId;
    if (tenant.isControlPlane(self)) return null;
    const planes = tenant.controlPlaneTenants().filter((n) => n !== self);
    const cp = source && planes.includes(source) ? source : planes[0];
    if (!cp) return null;

    const known = this.inherited.get(cp);
    if (known?.version === inheritedVersion) return known.base;
    const version = inheritedVersion;
    let base = null;
    try {
      await getOrCreateTenantInstance(cp);
      // Read inside the control plane's context, and copy only plain values.
      base = await requestContext.run({ tenant: { name: cp } }, async () => {
        const s = await loopar.getDocument('Email Settings');
        return Object.fromEntries(TRANSPORT_FIELDS.map((f) => [f, s[f]]));
      });
    } catch (e) {
      console.warn(`[Email] could not read the control plane's Email Settings (${cp}):`, e?.message || e);
    }
    this.inherited.set(cp, { version, base: hasHost(base) ? base : null });
    return this.inherited.get(cp).base;
  }

  /** Settings inherited from the control plane for the domain of `app`, or null. */
  async inheritedSettings(app) {
    const record = this.tenantRecord();
    const domain = this.domainFor(app, record);
    const sender = domain && record?.mail?.senders?.[domain];
    if (!sender) return null;
    const base = await this.controlPlaneTransport(sender.source);
    if (!base) return null;

    let password;
    try {
      password = this.decrypt(sender.password);
    } catch (e) {
      console.warn(`[Email] the sender of ${domain} can't be read (run Email Connect again):`, e?.message || e);
      return null;
    }

    const own = await this.getSettings();
    const company = String(own?.from_name || '').trim() ? null : await getCompany().catch(() => null);
    const key = `inherited:${domain}:${sender.user}:${sender.connectedAt || ''}`;
    const previous = this.inheritedKeys.get(domain);
    if (previous && previous !== key) {
      this.transporters.get(previous)?.close?.();
      this.transporters.delete(previous);
    }
    this.inheritedKeys.set(domain, key);

    return {
      ...base,
      auth_enabled: 1,
      user: sender.user,
      password,
      from_name: String(own?.from_name || '').trim() || String(company?.company_name || '').trim() || domain,
      from_email: sender.user,
      reply_to: sender.replyTo || '',
      // Workspace record (operator) → this workspace's Email Settings → the domain's mailbox.
      notification_email: record.mail?.notifyTo || String(own?.notification_email || '').trim() || sender.replyTo || `info@${domain}`,
      account: key,
      inherited: true,
    };
  }

  /** Plain settings for an account: its sender and login over Email Settings' server and limits. */
  async mergeAccount(account) {
    const own = await this.getSettings();
    // No server of its own: the account logs in to the control plane's.
    const cp = hasHost(own) ? null : await this.controlPlaneTransport();
    const base = cp
      ? { ...cp, from_name: own?.from_name, from_email: own?.from_email, notification_email: own?.notification_email }
      : own;
    const ownHost = String(account.host || '').trim();
    const secure = ownHost ? (isOn(account.secure) ? 1 : 0) : base.secure;
    return {
      host: ownHost || base.host,
      port: ownHost ? (parseInt(account.port) || (secure ? 465 : 587)) : base.port,
      secure,
      auth_enabled: 1,
      user: String(account.user || '').trim() || account.name,
      password: account.password,
      timeout: base.timeout,
      max_connections: base.max_connections,
      rate_limit: base.rate_limit,
      debug: base.debug,
      from_name: account.from_name || base.from_name,
      from_email: account.name,
      reply_to: account.reply_to || '',
      notification_email: account.notification_email || base.notification_email || base.from_email || '',
      account: account.name,
    };
  }

  /**
   * Settings to send with: the account of `app` (default: the website domain
   * serving this request) when there is one, else Email Settings.
   */
  async resolve(app: string | null | undefined = loopar.requestSite) {
    const account = await this.accountFor(app);
    if (account) return this.mergeAccount(account);
    const own = await this.getSettings();
    if (hasHost(own)) return own;
    return (await this.inheritedSettings(app)) || own;
  }

  /** Where contact forms of `app` (default: this request's site) are delivered. */
  async notificationEmail(app = loopar.requestSite) {
    const override = this.tenantRecord()?.mail?.notifyTo;
    if (override) return override;
    const s = await this.resolve(app);
    return s.notification_email || s.from_email || '';
  }

  /** True when there is an SMTP server to send through for `app`. */
  async hasTransport(app = loopar.requestSite) {
    return !!(await this.resolve(app))?.host;
  }

  buildTransportOptions(settings) {
    return {
      host: settings.host,
      port: parseInt(settings.port),
      secure: settings.secure == 1,
      auth: settings.auth_enabled == 1 ? {
        user: settings.user,
        pass: settings.password
      } : undefined,
      connectionTimeout: parseInt(settings.timeout) || 5000,
      pool: true,
      maxConnections: parseInt(settings.max_connections) || 5,
      rateDelta: 1000,
      rateLimit: parseInt(settings.rate_limit) || 10,
      debug: settings.debug == 1,
      logger: settings.debug == 1
    };
  }

  async getTransporter(settings, force = false) {
    if (settings?.account) {
      if (!this.transporters.has(settings.account) || force) {
        this.transporters.set(settings.account, nodemailer.createTransport(this.buildTransportOptions(settings)));
      }
      return this.transporters.get(settings.account);
    }

    settings ??= await this.getSettings();

    if (!this.transporter || force) {
      this.transporter = nodemailer.createTransport(this.buildTransportOptions(settings));
    }

    return this.transporter;
  }

  parseTemplate(text, variables = {}) {
    if (!text) return '';
    
    return text.replace(/\{\{(\w+(?:\.\w+)*)\}\}/g, (match, key) => {
      const value = key.split('.').reduce((obj, k) => obj?.[k], variables);
      return value !== undefined ? value : match;
    });
  }

  async getTemplate(templateName) {
    if (this.templateCache.has(templateName)) {
      return this.templateCache.get(templateName);
    }

    try {
      const template = await loopar.getDocument('Email Template', templateName);
      
      if (!template.enabled) {
        throw new Error(`Template "${templateName}" is disabled`);
      }
      
      this.templateCache.set(templateName, template);
      return template;
    } catch (error) {
      throw new Error(`Template "${templateName}" not found`);
    }
  }

  /**
   * Sends one email immediately (no queue).
   */
  async send({ to, subject, html, text, attachments = [], cc, bcc, replyTo, app = loopar.requestSite, record = true }: MailMessage) {
    if (!record) return await this.deliver({ to, subject, html, text, attachments, cc, bcc, replyTo, app });

    try {
      const result = await this.deliver({ to, subject, html, text, attachments, cc, bcc, replyTo, app });
      await this.recordDirect({ to, subject, cc, bcc, app, messageId: result.messageId });
      return result;
    } catch (error) {
      await this.recordDirect({ to, subject, cc, bcc, app, error: error.message });
      throw error;
    }
  }

  /**
   * History of a direct send in Email Queue: who, what subject, and whether
   * the server took it. The body is NOT kept — direct mail carries one-use
   * sign-in and recovery links. Never fails the send it describes.
   */
  async recordDirect({ to, subject, cc, bcc, app = null, messageId = '', error = null }) {
    try {
      const entry = await this.newQueueEntry();
      const now = new Date().toISOString();
      entry.name = this.generateQueueId();
      entry.to = Array.isArray(to) ? to.join(', ') : to;
      entry.subject = subject || '';
      entry.cc = cc || '';
      entry.bcc = bcc || '';
      entry.web_app = app || '';
      entry.priority = 'Normal';
      entry.status = error ? 'Failed' : 'Sent';
      entry.attempts = 1;
      entry.max_attempts = 1;
      entry.scheduled_at = null;
      entry.next_retry_at = null;
      entry.sent_at = error ? null : now;
      entry.message_id = messageId;
      entry.error_log = error ? `[${now}] Direct send: ${error}\n` : '';
      await entry.save();
    } catch (e) {
      console.warn('[Email] could not record a direct send:', e?.message || e);
    }
  }

  async deliver({ to, subject, html, text, attachments = [], cc, bcc, replyTo, app }: MailMessage): Promise<{ success: boolean; messageId?: string; error?: string }> {
    const settings = await this.resolve(app);
    const transporter = await this.getTransporter(settings);

    const mailOptions = {
      from: `"${settings.from_name}" <${settings.from_email}>`,
      to: Array.isArray(to) ? to.join(', ') : to,
      subject,
      html,
      text: text || html?.replace(/<[^>]*>/g, ''),
      replyTo: replyTo || settings.reply_to || undefined,
      cc,
      bcc,
      attachments
    };

    const result = await transporter.sendMail(mailOptions);
    return { success: true, messageId: result.messageId };
  }

  async sendTemplate({ template, to, variables = {}, attachments = [], cc, bcc, replyTo, app }) {
    try {
      const tpl = await this.getTemplate(template);
      
      const subject = this.parseTemplate(tpl.subject, variables);
      const html = this.parseTemplate(tpl.body, variables);

      return await this.send({
        to,
        subject,
        html,
        attachments,
        cc,
        bcc,
        replyTo,
        app
      });
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  generateQueueId() {
    const timestamp = Date.now().toString(36);
    const random = Math.random().toString(36).substring(2, 8);
    return `EQ-${timestamp}-${random}`.toUpperCase();
  }

  async queue({
    to,
    subject,
    html,
    template,
    variables = {},
    attachments = [],
    cc,
    bcc,
    priority = 'Normal',
    scheduledAt = null,
    maxAttempts = 3,
    // The site whose domain sends it: captured now, because the queue is
    // processed later, outside the request that knew which site it was.
    app = loopar.requestSite,
  }: QueuedMail) {
    try {
      let finalSubject = subject;
      let finalHtml = html;

      if (template) {
        const tpl = await this.getTemplate(template);
        finalSubject = this.parseTemplate(tpl.subject, variables);
        finalHtml = this.parseTemplate(tpl.body, variables);
      }

      const queueEntry = await this.newQueueEntry();
      
      queueEntry.name = this.generateQueueId();
      queueEntry.to = Array.isArray(to) ? to.join(', ') : to;
      queueEntry.subject = finalSubject;
      queueEntry.html = finalHtml;
      queueEntry.template = template || '';
      queueEntry.variables = Object.keys(variables).length ? JSON.stringify(variables) : '';
      queueEntry.attachments = attachments.length ? JSON.stringify(attachments) : '';
      queueEntry.cc = Array.isArray(cc) ? cc.join(', ') : cc || '';
      queueEntry.bcc = Array.isArray(bcc) ? bcc.join(', ') : bcc || '';
      queueEntry.web_app = app || '';
      queueEntry.priority = priority;
      queueEntry.status = 'Pending';
      queueEntry.attempts = 0;
      queueEntry.max_attempts = maxAttempts;
      // A Date too: the date_time field takes it as it is.
      queueEntry.scheduled_at = scheduledAt as string;

      await queueEntry.save();

      return { success: true, queueId: queueEntry.name };
    } catch (error) {
      console.error('Queue error:', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Queues an email and starts delivering it at once, without making the
   * caller wait for the mail server: a request that sends mail answers as
   * soon as the email is in Email Queue (its history). Returns
   * `{ queueId, delivery }` — `delivery` settles when the attempt ends.
   * A failed attempt stays in the queue with its error (Failed once
   * `maxAttempts` is reached) and `onFailed(message)` lets the caller note it
   * on its own record. Throws only when the email can't be queued.
   */
  async sendLater({ onFailed = null, ...email }: { onFailed?: ((message: string) => unknown) | null } & Parameters<EmailService['queue']>[0]) {
    const queued = await this.queue(email);
    if (!queued.success) throw new Error(queued.error || 'The email could not be queued');

    // Runs while the caller goes on: in a transaction scope of its own, so
    // its writes never land in (nor end) a transaction the caller opens.
    const delivery = loopar.db.detached(async () => {
      // Let the caller finish what it is writing first.
      await new Promise((resolve) => setImmediate(resolve));
      const item = await loopar.getDocument('Email Queue', queued.queueId);
      const result = await this.processQueueItem(item);
      if (!result.success) await onFailed?.(result.error);
      return result;
    }).catch((error) => {
      console.warn(`[Email] background delivery of ${queued.queueId} failed:`, error.message);
      return { success: false, id: queued.queueId, error: error.message };
    });

    return { queueId: queued.queueId, delivery };
  }

  async queueBulk(emails, defaultOptions = {}) {
    const results = [];
    
    for (const email of emails) {
      const result = await this.queue({
        ...defaultOptions,
        ...email
      });
      results.push(result);
    }

    return {
      success: true,
      total: emails.length,
      queued: results.filter(r => r.success).length,
      failed: results.filter(r => !r.success).length,
      results
    };
  }

  async processQueueItem(item) {
    try {
      item.status = 'Processing';
      item.attempts = (parseInt(item.attempts) || 0) + 1;
      await item.save();

      const attachments = item.attachments ? JSON.parse(item.attachments) : [];

      const result = await this.send({
        to: item.to,
        subject: item.subject,
        html: item.html,
        cc: item.cc || undefined,
        bcc: item.bcc || undefined,
        attachments,
        // Empty = the workspace's main domain (never the site of whatever request runs the queue).
        app: item.web_app || null,
        record: false // the queue item is already the history
      });

      if (result.success) {
        item.status = 'Sent';
        item.sent_at = new Date().toISOString();
        item.message_id = result.messageId;
        item.error_log = '';
      } else {
        throw new Error(result.error);
      }

      await item.save();
      return { success: true, id: item.name };

    } catch (error) {
      const attempts = parseInt(item.attempts) || 0;
      const maxAttempts = parseInt(item.max_attempts) || 3;

      const errorLog = item.error_log || '';
      const timestamp = new Date().toISOString();
      item.error_log = `${errorLog}[${timestamp}] Attempt ${attempts}: ${error.message}\n`;

      if (attempts >= maxAttempts) {
        item.status = 'Failed';
      } else {
        item.status = 'Pending';
        const delayMinutes = this.retryDelays[Math.min(attempts - 1, this.retryDelays.length - 1)];
        const nextRetry = new Date(Date.now() + delayMinutes * 60 * 1000);
        item.next_retry_at = nextRetry.toISOString();
      }

      await item.save();
      return { success: false, id: item.name, error: error.message };
    }
  }

  async processQueue(limit = 10) {
    if (this.isProcessing) {
      return { success: false, message: 'Queue is already being processed' };
    }

    this.isProcessing = true;
    const results = [];

    try {
      // date_time fields are stored as local "yyyy-MM-dd HH:mm:ss": compare in that form.
      const now = loopar.dateUtils.getDateTime(new Date(), 'DB');

      // Due = pending, and both its schedule and its next retry (when set) have come.
      // No comparison with '': Postgres refuses it for a date, and an old '' in
      // SQLite already sorts before any date.
      const due = (field) => ({ [Op.or]: [{ [field]: null }, { [field]: { [Op.lte]: now } }] });
      const pendingEmails = await loopar.db.getAll('Email Queue', ['name', 'priority'], {
        status: 'Pending',
        [Op.and]: [due('scheduled_at'), due('next_retry_at')],
      });

      const sortedIds = pendingEmails.sort((a, b) => {
        return (this.priorityWeight[a.priority] ?? 2) - (this.priorityWeight[b.priority] ?? 2);
      }).slice(0, limit);

      for (const { name } of sortedIds) {
        const item = await loopar.getDocument('Email Queue', name);
        const result = await this.processQueueItem(item);
        results.push(result);
      }

      return {
        success: true,
        processed: results.length,
        sent: results.filter(r => r.success).length,
        failed: results.filter(r => !r.success).length,
        results
      };

    } catch (error) {
      console.error('Process queue error:', error);
      return { success: false, error: error.message };
    } finally {
      this.isProcessing = false;
    }
  }

  startQueueProcessor(intervalMs = 60000) {
    // Cluster: only the jobs worker runs the processor so N workers don't each
    // send the same queued mail. Single process -> always runs.
    if (!shouldRunJobs()) {
      console.log('[Email] queue processor skipped (not the jobs worker)');
      return;
    }
    if (this.processorInterval) {
      console.log('Queue processor already running');
      return;
    }

    console.log(`📧 Email queue processor started (interval: ${intervalMs}ms)`);
    
    this.processorInterval = setInterval(async () => {
      const result = await this.processQueue();
      if (result.processed > 0) {
        console.log(`📧 Processed ${result.processed} emails (${result.sent} sent, ${result.failed} failed)`);
      }
    }, intervalMs);

    this.processQueue();
  }

  stopQueueProcessor() {
    if (this.processorInterval) {
      clearInterval(this.processorInterval);
      this.processorInterval = null;
      console.log('📧 Email queue processor stopped');
    }
  }

  async getQueueStats() {
    const stats: Record<string, number> = {};
    
    for (const status of ['Pending', 'Processing', 'Sent', 'Failed', 'Cancelled']) {
      stats[status.toLowerCase()] = await loopar.db.count('Email Queue', { status });
    }

    stats.total = Object.values(stats).reduce((a, b) => a + b, 0);
    
    return stats;
  }

  async retryFailed(ids = null) {
    const filter: Record<string, unknown> = { status: 'Failed' };

    if (ids && ids.length) {
      filter.name = ids;
    }

    const failed = await loopar.db.getAll('Email Queue', ['name'], filter);
    let updated = 0;

    for (const { name } of failed) {
      const item = await loopar.getDocument('Email Queue', name);
      // A direct send keeps no body: there is nothing to send again.
      if (!item.html) continue;
      item.status = 'Pending';
      item.attempts = 0;
      item.next_retry_at = null;
      await item.save();
      updated++;
    }

    return { success: true, updated };
  }

  async cancelPending(ids) {
    let cancelled = 0;

    for (const id of ids) {
      try {
        const item = await loopar.getDocument('Email Queue', id);
        if (item.status === 'Pending') {
          item.status = 'Cancelled';
          await item.save();
          cancelled++;
        }
      } catch (e) {
      }
    }

    return { success: true, cancelled };
  }

  async cleanOldEmails(daysOld = 30) {
    // __created_at__ is stored by the database clock as "YYYY-MM-DD HH:MM:SS".
    const cutoffDate = new Date(Date.now() - daysOld * 24 * 60 * 60 * 1000).toISOString().slice(0, 19).replace('T', ' ');

    const oldEmails = await loopar.db.getAll('Email Queue', ['name'], {
      __created_at__: { [Op.lte]: cutoffDate },
      status: ['Sent', 'Failed', 'Cancelled'],
    });

    let deleted = 0;
    for (const { name } of oldEmails) {
      await loopar.deleteDocument('Email Queue', name, { sofDelete: false }); // a purge, not a trash
      deleted++;
    }

    return { success: true, deleted };
  }

  async testConnection(data?) {
    // Use a throwaway transporter built from the supplied (possibly unsaved)
    // settings so we never reuse or clobber the shared production transporter.
    const settings = data ?? await this.getSettings();
    const transporter = nodemailer.createTransport(this.buildTransportOptions(settings));
    try {
      await transporter.verify();
      return { success: true, message: 'Connection successful' };
    } catch (error) {
      return { success: false, error: error.message };
    } finally {
      transporter.close();
    }
  }

  /**
   * Sends a real message with the supplied (possibly unsaved) settings. A
   * login can succeed and the server still refuse the sender address, so
   * this is the check that proves mail actually leaves.
   */
  async sendTest(data, to) {
    const settings = data ?? await this.getSettings();
    const transporter = nodemailer.createTransport({ ...this.buildTransportOptions(settings), pool: false });
    try {
      const result = await transporter.sendMail({
        from: `"${settings.from_name || 'Loopar'}" <${settings.from_email}>`,
        to,
        // Same Reply-To as real mail (inherited: the domain's mailbox, info@).
        replyTo: settings.reply_to || undefined,
        subject: 'Loopar test email',
        text: `This is a test email sent from ${settings.from_email} through ${settings.host}. If you are reading it, outgoing mail works.`,
      });
      return { success: true, messageId: result.messageId, accepted: result.accepted || [] };
    } catch (error) {
      return { success: false, error: error.message };
    } finally {
      transporter.close();
    }
  }

  async previewTemplate(templateName, variables = {}) {
    const template = await this.getTemplate(templateName);
    
    return {
      subject: this.parseTemplate(template.subject, variables),
      html: this.parseTemplate(template.body, variables)
    };
  }

  reset() {
    this.transporter = null;
    for (const t of this.transporters.values()) t?.close?.();
    this.transporters.clear();
    this.inherited.clear();
    this.inheritedKeys.clear();
    this.settings = null;
    this.accounts = null;
    this.accountDocs.clear();
    this.templateCache.clear();
  }
}