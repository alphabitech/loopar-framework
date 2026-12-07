/**
 * Standard library refinements for Loopar's code. Types only.
 *
 * `includes` takes any value: a list of element constants (`[CHECKBOX,
 * SWITCH]`, literal types in globals.d.ts) is asked whether it holds a field's
 * element, a plain string. At runtime that is exactly what includes() does.
 */
interface Array<T> {
  includes(searchElement: unknown, fromIndex?: number): boolean;
}

interface ReadonlyArray<T> {
  includes(searchElement: unknown, fromIndex?: number): boolean;
}
