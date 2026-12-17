import { Show } from "solid-js";
import { DynamicIcon } from "../icon";

/** An icon by name (lucide or simple-icons): drawn from its SVG, see DynamicIcon. */
export function BaseIcon(props: { icon?: string; class?: string }) {
  return (
    <Show when={props.icon}>
      <DynamicIcon icon={{ value: props.icon }} class={props.class} />
    </Show>
  );
}
