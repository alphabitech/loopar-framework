import { createEffect, createSignal, onCleanup, untrack } from "solid-js";
import loopar from "loopar";
import Emitter from "@services/emitter/emitter";
import { useDocument, useFieldEvent, useHandlers } from "@loopar/document";
import { useForm, FormLayout } from "@loopar/form";
import { setPrintDesignFields } from "@loopar/print/record";
import type definition from "../print-format-builder.def.ts";

const DESIGN_FIELD = "doc_structure";

/**
 * Print Format Builder: the fields of the entity being printed feed the
 * designer's pickers, and "Load entity" brings that entity's layout into
 * the design (replace or append).
 */
export default function PrintFormatBuilderForm() {
  const document = useDocument();
  const { getValue } = useForm<typeof definition>();
  const [entity, setEntity] = createSignal<string>(untrack(() => document.Document?.data?.for_entity || ""), { ownedWrite: true });

  useFieldEvent<typeof definition>("for_entity", "change", (e) => setEntity(e?.target?.value ?? e?.value ?? ""));

  createEffect(entity, (name) => {
    if (!name) {
      setPrintDesignFields(null, []);
      return;
    }
    let alive = true;
    loopar.call("Print Format Builder", "entityFields", { query: { entity: name }, freeze: false })
      .then((r) => alive && setPrintDesignFields(r?.entity || name, r?.fields || []))
      .catch(() => alive && setPrintDesignFields(name, []));
    return () => { alive = false; };
  });

  onCleanup(() => setPrintDesignFields(null, []));

  createEffect(entity, (name) => { document.ctrl?.setFieldDf("load_entity", "disabled", !name); });

  const loadEntity = async () => {
    const name = entity();
    if (!name) return loopar.notify("Pick the entity to print first.", "warning");

    const r = await loopar.call("Print Format Builder", "entityLayout", { query: { entity: name } });
    const elements = r?.elements || [];
    if (!elements.length) return loopar.notify(`${name} has nothing printable to load.`, "warning");

    const load = (mode: string) => Emitter.emit("designer:load", { field: DESIGN_FIELD, elements, mode });

    const current = loopar.utils.JSONparse(getValue(DESIGN_FIELD), []) || [];
    if (!current.length) return load("replace");

    loopar.dialog({
      type: "confirm",
      title: `Load ${name}`,
      content: `The design already has elements. Replace them with the layout of ${name}, or add it at the end? (Undo brings the current design back.)`,
      buttons: [
        { name: "replace", text: "Replace", variant: "secondary", dismiss: true, onClick: () => load("replace") },
        { name: "append", text: "Add at the end", variant: "secondary", dismiss: true, onClick: () => load("append") },
        { name: "cancel", text: "Cancel", variant: "ghost", dismiss: true, onClick: () => {} },
      ],
    });
  };

  useHandlers({ loadEntity });

  return <FormLayout />;
}
