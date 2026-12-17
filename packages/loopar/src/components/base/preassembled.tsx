import { createContext, createEffect, createUniqueId, omit, Show, useContext } from "solid-js";
import { useComponentDefaults } from "./ComponentDefaults";
import { Droppable } from "@droppable";
import { domProps } from "@@tools/dom-props";
import { useDesigner } from "@context/designer-context";

const PreassembledContext = createContext<any>({
  props: {},
  elements: [],
});

export const usePreassembledContext = () => useContext(PreassembledContext);

/**
 * A block made of default children (a text block's heading + paragraph): an
 * empty one gets them while designing, as real elements the author edits.
 */
export const PreassembledContextProvider = (props?) => {
  const defaults = useComponentDefaults(props);
  const designer = useDesigner();
  const id = createUniqueId();

  createEffect(
    () => ({ designing: designer.designerMode, empty: !props.elements || props.elements.length === 0 }),
    ({ designing, empty }) => {
      if (!designing || !empty) return;
      let counter = 0;
      const prepareElements = (elements?) => elements.map(el => {
        counter++;
        el.data ??= {};
        el.node ??= id + counter;
        if (el.elements?.length > 0) el.elements = prepareElements(el.elements);
        return el;
      });
      defaults.setElements(prepareElements(props.defaultElements || []), null, false);
    },
  );

  return (
    <PreassembledContext value={{ props }}>
      {props.children}
    </PreassembledContext>
  );
};

export default function Preassembled(props?) {
  const rest = () => omit(props, "children", "desacopled", "notDroppable", "defaultElements");
  return (
    <Show
      when={props.desacopled}
      fallback={
        <Show when={props.notDroppable} fallback={<Droppable {...rest()}>{props.children}</Droppable>}>
          <div {...domProps(rest())}>{props.children}</div>
        </Show>
      }
    >
      <Show when={props.notDroppable} fallback={<Droppable {...rest()} />}>
        <div {...domProps(rest())} />
      </Show>
      {props.children}
    </Show>
  );
}
