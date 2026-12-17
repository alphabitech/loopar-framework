import { useContext, type Component } from 'solid-js';
import CookiesContext from './context';

/** Wraps a component so it receives `cookies` and `setCookie` props. */
export default function withCookies<P extends Record<string, any>>(ComposedComponent: Component<P>) {
  return (props: P) => {
    const manager: any = useContext(CookiesContext);
    return <ComposedComponent cookies={manager.getAll()} setCookie={manager.set.bind(manager)} {...props} />;
  };
}
