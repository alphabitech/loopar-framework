/** Runtime meta of one field (see controller/field-store.ts), as an accessor. */
export function useFieldMeta(fields?: () => any, name?: () => string | undefined) {
  return () => {
    const store = fields?.();
    const field = name?.();
    return store && field ? store.getFieldMeta(field) : undefined;
  };
}
