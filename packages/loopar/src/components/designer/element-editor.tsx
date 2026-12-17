import { createSignal, For, Show, untrack, useContext } from "solid-js";
import type { JSX } from "@solidjs/web";
import { __META_COMPONENTS__ } from "@loopar/components-loader";
import loopar from "loopar";
import { elementsDict } from "@global/element-definition";
import { MetaComponent } from "@@meta/meta-component";
import { Separator } from "@cn/components/ui/separator";
import { Input } from "@cn/components/ui/input";
import { ChevronDown, ChevronRight } from "@@tools/icons";
import { getMetaFields } from "@@tools/meta-fields";
import { DesignerContext, useDesigner } from "@context/designer-context";
import { FormWrapper } from "@form-provider";
import { isEqual } from "es-toolkit/predicate";
import { __ } from "@global/i18n";
import { ElementLanguages } from "./element-languages";
import { useDocument } from "@loopar/document";
import { getNodeKey } from "@global/prune-doc-structure";
import { BaseFormContext } from "@form-context";
import { ElementEditorContext } from "@context/element-editor-context";
import { evaluateCondition } from "@global/condition";

/**
 * The editor's fields are named `elementKey + prop`; conditions and pickers
 * written against sibling props (`parent: "options"`, `display_on`) read the
 * same values without the prefix. Control and registration stay prefixed.
 */
function UnprefixedValues(props: { prefix: string; children?: JSX.Element }) {
  const ctx = useContext(BaseFormContext);
  // A view over the form's values: each read goes to the prefixed field, so a
  // reader tracks only the field it reads (not every field of the editor).
  const unprefixed = (key: string) => (key.startsWith(props.prefix) ? key.slice(props.prefix.length) : key);
  const values = ctx && new Proxy({} as Record<string, any>, {
    get: (_, key) => {
      if (typeof key !== "string") return undefined;
      const all = ctx.values || {};
      const prefixed = props.prefix + key;
      return prefixed in all ? all[prefixed] : all[key];
    },
    has: (_, key) => typeof key === "string" && (props.prefix + key in (ctx.values || {}) || key in (ctx.values || {})),
    ownKeys: () => [...new Set(Object.keys(ctx.values || {}).map(unprefixed))],
    getOwnPropertyDescriptor: (_, key) => ({ enumerable: true, configurable: true, value: typeof key === "string" ? values[key] : undefined }),
  });
  const scoped = ctx && Object.create(ctx, { values: { get: () => values } });
  return <BaseFormContext value={scoped}>{props.children}</BaseFormContext>;
}

/** Hidden (never unmounted, its value is kept) while `displayOn` is false. */
function EditorField(props: { displayOn?: string; class?: string; children?: JSX.Element }) {
  const form = useContext(BaseFormContext);
  const visible = () => !props.displayOn || evaluateCondition(props.displayOn, form?.values || {});
  return <div class={visible() ? props.class || "" : "hidden"}>{props.children}</div>;
}

function mergeGroups(...arrays) {
  const groupMap = new Map<any, any>();
  const flattenedArrays = arrays.flat();

  flattenedArrays.forEach(group => {
    const groupName = group.group;

    if (!groupMap.has(groupName)) {
      groupMap.set(groupName, { ...group, elements: { ...group.elements } });
    } else {
      const existingGroup = groupMap.get(groupName);
      const mergedElements = {
        ...existingGroup.elements,
        ...group.elements,
      };
      groupMap.set(groupName, { ...existingGroup, elements: mergedElements });
    }
  });
  
  const allElements = new Set<any>();

  flattenedArrays.forEach(group => {
    Object.keys(group.elements).forEach(elementKey => {
      if (allElements.has(elementKey)) {
        groupMap.forEach((mappedGroup, groupName) => {
          if (groupName !== group.group && mappedGroup.elements[elementKey]) {
            delete mappedGroup.elements[elementKey];
          }
        });
      } else {
        allElements.add(elementKey);
      }
    });
  });

  return Array.from(groupMap.values());
}

// Elements whose value can't sensibly have a default (secrets, child tables,
// structure, uploads, identity).
const NO_DEFAULT_VALUE = new Set(["designer", "password", "form_table", "id", "file_input", "image_input", "metadata", "tailwind", "slot"]);
const DEFAULT_VALUE_DROPPED_KEYS = new Set([
  "readonly", "formula", "virtual", "fetch_if_empty", "disabled", "hidden", "display_on", "required", "required_on", "unique",
  "write_policy", "write_roles", "protected_change", "default_value", "value", "description",
  "in_list_view", "list_order", "searchable", "print_hide", "translatable", "internal", "required_on_website",
]);

const ACTIVE_SECTION_KEY = "element-editor-active-section";
const NONE = "__none__";

const readActiveSection = () => {
  try {
    return localStorage.getItem(ACTIVE_SECTION_KEY);
  } catch (e) {
    return null;
  }
};

/**
 * Properties of the selected element: its meta fields by group, as a form
 * whose changes go straight to the element (the designer's store).
 * Mounted per selection (the sidebar keys it on the element).
 */
export function ElementEditor() {
  const designer = useDesigner();
  // Fields scoped to some document types (data.contexts) show only there.
  const document = useDocument();
  const element = untrack(() => designer.updatingElement);

  return (
    <Show when={element}>
      {/* An undo/redo of this element remounts the form with its new data. */}
      <For each={[`${getNodeKey(element)}${designer.updatingElement?.__version__ ?? ""}`]}>{() => (
        <EditorBody element={untrack(() => designer.updatingElement) || element} documentType={document.entity} />
      )}</For>
    </Show>
  );
}

function EditorBody(props: { element: any; documentType: string }) {
  const designer = useDesigner();
  const updatingElement = props.element;
  const elementName = updatingElement.element;
  // Root → selected chain; ancestors are clickable to select the container.
  const elementPath = designer.getElementPath ? designer.getElementPath(getNodeKey(updatingElement)) : [];
  const data = { ...updatingElement.data };
  const elementKey = updatingElement.node ?? data.key;
  const Element: Record<string, any> = __META_COMPONENTS__[elementName]?.default || {};
  if (typeof data.options === "object") data.options = JSON.stringify(data.options);
  const dontHaveMetaElements: string[] = Element.dontHaveMetaElements || [];

  const metaFields = mergeGroups(getMetaFields(updatingElement), ...((Element.metaFields && Element.metaFields()) || []))
    .filter(({ elements }: Record<string, any>) => Object.keys(elements || {}).length > 0);

  const metaFieldsData = metaFields.map(({ group, elements: allElements }: Record<string, any>) => {
    const elements = Object.fromEntries(Object.entries(allElements).filter(([, p]: [string, any]) =>
      !Array.isArray(p?.data?.contexts) || p.data.contexts.includes(props.documentType)
    ));
    if (group === "form" && elementsDict[elementName]?.def?.isWritable && !NO_DEFAULT_VALUE.has(elementName)) {
      elements["divider_default"] = () => <Separator class="my-3" />;
      // The default is edited with the field's own element, but as a plain
      // editable input: none of the field's behavior flags (read-only,
      // formula, conditions, write policy…) may lock or hide it here.
      const presentation = Object.fromEntries(Object.entries(data).filter(([key]) => !DEFAULT_VALUE_DROPPED_KEYS.has(key)));
      elements["default_value"] = {
        element: elementName,
        key: elementKey + "_default",
        data: { ...presentation, label: "Default", description: "Value a new record starts with." },
      };
    }
    return { group, elements };
  });

  const formFields: Record<string, any> = {};
  metaFieldsData.forEach(({ elements }: Record<string, any>) => {
    Object.entries(elements).forEach(([field, p]: [string, any]) => {
      if (dontHaveMetaElements.includes(field) || !p?.element) return;
      // Same "missing" semantics as applyMetaDefaults (@@tools/meta-defaults):
      // only undefined/null/"" fall back to the default, so explicit falsy
      // values (false, 0) set by the user are not overwritten in the form.
      const value = data[field];
      formFields[elementKey + field] = value === undefined || value === null || value === "" ? p?.data?.default_value : value;
    });
  });

  let prevData = formFields;
  const saveData = (values?: Record<string, any>) => {
    if (!prevData || isEqual(prevData, values)) return;
    prevData = { ...values };
    // Drop only truly empty values; false/0 are legitimate user values.
    const clean = Object.fromEntries(
      Object.entries(values || {})
        .map(([key, value]) => [key.replace(elementKey, ""), value])
        .filter(([, value]) => value !== undefined && value !== null && value !== ""),
    );
    clean.value = data.value;
    designer.updateElement(elementKey, clean, false, true);
  };

  const [search, setSearch] = createSignal("", { ownedWrite: true });
  const [activeSection, setActiveSection] = createSignal(readActiveSection(), { ownedWrite: true });
  const query = () => search().trim().toLowerCase();

  const toggleGroup = (group: string) => {
    setActiveSection((prev) => {
      const next = prev === group ? NONE : group;
      try { localStorage.setItem(ACTIVE_SECTION_KEY, next); } catch {}
      return next;
    });
  };

  const groupNames = metaFieldsData.map((g) => g.group);
  const openGroup = () => (activeSection() === NONE ? null : groupNames.includes(activeSection()) ? activeSection() : groupNames[0]);

  const fieldMatches = (field: string, p: any) => {
    if (!query()) return true;
    const label = String(p?.data?.label || "");
    return field.replaceAll("_", " ").toLowerCase().includes(query()) || label.toLowerCase().includes(query());
  };

  const editorContext = {
    get metaTree() { return designer.metaTree; },
    elementKey,
    element: elementName,
  };

  return (
    <ElementEditorContext value={editorContext}>
      <DesignerContext value={{}}>
        <FormWrapper __DATA__={formFields} onChange={saveData}>
          <UnprefixedValues prefix={elementKey}>
            <div class="flex flex-col">
              <div class="sticky top-0 z-10 bg-background p-2 pb-1 dark:bg-background-dark">
                <div class="flex min-w-0 items-baseline gap-2 px-1 pb-1.5">
                  <span class="truncate text-sm font-semibold">{loopar.utils.Capitalize(elementName)}</span>
                  <span class="truncate text-xs text-muted-foreground">{elementKey}</span>
                  <span class="ml-auto shrink-0">
                    <ElementLanguages elementKey={elementKey} element={elementName} data={updatingElement.data} />
                  </span>
                </div>
                <Show when={elementPath.length > 1}>
                  <nav aria-label={__("Element path")} class="flex flex-wrap items-center gap-y-0.5 px-1 pb-1.5 text-xs text-muted-foreground">
                    <For each={elementPath}>{(step, i) => {
                      const last = () => i() === elementPath.length - 1;
                      const label = loopar.utils.Capitalize(String(step.element || "").replaceAll("_", " "));
                      return (
                        <span class="flex items-center">
                          <Show when={i() > 0}><ChevronRight class="mx-0.5 h-3 w-3 shrink-0 opacity-60" /></Show>
                          <Show
                            when={!last()}
                            fallback={<span class="font-medium text-foreground">{label}</span>}
                          >
                            <button type="button" class="rounded px-0.5 transition-colors hover:bg-muted hover:text-foreground" onClick={() => designer.handleEditElement(step.key)}>
                              {label}
                            </button>
                          </Show>
                        </span>
                      );
                    }}</For>
                  </nav>
                </Show>
                <Input type="search" placeholder={__("Search properties...")} value={search()} onInput={(e) => setSearch(e.currentTarget.value)} />
              </div>
              <For each={metaFieldsData}>{({ group, elements }) => {
                const fields = Object.entries(elements).filter(([field]) => !dontHaveMetaElements.includes(field));
                const matches = () => (query() ? fields.filter(([field, p]: [string, any]) => p?.element && fieldMatches(field, p)).length : fields.length);
                const isCollapsed = () => !query() && openGroup() !== group;

                return (
                  <div class={query() && matches() === 0 ? "hidden" : "pb-2"}>
                    <div class="sticky top-[78px] z-[5] bg-background px-1 pb-1 dark:bg-background-dark">
                      <button
                        type="button"
                        class="flex w-full items-center justify-between rounded-md bg-secondary px-3 py-2 text-left transition-colors hover:bg-muted"
                        onClick={() => toggleGroup(group)}
                      >
                        <span class="text-sm font-semibold uppercase tracking-wider">{loopar.utils.Capitalize(group)}</span>
                        <ChevronDown class={`h-4 w-4 text-muted-foreground transition-transform ${isCollapsed() ? "-rotate-90" : ""}`} />
                      </button>
                    </div>
                    <div class={`flex-col pl-2 ${isCollapsed() ? "hidden" : "flex"}`}>
                      <div class="flex w-full flex-col gap-4 border-l-3 border-secondary p-2 pt-3">
                        <For each={fields}>{([field, p]: [string, any]) => (
                          <Show
                            when={p?.element}
                            fallback={<div class={query() ? "hidden" : ""}>{typeof p === "function" ? p() : p}</div>}
                          >
                            <EditorField displayOn={p.data?.display_on} class={query() && !fieldMatches(field, p) ? "hidden" : ""}>
                              <MetaComponent
                                component={p.element}
                                render={(Component) => (
                                  <Component
                                    data={{
                                      ...p.data,
                                      name: elementKey + field,
                                      label: p.data?.label || loopar.utils.Capitalize(field.replaceAll("_", " ")),
                                    }}
                                  />
                                )}
                              />
                            </EditorField>
                          </Show>
                        )}</For>
                      </div>
                    </div>
                  </div>
                );
              }}</For>
            </div>
          </UnprefixedValues>
        </FormWrapper>
      </DesignerContext>
    </ElementEditorContext>
  );
}
