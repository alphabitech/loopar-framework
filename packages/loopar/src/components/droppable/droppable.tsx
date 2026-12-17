import { lazy, omit, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { Dynamic } from "@solidjs/web";
import { useHidden } from "@context/hidden-context";
import { useDesigner } from "@context/designer-context";
import { domProps } from "@@tools/dom-props";
import MetaComponent from "@meta-component";

// The designer's drop container: loaded only when designing. The designer
// provides it in its context; the lazy one covers other design contexts.
const LazyDesignDroppable = lazy(() => import("./droppable-design"));

/**
 * The container of an element's children (`elements`): a plain tag on a
 * page, a drop zone in the designer. `Component` is the tag ("div" by
 * default, "fragment" for none).
 */
export function Droppable(props: Record<string, any>) {
  const designer = useDesigner();
  const hidden = useHidden();

  const designing = () =>
    designer.designerMode && (designer.designerModeType != "preview" || designer.dragEnabled) && !hidden() && !fieldIsWritable(props);

  const tag = () => (designer.designerMode && hidden() ? "div" : props.Component || "div");
  const attrs = () => ({ ...domProps(props), class: props.class });

  const content = (): JSX.Element => (
    <>
      {props.children} <MetaComponent elements={props.elements} parentKey={props.node} />
    </>
  );

  return (
    <Show when={!designing()} fallback={<Dynamic component={designer.DesignDroppable ?? LazyDesignDroppable} {...props} />}>
      <Show when={tag() !== "fragment"} fallback={content()}>
        <Dynamic component={tag()} {...attrs()}>{content()}</Dynamic>
      </Show>
    </Show>
  );
}
