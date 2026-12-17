import { useContext, createContext } from 'solid-js';
import type { JSX } from '@solidjs/web';

export const RowContext = createContext<{ gap: number; colPadding: string }>({
  gap: 1,
  colPadding: "p-0",
});

export const RowContextProvider = (props: { gap: number; colPadding: string; children?: JSX.Element }) => (
  <RowContext value={{ get gap() { return props.gap; }, get colPadding() { return props.colPadding; } }}>
    {props.children}
  </RowContext>
);

export const useRowContext = () => useContext(RowContext);
