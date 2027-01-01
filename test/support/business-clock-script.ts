/* A script that opens a site that is already there, and loads nothing else: it writes in the Company's zone too. */
import { getOrCreateTenantInstance, loopar, requestContext } from "loopar";

const [site, entity, iso] = process.argv.slice(2);
await getOrCreateTenantInstance(site);
await requestContext.run({ tenant: { name: site } } as any, async () => {
  await loopar.db.qx()(entity).insert({ name: "script", at: new Date(iso), day: new Date(iso) });
});
process.exit(0);
