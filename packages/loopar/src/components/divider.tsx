import { omit, Show } from "solid-js";

export default function Divider(props?) {
  return (
    <li {...omit(props, "class", "icon", "label")} class={`log-divider ${props.class || ""}`}>
      <span>
        <Show when={props.icon}><i class={props.icon} /></Show>
        <Show when={props.label}><strong>{props.label}</strong></Show>
      </span>
    </li>
  );
}
