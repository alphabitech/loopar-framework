import { omit, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { Dynamic } from "@solidjs/web";
import { useDocument } from "./document-context";
import { ViewOptionsScope } from "./view-options";
import { pickViewOptions } from "../controller/view-options";

/**
 * Makes a layout component out of a body: `<ListLayout columns gridTemplate>{extra}</ListLayout>`.
 * The body gets `ctrl` and `children`; every other prop is a view option scoped to this subtree.
 * `defaults` are the layout's own baseline, below everything else (entry, config, hooks, props).
 */
export function defineLayout(name?: string, Body?: (props: { ctrl: any; children?: JSX.Element }) => JSX.Element, defaults?: Record<string, any>) {
  function Layout(props: Record<string, any>) {
    const doc = useDocument();
    const options = () => pickViewOptions(omit(props, "children"));

    return (
      <Show when={doc.ctrl} fallback={props.children ?? null /* standalone view */}>
        <ViewOptionsScope defaults={defaults} options={options()}>
          <Dynamic component={Body} ctrl={doc.ctrl}>{props.children}</Dynamic>
        </ViewOptionsScope>
      </Show>
    );
  }
  (Layout as any).displayName = name;
  return Layout;
}
