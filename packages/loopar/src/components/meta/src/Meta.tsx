import { createMemo, Match, Show, Switch } from "solid-js";
import { useHead } from "@solidjs/web";
import { elementsDict as baseElementsDict } from "@global/element-definition";
import { useMetaModule } from "@loopar/components-loader";
import { useDesigner } from "@context/designer-context";
import { cn } from "@cn/lib/utils";
import { useDocument } from "@loopar/document";
import { useFieldMeta } from "@loopar/document";
import { useFormValues } from "@form-context";
import { extractFieldNames, evaluateCondition, useBuildMetaProps } from "./meta";
import { MetaRender } from "./MetaRender";
import { DesignElement } from "./DesignElement";
import { useElementData } from "../../designer/element-store.ts";
import { getNodeKey } from "@global/prune-doc-structure";
import { applyMetaDefaults } from "@@tools/meta-defaults";

/**
 * One element of a doc_structure: resolves its module, its live data (the
 * designer's store, runtime overrides of the field, metaFields defaults),
 * whether it shows (`hidden`, `display_on`) and renders it — through
 * DesignElement in the designer, MetaRender otherwise.
 */
export function Meta(props: { meta: any; parent?: any; parentKey?: any; class?: string }) {
  const designer = useDesigner();
  const doc = useDocument();
  // Live values for `display_on`: the form when inside one, the document data otherwise.
  const formValues = useFormValues();
  const values = (): Record<string, any> => formValues ?? doc.Document?.data ?? {};
  const isDesigner = () => !!designer.designerMode;

  const liveData = useElementData(() => getNodeKey(props.meta), () => props.meta?.data);
  const liveMeta = createMemo(() => {
    const data = liveData();
    return data && data !== props.meta?.data ? { ...props.meta, data } : props.meta;
  });

  const metaProps = useBuildMetaProps(liveMeta);

  // Above-the-fold images (an image marked "Load Immediately", a background
  // marked "Priority") are announced in <head>, so the browser fetches them
  // before it reaches the element.
  useHead(() => {
    const image = !designer.designerMode && metaProps().priorityImage;
    return image ? { tag: "link", props: { rel: "preload", as: "image", href: image, fetchpriority: "high" }, key: `preload:${image}` } : [];
  });
  // Runtime overrides of this field (setFieldDf / on): reactive, per field.
  const fieldMeta = useFieldMeta(() => doc.docRef?.fields, () => metaProps().data?.name);

  const def = (): Record<string, any> => baseElementsDict[props.meta.element]?.def || {};

  const display = createMemo(() => {
    const runtimeData = fieldMeta()?.data;
    const displayOn = runtimeData?.display_on ?? metaProps().data?.display_on;
    if (displayOn) {
      const v = values();
      const fields = extractFieldNames(displayOn);
      return evaluateCondition(displayOn, Object.fromEntries(fields.map((f) => [f, v[f]])));
    }
    const hiddenFlag = runtimeData?.hidden ?? metaProps().data?.hidden;
    return ![true, "true", "1", 1].includes(hiddenFlag);
  });

  // The element's module: pending until it is loaded (the <Loading> around
  // each Meta in MetaComponentBase scopes the wait). Designer-only elements
  // load only in the designer.
  const metaModule = useMetaModule(() => props.meta.element, () => isDesigner() || def().designerOnly !== true);
  const Comp = () => {
    const m = metaModule();
    return m?.default || m;
  };

  // Each read builds its props from the source: defaults, then runtime
  // overrides — never a mutation of the memoized meta props.
  const data = createMemo(() => {
    const baseData = applyMetaDefaults(Comp(), metaProps().data || {});
    const fm = fieldMeta();
    let d = fm ? { ...baseData, ...(fm.data || {}) } : baseData;
    // `required_on`: required while its condition holds (validation + asterisk).
    if (!isDesigner() && String(d.required_on ?? "").trim()) {
      d = { ...d, required: evaluateCondition(d.required_on, values()) ? 1 : d.required };
    }
    return d;
  });

  const renderProps = createMemo(() => {
    const mp = metaProps();
    const d = data();
    return {
      ...mp,
      ...(fieldMeta() || {}),
      data: d,
      class: cn(
        "relative",
        def().designerClasses,
        mp.class,
        props.meta.class,
        props.class,
        (!isDesigner() || !designer.designing) && "space-y-4 gap-4",
        designer.designing && def().droppable && "pt-4 overflow-y-auto",
        d?.class,
      ),
    };
  });

  return (
    <Show when={Comp() || props.meta.element === MARKDOWN}>
      <Switch>
        <Match when={isDesigner() && Comp() && data().wrapper !== true}>
          <DesignElement Comp={Comp()} element={renderProps()} parent={props.parent} parentKey={props.parentKey} def={def()} />
        </Match>
        <Match when={!data().hidden && display()}>
          <Show
            when={data().disabled}
            fallback={
              <MetaRender Comp={Comp()} meta={props.meta} parent={props.parent} parentKey={props.parentKey} docRef={doc.docRef} data={data()} threshold={0.1} metaProps={renderProps()} />
            }
          >
            <div class="opacity-40">
              <MetaRender Comp={Comp()} meta={props.meta} parent={props.parent} parentKey={props.parentKey} docRef={doc.docRef} data={data()} threshold={0.1} metaProps={renderProps()} />
            </div>
          </Show>
        </Match>
      </Switch>
    </Show>
  );
}
