/* Another process of the same site: it saves records while the test saves its own. */
import { getOrCreateTenantInstance, loopar, requestContext } from "loopar";

const [site, entity, prefix, count] = process.argv.slice(2);
await getOrCreateTenantInstance(site);
await requestContext.run({ tenant: { name: site } } as any, async () => {
  console.log("ready");
  await new Promise((go) => process.stdin.once("data", go));
  const failed: string[] = [];
  for (let i = 0; i < Number(count); i++) {
    try {
      await (await loopar.newDocument(entity, { name: `${prefix}-${i}`, lines: [{ note: "a" }, { note: "b" }] })).save();
    } catch (e: any) { failed.push(e.message); }
  }
  console.log(JSON.stringify({ failed }));
});
// The history is written after each save, on its own.
await new Promise((r) => setTimeout(r, 1000));
process.exit(0);
