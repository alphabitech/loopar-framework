import { createSignal, For, Match, Show, Switch } from "solid-js";
import { useBaseInput } from "@base-input";
import { utils } from "@global";
import { structure } from "./particles/particles-structure.ts";
import { titleize } from "inflection";

const labelClass = "text-sm font-semibold text-primary/80 gap-1";

function InputField(props: { path: string; label: string; config: Record<string, any>; value: any; onChange: (path: string, value: any) => void }) {
  const value = () => props.value ?? props.config.value;
  const label = titleize(props.label);
  const change = (e) => {
    const t = e.currentTarget;
    props.onChange(props.path, props.config.type === "checkbox" ? t.checked : props.config.type === "slide" ? Number(t.value) : t.value);
  };

  return (
    <Switch>
      <Match when={props.config.type === "input"}>
        <label class={`flex flex-col ${labelClass}`}>{label}:
          <input class="w-full" type={props.config.format || "text"} value={value() || ""} onChange={change} />
        </label>
      </Match>
      <Match when={props.config.type === "checkbox"}>
        <label class={`flex flex-row ${labelClass}`}>
          {label}:{" "}
          <input type="checkbox" checked={value() || false} onChange={change} />
        </label>
      </Match>
      <Match when={props.config.type === "slide"}>
        <label class={`flex flex-col ${labelClass}`}>
          <span class="flex flex-row">{label}: {value()}</span>
          <input
            class="w-full"
            type="range"
            min={props.config.range[0]}
            max={props.config.range[1]}
            step={props.config.range[1] / (props.config.steps || 100)}
            value={value()}
            onInput={change}
          />
        </label>
      </Match>
      <Match when={props.config.type === "select"}>
        <label class={`flex flex-col ${labelClass}`}>
          {label}:{" "}
          <select value={value()} onChange={change}>
            <For each={props.config.options}>{(option) => <option value={option} class="bg-card">{option}</option>}</For>
          </select>
        </label>
      </Match>
    </Switch>
  );
}

function RecursiveForm(props: { structure: Record<string, any>; data: Record<string, any>; parentPath?: string; onChange: (path: string, value: any) => void }) {
  const [visible, setVisible] = createSignal<Record<string, boolean>>({}, { ownedWrite: true });
  const toggle = (e, key: string) => {
    e.preventDefault();
    e.stopPropagation();
    setVisible((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div class="border border-border px-4 py-2" style={{ "margin-left": props.parentPath ? "5px" : "0px", "padding-left": "5px" }}>
      <For each={Object.entries(props.structure)}>{([key, value]) => {
        const path = props.parentPath ? `${props.parentPath}.${key}` : key;
        const isField = value && typeof value === "object" && "type" in value && typeof value.type === "string";
        return (
          <Show
            when={!isField}
            fallback={<InputField label={key} path={path} config={value} value={(props.data || {})[path]} onChange={props.onChange} />}
          >
            <Show when={value && typeof value === "object"}>
              <fieldset style={{ margin: "0", padding: "0" }}>
                <legend class="pt-1 font-bold" onClick={(e) => toggle(e, path)}>
                  <span class={visible()[path] ? "text-primary/90" : "text-primary/50"}>{visible()[path] ? "▼ " : "▶ "}</span>
                  <span class="text-primary/80">{titleize(key)}</span>
                </legend>
                <Show when={visible()[path]}>
                  <RecursiveForm structure={value} data={props.data} parentPath={path} onChange={props.onChange} />
                </Show>
              </fieldset>
            </Show>
          </Show>
        );
      }}</For>
    </div>
  );
}

/** The particles background's settings, as a tree of fields stored in one JSON value. */
export default function ParticlesDynamicForm(props?) {
  const { renderInput } = useBaseInput(props);

  return renderInput((field) => {
    const data = () => utils.JSONparse(field.value, {});
    const change = (path: string, value: any) => {
      const next = { ...data(), [path]: value };
      field.onChange({ target: { value: JSON.stringify(next) } });
    };

    return (
      <div>
        <RecursiveForm structure={structure} data={data()} onChange={change} />
      </div>
    );
  });
}
