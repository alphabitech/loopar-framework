import { useContext, createContext } from 'solid-js';

/** Whether an ancestor element is hidden or disabled: an accessor (DesignElement provides it). */
export const HiddenContext = createContext<boolean | (() => boolean)>(false);

/** Reads the context as an accessor, whatever form the provider gave. */
export const useHidden = (): (() => boolean) => {
  const value = useContext(HiddenContext);
  return () => !!(typeof value === "function" ? value() : value);
};
