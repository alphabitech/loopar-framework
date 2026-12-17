import { useContext, createContext } from 'solid-js';

export const HiddenContext = createContext<any>(false);
export const useHidden = () => useContext(HiddenContext);
