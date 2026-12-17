import { createContext, createSignal, onSettled, useContext, type Accessor } from "solid-js";
import type { JSX } from "@solidjs/web";
import loopar from "loopar";

/**
 * The record being printed, for print elements (doc_field, doc_table,
 * letterhead…) placed anywhere in a format:
 *
 *   { Document, data, fields: Map<name, structure node>, letterhead }
 *
 * Provided by <PrintLayout>. Outside a print (the designer) there is no
 * record: print elements render a design placeholder instead.
 */
const PrintRecordContext = createContext<any>(null);

export function PrintRecordProvider(props: { value: any; children?: JSX.Element }) {
  return <PrintRecordContext value={props.value}>{props.children}</PrintRecordContext>;
}

export const usePrintRecord = () => useContext(PrintRecordContext);

/** name → structure node (element + data + __META__) of a doc_structure. */
export function indexFields(structure = []) {
  const map = new Map<any, any>();
  const walk = (nodes?) => (nodes || []).forEach((node) => {
    if (node?.data?.name && node.element) map.set(node.data.name, node);
    walk(node?.elements);
  });
  walk(structure);
  return map;
}

/* letterhead */
const letterheadCache = new Map<any, any>();
const letterheadRequests = new Map<any, any>();

function fetchLetterhead(key?, name?) {
  if (!letterheadRequests.has(key)) {
    letterheadRequests.set(key,
      loopar.call("Letterhead", "current", { query: name ? { name } : {}, freeze: false })
        .then((r) => r?.letterhead || null)
        .catch(() => null)
        .then((lh) => { letterheadCache.set(key, lh); return lh; })
    );
  }
  return letterheadRequests.get(key);
}

/** The letterhead (an accessor): the print's own, else the current one (fetched once per name). */
export function useLetterhead(name: string | null = null): Accessor<any> {
  const record = usePrintRecord();
  const fromPrint = record ? record.letterhead ?? null : undefined;
  const key = name || "__default__";
  const [fetched, setFetched] = createSignal<any>(letterheadCache.get(key));

  onSettled(() => {
    if (fromPrint !== undefined || letterheadCache.has(key)) return;
    let alive = true;
    fetchLetterhead(key, name).then((lh) => alive && setFetched(() => lh));
    return () => { alive = false; };
  });

  return () => (fromPrint !== undefined ? fromPrint : fetched());
}

/* design store */
let design = { entity: null, fields: [] };
const [designVersion, setDesignVersion] = createSignal(0, { ownedWrite: true });

export function setPrintDesignFields(entity?, fields = []) {
  design = { entity, fields: Array.isArray(fields) ? fields : [] };
  setDesignVersion((v) => v + 1);
}

/** The fields of the entity whose print format is being designed (an accessor). */
export const usePrintDesign = () => () => { designVersion(); return design; };
export const getPrintDesign = () => design;

/**
 * Select options ("name:Label" per line) for a print element's field picker.
 * `tables`: true → child tables only, false → plain fields only.
 * Always multi-line so the select treats them as inline options.
 */
export function printDesignFieldOptions({ tables = false }: Record<string, any> = {}) {
  const lines = design.fields
    .filter((f) => !!f.table === tables)
    .map((f) => `${f.name}:${f.label}`);
  return ["", ...lines].join("\n");
}
