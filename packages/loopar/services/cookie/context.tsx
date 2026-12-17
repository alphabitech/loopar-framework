import { createContext } from 'solid-js';

/** The cookie manager of the tree: the client one, or the request's on the server. */
const CookiesContext = createContext<any>({});

export default CookiesContext;
