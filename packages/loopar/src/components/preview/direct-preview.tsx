import { Show } from "solid-js";
import { Entity } from "@loader";
import { __ } from "@global/i18n";

export function DirectPreview(props: { name: string; action: string }) {
  return <Entity name={props.name} action={props.action} />;
}

export default function MetaDirectPreview(props?) {
  const data = (): Record<string, any> => props.data || {};

  return (
    <Show
      when={data().entity_name && data().entity_action}
      fallback={<div class="text-center text-red-500">{__("Please provide a name and action")}</div>}
    >
      <DirectPreview name={data().entity_name} action={data().entity_action} />
    </Show>
  );
}

MetaDirectPreview.metaFields = () => {
  return [
    [
      {
        group: "model",
        elements: {
          entity_name: { element: INPUT },
          entity_action: { element: INPUT },
        },
      },
    ],
  ];
};
