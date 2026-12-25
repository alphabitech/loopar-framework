import { createContext, useContext } from 'react';

/**
 * False inside a tab that stays mounted (`keep_mounted`) while another one is
 * shown: what lives outside its box — fixed panels, window shortcuts — has to
 * step aside.
 */
export const TabActiveContext = createContext(true);
export const useTabActive = () => useContext(TabActiveContext);
