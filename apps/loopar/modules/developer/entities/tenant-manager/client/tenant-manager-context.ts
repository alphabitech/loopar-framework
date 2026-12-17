import { createContext } from "solid-js";

/*
 * Shared by the Tenant Manager list and its DragToggle. Apart from both so they
 * do not import each other: that cycle made any HMR update re-run the pair
 * and create a new context the mounted provider no longer fed.
 *
 * Value: { updateRows: () => string[], setUpdateRows, migrations: () => Record<tenant, job>, follow }.
 */
export const TenantManagerListContext = createContext<any>(null);
