import { Errored, For, Loading, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { useMetaModule } from "@loopar/components-loader";
import { useDesigner } from "@context/designer-context";
import { DesignElement } from "./src/DesignElement.tsx";
import { Meta } from "./src/Meta.tsx";
import { getNodeKey } from "@global/prune-doc-structure";
import { elementsDict as baseElementsDict } from "@global/element-definition";

/** Already-rendered JSX passed among the elements (a DOM node, a list, a lazy child). */
const isRendered = (value: unknown) =>
  (typeof Node !== "undefined" && value instanceof Node) || Array.isArray(value) || typeof value === "function";

/**
 * Renders a list of doc_structure elements. Each element has its own
 * boundary: the server waits for its module, hydration keeps its server HTML
 * until it loads, client renders fill it in when ready; an element that
 * fails is left out instead of taking the page down.
 */
export default function MetaComponentBase(props: { elements?: any[]; parent?: any; class?: string; parentKey?: any }) {
  const designer = useDesigner();

  const keyOf = (meta: any) => {
    if (isRendered(meta)) return meta;
    const nodeKey = getNodeKey(meta);
    return nodeKey != null && String(nodeKey).length > 0
      ? `${String(nodeKey)}${designer.designerMode ? "-d" : ""}`
      : meta;
  };

  return (
    <For each={props.elements || []} keyed={keyOf}>
      {(meta) => (
        <Show when={!isRendered(meta())} fallback={meta() as JSX.Element}>
          <Errored fallback={(err) => { const e: any = typeof err === "function" ? err() : err; console.error("[MetaComponent]", meta()?.element, e?.message ?? e, e?.stack?.slice(0, 1200)); return null; }}>
            <Loading fallback={null}>
              <Meta meta={meta()} parent={props.parent} class={props.class} parentKey={props.parentKey} />
            </Loading>
          </Errored>
        </Show>
      )}
    </For>
  );
}

/**
 * One element by name, outside a doc_structure: `render(Comp)` draws it with
 * the module once loaded (in the designer, inside its DesignElement).
 */
export const MetaComponent = (props: Record<string, any>) => (
  <Loading fallback={null}>
    <MetaComponentLoaded {...props} />
  </Loading>
);

function MetaComponentLoaded(props: Record<string, any>) {
  const designer = useDesigner();
  const component = () => props.component || "div";
  const def = (): Record<string, any> => baseElementsDict[component()]?.def || {};

  const metaModule = useMetaModule(component, () => designer.designerMode || def().designerOnly !== true);
  const Comp = () => {
    const m = metaModule();
    return m?.default || m;
  };

  return (
    <Show when={Comp()}>
      <Show when={designer.designerMode} fallback={props.render?.(Comp())}>
        <DesignElement Comp={Comp()} element={{ ...props, element: component() }} />
      </Show>
    </Show>
  );
}
