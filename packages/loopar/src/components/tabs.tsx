import { createEffect, createMemo, createUniqueId, For, Show, untrack } from "solid-js";
import type { JSX } from "@solidjs/web";
import elementManage from "@@tools/element-manage";
import { Tabs as BaseTabs, TabsContent, TabsList, TabsTrigger } from "@cn/components/ui/tabs";
import { useDesigner } from "@context/designer-context";
import { usePersist } from "@services/persist-state";
import { Droppable } from "@droppable";
import { Trash2Icon, PlusIcon } from "@@tools/icons";
import { Button } from "@cn/components/ui/button";
import { getNodeKey } from "@global/prune-doc-structure";
import { rootProps } from "./base/root-props.ts";
import { cn } from "@cn/lib/utils";
import { useComponentDefaults } from "./base/ComponentDefaults.tsx";

/** A tab given in code (`<MetaTabs tabs={[...]}>`) instead of metadata. */
export type CodeTab = { name: string; label: JSX.Element; content: () => JSX.Element };

type TabEntry = {
  element: "tab";
  type: "code" | "dynamic.component";
  node: string;
  data: Record<string, any>;
  elements?: any[];
  content?: () => JSX.Element;
};

const TabContent = (props: { element: TabEntry }) => (
  <Show when={props.element.type === "dynamic.component"} fallback={props.element.content?.()}>
    <Droppable Component="fragment" {...props.element} />
  </Show>
);

function TabFn(props: {
  id: string;
  data: Record<string, any>;
  elementsDict: TabEntry[];
  asChild?: boolean;
  canCustomize?: boolean;
  setElements: (elements: any[], callback?: () => void) => void;
  tabsClass?: string;
}) {
  const designer = useDesigner();
  const vertical = () => props.data?.orientation === "vertical";
  const underline = () => props.data?.variant === "underline";
  const getIdentifier = (id?) => `${id}${designer.designerMode ? "-designer" : ""}`;
  const getKey = (tab: Partial<TabEntry> = {}) => {
    const tabData: Record<string, any> = tab.data || {};
    return getIdentifier(tab.node || tabData.key || tabData.id || tabData.name);
  };

  const [currentTab, setCurrentTab] = usePersist(() => getIdentifier(props.id), untrack(() => getKey(props.elementsDict[0])));

  const exists = (key?) => props.elementsDict.some((element) => getKey(element) === key);

  const addTab = () => {
    const name = `tab_${elementManage.uuid()}`;
    const label = `Tab ${props.elementsDict.length + 1}`;
    props.setElements(
      [{ element: "tab", node: name, data: { name, id: name, label, droppable: true, draggable: false } }],
      () => setCurrentTab(name),
    );
  };

  // A designer tab set starts with one tab; a removed tab hands over to the first.
  createEffect(
    () => ({ count: props.elementsDict.length, current: currentTab(), designing: designer.designerMode }),
    ({ count, current, designing }) => untrack(() => {
      if (count === 0) {
        if (!props.asChild && designing) addTab();
        return;
      }
      if (!exists(current)) setCurrentTab(getKey(props.elementsDict[0]));
    }),
  );

  const customizable = () => (props.canCustomize ?? true) && designer.designerMode;

  return (
    <BaseTabs
      value={currentTab()}
      // Keyboard (arrows/Home/End) and assistive tech change tabs through the tab list.
      onChange={setCurrentTab}
      orientation={vertical() ? "vertical" : "horizontal"}
      class={cn("w-full", vertical() && "flex flex-col gap-4 md:flex-row")}
    >
      <div class={cn("flex items-center justify-between overflow-x-auto overflow-y-hidden", vertical() && "md:items-start md:overflow-visible")}>
        <TabsList class={cn(
          "no-drag inline-flex items-center gap-1 bg-transparent",
          vertical() && "md:h-auto md:flex-col md:items-stretch",
          underline() && "rounded-none border-b p-0",
          props.tabsClass
        )}>
          {/* Keyed by node: the entries are rebuilt on every change of the set, the tabs are the same. */}
          <For each={props.elementsDict} keyed={(t) => t.node}>{(tab) => {
            const tabKey = () => getKey(tab());
            const editKey = () => tab().node || tab().data?.key;
            return (
              <TabsTrigger
                value={tabKey()}
                class={cn(
                  "flex items-center gap-2 !min-h-[44px] !px-4",
                  vertical() && "md:justify-start",
                  underline() && "rounded-none border-b-2 border-transparent data-[selected]:border-primary data-[selected]:shadow-none"
                )}
                onMouseDown={(e) => {
                  if (!designer.designerMode) return;
                  // Designer: select the tab and open its properties without starting a drag.
                  e.preventDefault();
                  e.stopPropagation();
                  setCurrentTab(tabKey());
                  if (editKey()) designer.handleEditElement(editKey());
                }}
              >
                <span>{tab().data?.label}</span>
                <Show when={customizable()}>
                  <Trash2Icon
                    size={16}
                    class="cursor-pointer text-red-500 hover:text-red-400"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      if (editKey()) designer.handleDeleteElement(editKey());
                    }}
                  />
                </Show>
              </TabsTrigger>
            );
          }}</For>
        </TabsList>

        <Show when={customizable()}>
          <Button
            variant="default"
            size="icon"
            class="bg-primary !min-h-[44px] !min-w-[44px]"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              addTab();
            }}
          >
            <PlusIcon size={16} />
          </Button>
        </Show>
      </div>

      <For each={props.elementsDict} keyed={(t) => t.node}>{(element) => (
        <TabsContent value={getKey(element())} class={cn("space-y-2", vertical() && "md:mt-0 md:flex-1")}>
          <TabContent element={element()} />
        </TabsContent>
      )}</For>
    </BaseTabs>
  );
}

/**
 * Tabs: from metadata (each child element a `tab`, droppable in the designer)
 * or, in code, from `tabs` ([{ name, label, content }]).
 */
export default function MetaTabs(props?) {
  const defaults = useComponentDefaults(props);
  const data = (): Record<string, any> => defaults.data;
  const key = createUniqueId();

  const elementsDict = createMemo<TabEntry[]>(() => {
    if (props.tabs) {
      return (props.tabs as CodeTab[]).map((tab) => ({
        element: "tab",
        type: "code",
        node: tab.name,
        data: { name: tab.name, label: tab.label },
        content: tab.content,
      }));
    }
    return (props.elements || []).map((element) => ({
      element: "tab",
      type: "dynamic.component",
      node: getNodeKey(element),
      data: element.data,
      elements: element.elements,
    }));
  });

  return (
    <div {...rootProps(props)} class={cn("my-3 mt-0 border border-separate p-2 pt-0", props.class)}>
      <Show when={data().label}><h4 class="p-2">{data().label}</h4></Show>
      <TabFn
        // The meta node is stable across reloads; the unique id only for tabs given in code.
        id={data().id || data().name || data().key || props.node || key}
        data={data()}
        elementsDict={elementsDict()}
        asChild={props.asChild}
        setElements={defaults.setElements}
        canCustomize={props.canCustomize}
        tabsClass={props.tabsClass}
      />
    </div>
  );
}

MetaTabs.requires = ["tab"]

MetaTabs.metaFields = () => [
  {
    group: "custom",
    elements: {
      variant: {
        element: SELECT,
        data: { label: "Style", options: [{ value: "pills", label: "Pills" }, { value: "underline", label: "Underline" }] },
      },
      orientation: {
        element: SELECT,
        data: { label: "Orientation", options: [{ value: "horizontal", label: "Horizontal" }, { value: "vertical", label: "Vertical (desktop)" }] },
      },
    },
  },
];