import { For, Show } from "solid-js";
import MetaComponent from "@meta-component";

/** Renders the document structure one top-level element at a time (forms). */
export function StructureFields(props: { ctrl: any }) {
  return (
    <For each={props.ctrl.__STRUCTURE__}>
      {(el: any) => (
        <Show when={el.element && el.data && !el.data?.hidden}>
          <MetaComponent elements={[{ element: el.element, ...el }]} />
        </Show>
      )}
    </For>
  );
}
