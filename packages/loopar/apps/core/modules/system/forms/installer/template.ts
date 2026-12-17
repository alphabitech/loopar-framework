import fs from "fs";
import path from "pathe";
import { loopar, fileManage, tenant } from "loopar";
import { refreshRouting } from "../../../../../../bin/tenant/tenant-ops.ts";
import { librariesState } from "../../../../../../core/document/app-libraries.ts";
import { DEFINITION_SUFFIX, readDefinition, writeDefinition } from "../../../../../../core/global/definition-file.ts";

/**
 * Website templates.
 *
 * A template is an app whose installer.json header carries `is_template: 1`.
 * It holds content only (pages, website settings, sample records) and may
 * `requires` logic apps that stay shared and updatable. In production a
 * template is never installed as is: each site is a copy of it
 * (apps/<site>), owned by one tenant, so the designer can rewrite that
 * site's files without touching the template or other tenants' sites.
 */

export const SITE_NAME_RE = /^[a-z][a-z0-9-]{1,40}$/;
const SKIP = new Set([".git", "node_modules", ".yarn"]);

const appsDir = (...parts) => loopar.makePath(loopar.pathRoot, "apps", ...parts);

/** "a, b" | ["a","b"] → ["a","b"] */
export function parseRequires(value: unknown): string[] {
  const list = Array.isArray(value) ? value : String(value ?? "").split(",");
  return [...new Set(list.map(v => String(v).trim()).filter(Boolean))];
}

/**
 * The installed apps that need `appName`, directly or through others, in the
 * order they can be uninstalled: an app always comes before the apps it
 * requires (the deepest dependents first).
 */
export async function installedDependents(appName) {
  const installed: string[] = (await loopar.db.getAll("App", ["name"])).map((r) => r.name).filter((n) => n !== appName);
  const requiresOf = new Map<string, string[]>(installed.map((n) => [n, parseRequires(readAppHeader(n)?.requires)]));

  const found = new Set<string>();
  const walk = (target) => {
    for (const [name, reqs] of requiresOf) {
      if (!found.has(name) && reqs.includes(target)) {
        found.add(name);
        walk(name);
      }
    }
  };
  walk(appName);

  // Depth inside the dependents: how far each is from `appName`.
  const depth = new Map();
  const depthOf = (name, seen = new Set()) => {
    if (depth.has(name)) return depth.get(name);
    if (seen.has(name)) return 0;
    seen.add(name);
    const reqs = (requiresOf.get(name) || []).filter((r) => found.has(r));
    const d = reqs.length ? 1 + Math.max(...reqs.map((r) => depthOf(r, seen))) : 0;
    depth.set(name, d);
    return d;
  };
  return [...found].sort((a, b) => depthOf(b) - depthOf(a) || a.localeCompare(b));
}

/**
 * The app's libraries, and those of the apps it requires that this tenant
 * hasn't installed yet, must be on the server before installing it: they
 * belong to the code (the control plane installs them once, for every
 * tenant), not to the tenant. Throws listing every app still missing them.
 */
export async function assertAppLibraries(appName) {
  const pending = [];
  const seen = new Set();
  const walk = async (name, root) => {
    if (!name || seen.has(name) || name === "loopar") return;
    seen.add(name);
    if (!root && await loopar.appStatus(name) === "installed") return;
    const libs = librariesState(name);
    if (!["none", "ok"].includes(libs.state)) pending.push({ name, ...libs });
    for (const r of parseRequires(readAppHeader(name)?.requires)) await walk(r, false);
  };
  await walk(appName, true);
  if (!pending.length) return;

  const list = pending.map((p) => `"${p.name}" (${p.state === "missing" ? "not installed" : "changed"}: ${p.libraries.join(", ")})`).join(", ");
  loopar.throw({
    status: 409, code: "APP_LIBRARIES_MISSING", title: "Install",
    message: `Libraries are pending on this server for ${list}. The control plane installs them: Libraries, in its App Manager.`,
  });
}

/** installer.json header (`App`) of an app folder, or null. */
export function readAppHeader(appName) {
  if (!appName || !fs.existsSync(appsDir(appName, "installer.json"))) return null;
  return fileManage.getConfigFile("installer", loopar.makePath("apps", appName))?.App || null;
}

export const isTemplateHeader = (header) => Number(header?.is_template) === 1;

/** This tenant hosts templates as they are (demos tenant, Tenant Manager → Template host). */
export const isTemplateHostTenant = (tenantId = loopar.tenantId) => tenant.readTenant(tenantId)?.templateHost === true;

/** A site created from a template belongs to one tenant only. */
export const belongsToOtherTenant = (header) =>
  !!header?.owner_tenant && header.owner_tenant !== loopar.tenantId;

export function defaultSiteName(tenantId = loopar.tenantId) {
  const base = String(tenantId || "site").toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
  return `${/^[a-z]/.test(base) ? base : `s-${base}`}-site`.slice(0, 41);
}

/** Demo host label for a template: construction-site → construction-demo. */
export function defaultDemoName(template) {
  return `${String(template).replace(/-site$/, "")}-demo`;
}

/**
 * Suggested demo domain: the demo name under the parent domain of this
 * tenant (cloud.loopar.build → construction-demo.loopar.build; locally
 * dev.localhost → construction-demo.localhost).
 */
export function defaultDemoDomain(template) {
  const domain = String(tenant.readTenant(loopar.tenantId)?.domain || "").toLowerCase();
  const labels = domain.split(".").filter(Boolean);
  const parent = labels.length > 2 ? labels.slice(1).join(".") : labels.length === 2 && labels[1] !== "localhost" ? domain : "localhost";
  return `${defaultDemoName(template)}.${parent}`;
}

/** The app's installer model (its own installer.js, or the core Installer). */
export async function loadInstaller(appName, data: Record<string, any> = {}) {
  const Installer = await fileManage.importClass(loopar.makePath("apps", appName, "installer"), false);
  const model = Installer ? new Installer(data) : await loopar.newDocument("Installer", { ...data, app_name: appName });
  model.app_name ??= appName;
  return model;
}

const fail = (status, code, message) => loopar.throw({ status, code, title: "Website template", message });

function rewrite(value, from, to) {
  if (Array.isArray(value)) return value.map(v => rewrite(v, from, to));
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      const key = k === `App:${from}` ? `App:${to}` : k === `Module:${from}` ? `Module:${to}` : k;
      out[key] = rewrite(v, from, to);
    }
    return out;
  }
  if (typeof value === "string") {
    if (value === from) return to;
    return value
      .replaceAll(`/apps/${from}/modules/${from}/`, `/apps/${to}/modules/${to}/`)
      .replaceAll(`/apps/${from}/`, `/apps/${to}/`);
  }
  return value;
}

function filesEndingWith(dir, suffix) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...filesEndingWith(p, suffix));
    else if (entry.name.endsWith(suffix)) out.push(p);
  }
  return out;
}

/**
 * Copies template `template` to apps/<siteName> as a regular app owned by the
 * current tenant: renames the app and its module (same name as the app),
 * points every `app` / `module` / `__root__` at the copy and drops
 * `is_template`. Does not install it. Returns the site name.
 */
export async function createSiteFromTemplate(template, siteName) {
  template = String(template ?? "").trim();
  siteName = String(siteName ?? "").trim().toLowerCase();

  const header = readAppHeader(template);
  if (!header) fail(404, "TEMPLATE_NOT_FOUND", `Template "${template}" was not found.`);
  if (!isTemplateHeader(header)) fail(422, "NOT_A_TEMPLATE", `App "${template}" is not a template.`);
  if (!SITE_NAME_RE.test(siteName)) {
    fail(400, "INVALID_SITE_NAME", `Invalid site name "${siteName}": lowercase letters, numbers and dashes, starting with a letter.`);
  }
  if (siteName === template || fs.existsSync(appsDir(siteName))) {
    fail(409, "SITE_EXISTS", `An app named "${siteName}" already exists.`);
  }

  // Page names stay as in the template; refuse when an app INSTALLED in this
  // tenant already has one of them (e.g. the template itself, or another site
  // made from it). Folders on disk that this tenant doesn't use don't count.
  const installed = new Set(Object.keys(loopar.installedApps || {}).map(a => a.toLowerCase()));
  const inst = fileManage.getConfigFile("installer", loopar.makePath("apps", template));
  const taken = Object.keys(inst.documents || {})
    .filter(k => k.startsWith("Page Builder:"))
    .map(k => k.slice("Page Builder:".length))
    .filter(name => {
      const app = loopar.getRef(name)?.__APP__;
      return app && installed.has(String(app).toLowerCase());
    });
  if (taken.length) {
    fail(409, "PAGES_EXIST", `This workspace already has pages named ${taken.map(n => `"${n}"`).join(", ")}. Remove them (or the app that owns them) first.`);
  }

  const dst = appsDir(siteName);
  try {
    fs.cpSync(appsDir(template), dst, { recursive: true, filter: (src) => !SKIP.has(path.basename(src)) });

    const moduleDir = path.join(dst, "modules", template);
    if (fs.existsSync(moduleDir)) fs.renameSync(moduleDir, path.join(dst, "modules", siteName));

    // Definitions (pages, entities…) name their module and paths too.
    for (const file of filesEndingWith(dst, DEFINITION_SUFFIX)) {
      const base = file.slice(0, -DEFINITION_SUFFIX.length);
      writeDefinition(base, rewrite(readDefinition(base), template, siteName));
    }

    for (const file of filesEndingWith(dst, ".json")) {
      const data = rewrite(JSON.parse(fs.readFileSync(file, "utf8")), template, siteName);
      if (path.relative(dst, file) === "installer.json") {
        const { is_template, ...app } = data.App || {};
        data.App = { ...app, name: siteName, template, owner_tenant: loopar.tenantId };
        const appDoc = data.documents?.[`App:${siteName}`];
        if (appDoc) {
          appDoc.name = siteName;
          appDoc.is_template = 0;
        }
      }
      fs.writeFileSync(file, JSON.stringify(data, null, 2) + "\n", "utf8");
    }

    // The template's libraries, as installed (same package.json and lockfile):
    // the site is installed by a tenant that can't install them itself.
    // Copied after the rewrite, which must never touch the libraries' files.
    if (librariesState(template).state === "ok") {
      fs.cpSync(appsDir(template, "node_modules"), path.join(dst, "node_modules"), { recursive: true, verbatimSymlinks: true });
    }
  } catch (e) {
    fs.rmSync(dst, { recursive: true, force: true });
    throw e;
  }

  return siteName;
}

/** Creates the site, installs it (requirements first) and optionally makes it the active website. */
export async function installSiteFromTemplate(template, siteName = defaultSiteName(), { activate = true }: Record<string, any> = {}) {
  const site = await createSiteFromTemplate(template, siteName);
  // On a failed install the copy stays: it can be retried or uninstalled
  // from the App Manager like any other app.
  const model = await loadInstaller(site);
  await model.install(false);
  if (activate) await activateWebApp(site);
  return site;
}

export async function activateWebApp(appName) {
  const settings = await loopar.getDocument("System Settings");
  settings.active_web_app = appName;
  await settings.save({ validate: false });
  await loopar.build();
}

/**
 * Serves `app` on `domain` from this tenant (Tenant Manager → Domains): the
 * tenant's `sites` map, the edge's routing, and the website cache are refreshed.
 */
export async function addSiteDomain(domain, app) {
  // One host, one tenant: the registry keeps only one owner per host.
  const other = tenant.tenants().find(t => t.name !== loopar.tenantId
    && (String(t.domain).toLowerCase() === domain || Object.keys(t.sites || {}).includes(domain)));
  if (other) {
    loopar.throw({ status: 409, code: "DOMAIN_TAKEN", title: "Website template", message: `${domain} is already served by the tenant "${other.name}". Remove it there first (Tenant Manager → Domains).` });
  }
  const current = tenant.readTenant(loopar.tenantId)?.sites || {};
  const owner = current[domain];
  if (owner && owner !== app) {
    loopar.throw({ status: 409, code: "DOMAIN_TAKEN", title: "Website template", message: `${domain} already serves "${owner}".` });
  }
  await tenant.saveTenant({ NAME: loopar.tenantId, sites: { ...current, [domain]: app } });
  await refreshRouting();
  await loopar.build();
}

/**
 * Publishes a template's demo in this (template host) tenant: the template is
 * installed as it is — requirements first — when it isn't yet, and served on
 * `domain`. The demo IS the template, so it updates with it (App Manager →
 * Update). The tenant's main website doesn't change.
 */
export async function publishTemplateDemo(template, domain) {
  template = String(template ?? "").trim();
  const header = readAppHeader(template);
  if (!header) fail(404, "TEMPLATE_NOT_FOUND", `Template "${template}" was not found.`);
  if (!isTemplateHeader(header)) fail(422, "NOT_A_TEMPLATE", `App "${template}" is not a template.`);
  if (!isTemplateHostTenant()) {
    fail(403, "NOT_TEMPLATE_HOST", "Demos are published from the template host tenant (Tenant Manager → Template host).");
  }

  if (await loopar.appStatus(template) !== "installed") {
    const model = await loadInstaller(template);
    await model.install(false);
  }
  await addSiteDomain(domain, template);
  return template;
}
