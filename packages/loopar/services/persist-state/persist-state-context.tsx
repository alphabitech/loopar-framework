import { createContext } from 'solid-js';

/** The persist-state store of the tree (null: no provider, state stays local). */
const PersistStateContext = createContext<any>(null);

export default PersistStateContext;
