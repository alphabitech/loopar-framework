import { createSignal, useContext, type Accessor } from 'solid-js';
import CookiesContext from './context';

/**
 * A cookie as a signal: `[value, setValue]`. `value` is an accessor; the
 * setter writes the cookie and updates the signal (the updater form receives
 * the current value).
 */
export default function useCookies(name?: string): [Accessor<any>, (next: any) => void] {
  const manager: any = useContext(CookiesContext);

  if (!manager) {
    throw new Error('Missing <CookiesProvider>');
  }

  const [value, setValue] = createSignal<any>(name ? manager.get(name) : manager.getAll());

  const setCookie = (newValue: any) => {
    const resolvedValue = typeof newValue === 'function' ? newValue(value()) : newValue;
    if (name) manager.set(name, resolvedValue);
    else manager.set(resolvedValue);
    setValue(() => resolvedValue);
  };

  return [value, setCookie];
}
