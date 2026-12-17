import { Show } from "solid-js";
import {Entity as EntityComponent} from "../loader.tsx"
import { __ } from "@global/i18n";
import { entityPicker } from "./base/entity-pickers.ts";

/** Embeds an entity's action (list, create, view…) inside a page. */
const Entity = (props?) => {
  const data = (): Record<string, any> => props.data || {};

  return (
    <Show
      when={data().name && data().action}
      fallback={
        <div class="text-sm text-muted-foreground">
          <p>{__("Name and Action are required")}</p>
          <p>{__("Name:")} {data().name}</p>
          <p>{__("Action:")} {data().action}</p>
        </div>
      }
    >
      <EntityComponent name={data().name} action={data().action}>
        {props.children}
      </EntityComponent>
    </Show>
  );
};

Entity.metaFields = () => {
  return [[
    {
      group: "General",
      elements: {
        name: entityPicker({ label: "Name", description: "Entity or page whose action is embedded." }, "all"),
        action: {
          element: INPUT,
          data: {
            label: "Action in Controller",
            description: "Action in Controller"
          }
        },
      }
    },
  ]];
};

export default Entity
