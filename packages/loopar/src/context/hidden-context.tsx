import { useContext, createContext} from 'react';

export const HiddenContext = createContext<any>(false);
export const useHidden = () => useContext(HiddenContext);