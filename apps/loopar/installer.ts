import { loopar, CoreInstaller, fileManage, connectionFromInstallData, normalizeLanguage, tenant } from "loopar";
import { testServerConnection } from "db-env";
import { systemPolicy, passwordProblem } from "loopar/core/global/system-policy";
import crypto from "crypto";

/**
 * Generate a random URL-safe password.
 * Used when the tenant is auto-provisioned (no operator typing a password):
 * the customer recovers access via magic-link / password reset.
 */
function generateRandomPassword(length = 20) {
  return crypto.randomBytes(length).toString('base64url').slice(0, length);
}

export default class Installer extends CoreInstaller {
  module = "core";
  // Kept snake_case to match the column name in the App table.
  app_name = "loopar";

  /**
   * System roles (seeded by CoreInstaller.seedRoles after every install/update).
   *
   * Base roles grant ENTRY, not data: a user with only `Desk User` sees an
   * empty desk until an application role (declared by each app in its own
   * installer, e.g. "<AppName> Manager" → App:<AppName>:*) gives it data. Safe by
   * default — `*:list` for every desk user would turn "can log in" into "can
   * read the whole database", and `*:list own` breaks selects (a user couldn't
   * pick a category created by someone else).
   */
  static defaultRoles = false;   // System Manager already is "Loopar Manager"

  static roles = [
    {
      name: "System Manager",
      description: "Full access to every document and action (like Administrator, but a regular user).",
      grants: [{ document: "*", action: "*" }],
    },
    {
      name: "Desk User",
      description: "Can enter the desk and manage their own profile, the files they upload and their own agenda. Data access comes from application roles.",
      grants: [
        { document: "Profile", action: "*" },
        // Their own files (File Manager `uploaded_by`): the "Server" source of
        // a file field lists them, and they may open, upload and delete them.
        ...["list", "view", "search", "upload", "delete"].map((action) => ({ document: "File Manager", action, scope: "own" })),
        // Their own agenda: the events they created or are assigned to, and
        // (to read) those of the calendars shared with their roles — see
        // EventController.ownerCondition. Nobody else's agenda.
        ...["list", "view", "search", "create", "update", "delete"].map((action) => ({ document: "Event", action, scope: "own" })),
      ],
    },
    {
      name: "User Manager",
      description: "Creates and invites users and manages the ones it created, giving them only the roles and permissions it holds itself (grant ceiling). Doesn't edit what roles give.",
      includes: ["Desk User"],
      grants: [
        // update also covers the invitation actions and correcting an invited
        // user's name (auth/permission-aliases.ts).
        // Only the accounts this user created ('own'); search stays whole so
        // user pickers (assignee, owner…) keep working.
        { document: "User", action: "create" },
        { document: "User", action: "search" },
        ...["list", "view", "history", "update", "delete"].map((action) => ({ document: "User", action, scope: "own" })),
        ...["list", "view", "search"].map((action) => ({ document: "Role", action })),
        { document: "Role Permission Manager", action: "*" },
      ],
    },
    {
      name: "Report User",
      description: "Sees the reports and makes their own. The figures are always of what each person may see: this role gives no access to data.",
      grants: [
        ...["list", "view", "search", "create"].map((action) => ({ document: "Data Report", action })),
        ...["update", "delete"].map((action) => ({ document: "Data Report", action, scope: "own" })),
      ],
    },
    {
      name: "Assistant User",
      description: "Asks the AI assistant for reports, dashboards and help. It never sees or changes the code, and each question has a cost: see the limit in AI.",
      includes: ["Report User"],
      grants: [
        { document: "AI Conversation", action: "ask" },
        ...["list", "view", "search", "create"].map((action) => ({ document: "Dashboard", action })),
        ...["update", "delete"].map((action) => ({ document: "Dashboard", action, scope: "own" })),
      ],
    },
    {
      name: "Web User",
      description: "Portal / website account. Apps grant their own documents here, usually with scope 'own'.",
      grants: [],
    },
  ];

  /**
   * Auto-seed credentials from the tenant config when missing.
   * `cloud.customerEmail` (sites/<tenant>/config.json) is set by the
   * control-plane provisioner so the first Administrator is the paying
   * customer, not a generic `admin`. Password is random; customer recovers
   * via email reset. (These were per-tenant env vars before the single core.)
   */
  #seedFromEnv() {
    if (!this.email) {
      const customerEmail = tenant.readTenant(loopar.tenantId)?.cloud?.customerEmail;
      if (customerEmail) this.email = customerEmail;
    }
    if (!this.admin_password) {
      this.admin_password = generateRandomPassword();
      this.confirm_password = this.admin_password;
      this._autoGeneratedPassword = true;
    }
  }

  async validate() {
    this.#seedFromEnv();

    if(this.admin_password !== this.confirm_password){
      loopar.throw("Passwords do not match");
    }

    // The password rules apply ONLY when a human typed it. Auto-generated
    // (cloud-provisioned) passwords are random 20-char base64url and the user
    // resets them via magic-link, so they are exempt. Before the install there
    // are no System Settings: the defaults apply (production only).
    if (!this._autoGeneratedPassword) {
      const problem = passwordProblem(this.admin_password, await systemPolicy());
      if (problem) loopar.throw(problem);
    }

    if(String(this.company ?? "").length < 3){
      loopar.throw("Company name must be at least 3 characters long");
    }

    if(String(this.email ?? "").length < 3){
      loopar.throw("Email must be at least 3 characters long");
    }

   /* if(this.admin_password === "admin"){
      loopar.throw("Password cannot be 'admin'");
    }

    if(this.email === "admin"){
      loopar.throw("Email cannot be 'admin'");
    }*/

    if(this.company === "admin"){
      loopar.throw("Company name cannot be 'admin'");
    }

    return await super.validate();
  }

  async install(reinstall = false) {
    if(reinstall) {
      const result = await super.install(true);
      await this.#migrateAppTypeToHasWebsite();
      await this.#restoreNameIdentity();
      await this.#dropModuleGroup();
      await this.#migratePortalScope();
      await this.#installErpWhenNeeded();
      await this.#migrateCompany();
      await this.#migrateSystemLanguage();
      await this.#migrateStripeAccounts();
      return result;
    }
    await this.validate();

    console.log("Installing Loopar");
    // What is on disk before the install: what the tenant goes back to if the
    // install breaks half-way.
    const previousConfig = structuredClone(fileManage.getConfigFile('db.config') || {});
    // The wizard's "Database" step. Without it (cloud provisioning, tests,
    // pre-seeded tenants) the db.config already on disk is used.
    const connection = connectionFromInstallData(this);
    await this.#assertServerReachable(connection);

    try {
      loopar.installingApp = "loopar";
      if (connection) {
        await loopar.setDbConfig(connection);
        // Pools of the previous connection (maybe another engine) must not
        // be reused by the DDL below.
        await loopar.db.close();
      }
      await this.setDbConfig();
      console.log("DB Config set");
      // alterSchema BEFORE initialize: when the autogenerated DB name doesn't
      // exist yet, the connector's MySQL retry path falls back to
      // information_schema and leaves `this.knex` pointing there. Subsequent
      // ALTER TABLE statements would then run against information_schema (no
      // permission). Creating the DB first via `coreConnection` (a separate
      // server-level handle that doesn't need a target DB) lets initialize(true)
      // connect straight to the new schema.
      await loopar.db.alterSchema();
      console.log("Schema Altered");
      await loopar.db.initialize();
      console.log("DB Initialized");
      await this.#makeCoreTable();
      console.log("Core Table Created");
      await super.install();
      await this.insertAdministratorUser();
      // The install is complete only with its Administrator: without it the
      // tenant could never be signed into, so it is rolled back like any failure.
      if (!(await loopar.db.count("User", "Administrator"))) {
        throw new Error("The Administrator user was not created.");
      }
    } catch (e) {
      await this.#rollbackFreshInstall(previousConfig);
      throw e;
    }

    await this.#seedOrganization();

    // super.install() built while the Administrator didn't exist yet, so that
    // build saw a not-installed tenant (and dropped loopar from installed-apps).
    // Now the install is complete: register the app and build for real.
    await loopar.setApp({ loopar: true });
    await loopar.build();
    return true;
  }

  /** Nothing is written when the database server can't be reached. */
  async #assertServerReachable(connection) {
    const result = connection
      ? await testServerConnection(connection)
      : { ok: await loopar.db.testServer(), error: "the saved connection does not reach its server" };
    if (result.ok) return;
    loopar.throw({
      status: 503,
      code: 'DB_UNREACHABLE',
      title: 'Database connection',
      message: `Could not connect to the database server: ${result.error}`,
    });
  }

  /**
   * A first install that failed half-way is undone completely: the database
   * it created is dropped and db.config goes back to what was on disk before,
   * so the tenant lands on the install wizard again instead of booting as
   * installed with no Administrator. Each install creates a brand-new
   * database (setDbConfig), so nothing else lives in the one being dropped.
   * Rollback errors are logged, never thrown: the install error is the one
   * the wizard must show.
   */
  async #rollbackFreshInstall(connectConfig) {
    const db = loopar.db;
    const database = db.database;
    console.error(`[Installer] Install failed, rolling back${database ? ` database "${database}"` : ""}`);

    try {
      if (db.isSQLiteLike) {
        // The file IS the database: empty it instead of deleting it (a locked
        // file can't be removed on every platform).
        await this.#dropSqliteTables();
        await db.close();
      } else if (database && database !== connectConfig.database) {
        // Release the tenant pool first: Postgres/MSSQL refuse to drop a
        // database with open connections.
        await db.close();
        await db.dropSchema(database);
        await db.close();
      }
    } catch (e) {
      console.error(`[Installer] Rollback could not remove the database: ${e.message}`);
    }

    try {
      await loopar.setDbConfig(connectConfig);
      if (loopar.installedApps?.loopar) await loopar.unsetApp("loopar");
      loopar.installingApp = null;
      await loopar.db.initialize();
      await loopar.build();
    } catch (e) {
      console.error(`[Installer] Rollback could not restore the previous db.config: ${e.message}`);
    }
  }

  /**
   * The installer's "Organization" block: the Company single (identity and
   * regional defaults). The language chosen in the wizard is the
   * Administrator's (see insertAdministratorUser).
   */
  async #dropSqliteTables() {
    const knex = loopar.db.knex;
    if (!knex) return;
    const tables = await knex("sqlite_master")
      .where({ type: "table" })
      .andWhereNot("name", "like", "sqlite_%")
      .pluck("name");
    await knex.raw("PRAGMA foreign_keys = OFF");
    for (const table of tables) await knex.schema.dropTableIfExists(table);
  }

  async #seedOrganization() {
    try {
      const company = await loopar.getDocument("Company");
      company.company_name ||= this.company;
      for (const field of ["country", "time_zone", "currency"]) {
        if (this[field] && !company[field]) company[field] = this[field];
      }
      await company.save();
    } catch (e) {
      // The tenant is installed; Company can be completed from the desk.
      console.error("[Installer] Organization not seeded:", e.message);
    }
  }

  /**
   * One-time migration (7.4.3): the company identity moved to the Company
   * single. Fills its empty fields from the default (else first) Letterhead
   * and from System Settings (logo, time zone, country), then drops the old
   * Letterhead columns and System Settings values. Idempotent; delete once
   * every tenant is past 7.4.3.
   */
  async #migrateCompany() {
    const q = () => loopar.db.qx();
    const schema = () => q().schema;
    const LETTERHEAD_COLUMNS = ["company_name", "logo", "address", "phone", "email", "website"];
    const SETTINGS_FIELDS = ["logo", "time_zone", "country"];
    try {
      if (!loopar.getRef("Company")) return;

      const old = Object.fromEntries(
        (await q()("Document Single Values").select("field", "value").where({ document: "System Settings" }).whereIn("field", SETTINGS_FIELDS))
          .map((r) => [r.field, r.value])
      );

      let letterhead = null;
      const letterheadColumns = [];
      if (await schema().hasTable("Letterhead")) {
        for (const c of LETTERHEAD_COLUMNS) if (await schema().hasColumn("Letterhead", c)) letterheadColumns.push(c);
        if (letterheadColumns.length) {
          const rows = await q()("Letterhead").select([...letterheadColumns, "is_default"]);
          letterhead = rows.find((r) => loopar.utils.trueValue(r.is_default)) || rows[0] || null;
        }
      }

      const countries = { USA: "US", Honduras: "HN" };
      const country = countries[old.country] || (/^[A-Z]{2}$/.test(old.country || "") ? old.country : null);
      const values = {
        company_name: letterhead?.company_name,
        logo: letterhead?.logo || old.logo,
        address: letterhead?.address,
        phone: letterhead?.phone,
        email: letterhead?.email,
        website: letterhead?.website,
        country,
        time_zone: old.time_zone && old.time_zone !== "GMT" ? old.time_zone : null,
      };

      const company = await loopar.getDocument("Company");
      let changed = false;
      for (const [field, value] of Object.entries(values)) {
        if (value && !company[field]) { company[field] = value; changed = true; }
      }
      if (changed) {
        if (!company.company_name) company.company_name = loopar.tenantId || "Company";
        await company.save();
        console.log("[Installer] Company filled from Letterhead / System Settings");
      }

      if (letterheadColumns.length) {
        await schema().alterTable("Letterhead", (t) => { for (const c of letterheadColumns) t.dropColumn(c); });
      }
      await q()("Document Single Values").where({ document: "System Settings" }).whereIn("field", SETTINGS_FIELDS).delete();
    } catch (e) {
      console.error("[Installer] Company migration failed:", e.message);
    }
  }

  /**
   * One-time data migration (7.1.6): App.type ("Desk App" | "Web App") was
   * replaced by the App.has_website switch. The old `type` column survives as
   * an orphan after alterSchema, so it can still be read here. Idempotent;
   * delete this method once every tenant has been updated past 7.1.6.
   */
  /**
   * One-time migration (7.2.1): an experimental build made meta rows unique by
   * (module, name). Entity names are unique per tenant again: restore
   * UNIQUE(name) on Entity and every builder table. Idempotent (no-op where
   * UNIQUE(name) never left); delete once dev tenants are past 7.2.1.
   */
  async #restoreNameIdentity() {
    const tables = new Set(["Entity", ...Object.keys(loopar.getTypes() || {})]);
    for (const table of tables) {
      try {
        await loopar.db.ensureNameUniqueKey(table);
      } catch (e) {
        console.error(`[Installer] UNIQUE(name) for "${table}" failed:`, e.message);
      }
    }
  }

  /**
   * One-time migration (7.3.0): Module Group was removed — the desk menu is
   * grouped by App now. Drops the entity (meta row, permissions, table), the
   * Module.module_group column, and the duplicated "web"/"integrations"
   * modules an old installer snapshot created from folder names (the real
   * modules are "Web"/"Integrations"). Names are matched exactly in JS:
   * MySQL compares case-insensitively and would hit the real modules.
   * Idempotent; delete once every tenant is past 7.3.0.
   */
  async #dropModuleGroup() {
    const q = () => loopar.db.qx();
    // A knex SchemaBuilder accumulates statements: take a fresh one per call.
    const schema = () => q().schema;

    try {
      const entityModules = new Set((await q()("Entity").select("module")).map(r => r.module));
      const orphans = (await q()("Module").select("id", "name", "app_name"))
        .filter(m => ["web", "integrations"].includes(m.name) && m.app_name === "loopar" && !entityModules.has(m.name));
      if (orphans.length) {
        await q()("Module").whereIn("id", orphans.map(m => m.id)).delete();
        console.log(`[Installer] Removed duplicated modules: ${orphans.map(m => m.name).join(", ")}`);
      }

      const meta = (await q()("Entity").select("id", "name")).filter(e => e.name === "Module Group");
      if (meta.length) await q()("Entity").whereIn("id", meta.map(e => e.id)).delete();

      if (await schema().hasTable("Permission")) {
        const perms = (await q()("Permission").select("id", "document")).filter(p => p.document === "Module Group");
        if (perms.length) await q()("Permission").whereIn("id", perms.map(p => p.id)).delete();
      }

      if (await schema().hasTable("Module Group")) await schema().dropTable("Module Group");
      if (await schema().hasColumn("Module", "module_group")) {
        await schema().alterTable("Module", t => t.dropColumn("module_group"));
      }

      if (meta.length) console.log("[Installer] Module Group removed");
    } catch (e) {
      console.error("[Installer] Module Group removal failed:", e.message);
    }
  }

  /**
   * One-time migration (7.5.15): Stripe Account is a framework entity with
   * one record per Stripe mode. It replaces two singles: loopar's `Stripe`
   * (public_key, secret_key) and the control app's `Stripe Account`
   * (publishable_key, secret_key, webhook_secret, test_secret_key). Their
   * saved values become records (the first one is the Billing account), then
   * the single values and the old `Stripe` entity are removed. Values are
   * only removed once their record is saved. Idempotent; delete once every
   * tenant is past 7.5.15.
   */
  async #migrateStripeAccounts() {
    const SINGLES = "Document Single Values";
    const ACCOUNT = "Stripe Account";
    const q = () => loopar.db.qx();

    try {
      if (!(await q().schema.hasTable(ACCOUNT)) || !(await q().schema.hasTable(SINGLES))) return;

      const valuesOf = async (document) => {
        const rows = await q()(SINGLES).select("field", "value").where({ document });
        const out: Record<string, any> = {};
        for (const { field, value } of rows) {
          let plain = value;
          if (plain && loopar.isEncryptedSecret(plain)) {
            try { plain = loopar.decryptSecret(plain); } catch { plain = ""; }
          }
          out[field] = plain || "";
        }
        return out;
      };
      const modeOf = (key) => (/^(?:sk|rk)_(live|test)_/.exec(String(key || "").trim()) || [])[1] || null;

      const control = await valuesOf(ACCOUNT);
      const legacy = await valuesOf("Stripe");

      // In billing order: the control account charged; its test key and the
      // old loopar single only fill a mode that is still free.
      const candidates = [
        { secret_key: control.secret_key, publishable_key: control.publishable_key, webhook_secret: control.webhook_secret },
        { secret_key: control.test_secret_key },
        { secret_key: legacy.secret_key, publishable_key: legacy.public_key },
      ];

      let failed = false;
      for (const candidate of candidates) {
        const mode = modeOf(candidate.secret_key);
        if (!mode) continue;
        if (await loopar.db.count(ACCOUNT, { mode })) continue;
        try {
          const name = (await loopar.db.count(ACCOUNT, { name: mode })) ? `${mode}-migrated` : mode;
          await (await loopar.newDocument(ACCOUNT, { ...candidate, name })).save();
          console.log(`[Installer] Stripe Account "${name}" created from the previous settings`);
        } catch (e) {
          failed = true;
          console.error(`[Installer] Stripe Account (${mode}) could not be created:`, e.message);
        }
      }
      if (failed) return; // keep the old values: the next update retries

      await q()(SINGLES).whereIn("document", [ACCOUNT, "Stripe"]).delete();

      const meta = (await q()("Entity").select("id", "name")).filter(e => e.name === "Stripe");
      if (meta.length) {
        await q()("Entity").whereIn("id", meta.map(e => e.id)).delete();
        if (await q().schema.hasTable("Permission")) {
          const perms = (await q()("Permission").select("id", "document")).filter(p => p.document === "Stripe");
          if (perms.length) await q()("Permission").whereIn("id", perms.map(p => p.id)).delete();
        }
        console.log("[Installer] Stripe (single) removed: replaced by Stripe Account");
      }
    } catch (e) {
      console.error("[Installer] Stripe Account migration failed:", e.message);
    }
  }

  /**
   * One-time migration (7.6.0): the narrowing scope for portal users was
   * renamed 'customer' → 'portal' (the framework no longer knows what a
   * customer is; an installed app provides the portal identity).
   */
  async #migratePortalScope() {
    try {
      if (!(await loopar.db.qx().schema.hasTable("Permission"))) return;
      const moved = await loopar.db.qx()("Permission").where({ scope: "customer" }).update({ scope: "portal" });
      if (moved) console.log(`[Installer] ${moved} permission grants moved from scope 'customer' to 'portal'`);
    } catch (e) {
      console.error("[Installer] portal scope migration failed:", e.message);
    }
  }

  /**
   * One-time migration (7.6.0): CRM (Customer, contacts) and Projects left the
   * framework for the `erp` app (AlfraERP). A tenant that already holds
   * customers or projects gets `erp` installed right away, so its records
   * keep an owner; the erp installer reclaims the entities and their tables
   * as they are (no data is moved).
   */
  async #installErpWhenNeeded() {
    const schema = () => loopar.db.qx().schema;
    const hasRows = async (table) => (await schema().hasTable(table)) && !!(await loopar.db.qx()(table).first("id"));
    try {
      if (!(await hasRows("Customer")) && !(await hasRows("Project"))) return;
      await this.ensureAppInstalled("erp");
    } catch (e) {
      console.error("[Installer] erp could not be installed:", e.message);
    }
  }

  /**
   * One-time migration (7.5.3): the tenant-wide language left System
   * Settings (`languaje` before 7.5.0, `language` after). Users without a
   * language of their own and websites without a default language take it,
   * so nobody's screen changes; then the setting is removed. Idempotent;
   * delete once every tenant is past 7.5.3.
   */
  async #migrateSystemLanguage() {
    try {
      const single = () => loopar.db.qx()("Document Single Values").where({ document: "System Settings" }).whereIn("field", ["language", "languaje"]);
      const rows = await single().clone().select("field", "value");
      if (!rows.length) return;
      const value = normalizeLanguage((rows.find((r) => r.field === "language") || rows[0]).value) || "en";

      const blank = (q) => q.whereNull("language").orWhere("language", "");
      if (await loopar.db.qx().schema.hasColumn("User", "language")) {
        await loopar.db.qx()("User").where(blank).update({ language: value });
      }
      if (await loopar.db.qx().schema.hasColumn("App", "default_language")) {
        await loopar.db.qx()("App").where((q) => q.whereNull("default_language").orWhere("default_language", "")).update({ default_language: value });
      }
      await single().clone().del();
      console.log(`[Installer] System Settings language (${value}) moved to users and websites`);
    } catch (e) {
      console.error("[Installer] Language migration failed:", e.message);
    }
  }

  async #migrateAppTypeToHasWebsite() {
    const columns = await loopar.db.getTableDescription("App");
    if (!columns.some(c => c.name.toLowerCase() === "type")) return;

    const table = loopar.db.tableName("App");
    await loopar.db.raw(
      `UPDATE ${table} SET ${loopar.db.escapeId("has_website")} = 1 WHERE ${loopar.db.escapeId("type")} = ?`,
      ["Web App"]
    );
    console.log("[Installer] App.type migrated to App.has_website");
  }

  async insertAdministratorUser() {
    let user = null
    if (await loopar.db.getValue("User", 'name', "Administrator", { ifNotFound: false })){
      user = await loopar.getDocument("User", "Administrator");
    }else{
      user = await loopar.newDocument("User");
    }

    // The installer owns these protected/system fields (field write policy):
    // on a re-install over an existing Administrator, clear them for this save.
    user.authorize('email', 'password', 'confirm_password', 'must_change_password');
    user.name = "Administrator";
    user.email = this.email;
    user.password = this.admin_password;
    user.confirm_password = this.confirm_password;
    user.__document_status__ = "Active";
    // The wizard's language: the desk opens in it from the first sign-in.
    const language = normalizeLanguage(this.language);
    if (language) user.language = language;

    // When the password is auto-generated (cloud-provisioned tenant) we mark
    // the user so the desk can show a "set your password" banner and the
    // Profile can offer the email-reset shortcut. Recovery flow clears it.
    if (this._autoGeneratedPassword) {
      user.must_change_password = 1;
    }

    console.log(`Creating Administrator user for ${this.email}`);
    await user.save({ validate: false });
    console.log("Administrator user created");

    if (this._autoGeneratedPassword) {
      console.log(
        `[Installer] Password was auto-generated for ${this.email}. ` +
        `Customer should set their own via the magic-link or password-reset flow.`
      );
    }

    return true;
  }

  async setDbConfig() {
    const db_config = fileManage.getConfigFile('db.config');
    db_config.database = 'db_' + crypto.createHash('sha1').update(this.company + new Date().toISOString()).digest('hex').slice(0, 16);
    return await loopar.setDbConfig(db_config);
  }

  async #makeCoreTable() {
    const ref = loopar.getRef("Entity");
    const coreData = await this.getDocumentData("Entity", ref.__ROOT__);

    const Entity = await loopar.newDocument("Entity", coreData);
    await Entity.initialize();
  }
}