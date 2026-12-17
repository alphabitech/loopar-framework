import loopar from "loopar";
import { BrushIcon, BracesIcon, EyeIcon, SparkleIcon, BrushCleaning, Undo2, Redo2, LanguagesIcon, SearchIcon, Maximize2 } from "@@tools/icons";
import { createEffect, createMemo, createSignal, onCleanup, onSettled, Show, untrack } from "solid-js";
import type { JSX } from "@solidjs/web";
import { TranslationsTab, useHasTranslations } from "./translations-tab";
import { SeoTab, useHasSeo } from "./seo-tab";
import { BaseFormContext } from "@form-context";
import { FormWrapper } from "@form-provider";
import { DesignerContext, useDesigner } from "@context/designer-context";
import MetaComponent from "@meta-component";
import { PreviewModal, guardInteractions } from "./preview-frame";
import { Button } from "@cn/components/ui/button";
import Tabs from "@tabs";
import { usePersist } from "@services/persist-state";
import { cn } from "@cn/lib/utils";
import { isEqual } from "es-toolkit/predicate";
import { Sidebar } from "./sidebar";
import { useDocument } from "@loopar/document";
import elementManage from "@@tools/element-manage";
import { DragAndDropProvider } from "../droppable/DragAndDropContext.tsx";
import DesignDroppable from "../droppable/droppable-design.tsx";
import { Prompt } from "./src/prompt/Prompt.tsx";
import { Preview as MarkdownPreview } from "../markdown/preview.tsx";
import { elementsNames, documentContextName } from "@global/element-definition";
import { OrphanColumnsManager } from "./src/OrphanColumnsManager.tsx";
import { ElementStore, ElementStoreContext } from "./element-store.ts";
import { getNodeKey, pruneDocStructure } from "@global/prune-doc-structure";
import Emitter from "@services/emitter/emitter";
import { __ } from "@global/i18n";

const updateE = (structure?, data?, node?, merge?) => {
  return structure.map((el) => {
    if (!el.data) return el;

    const newEl = {...el, data: {...el.data}};

    if (!elementsNames.includes(newEl.element)) {
      newEl.data.tag = newEl.element;
      newEl.element = "div";
    }

    if (getNodeKey(newEl) === node) {
      const { key: _stripK, id: _stripI, ...incoming }: Record<string, any> = data || {};
      newEl.data = merge ? {...newEl.data, ...incoming} : {...incoming};
      newEl.node ??= elementManage.getUniqueKey();
    } else {
      newEl.elements = updateE(newEl.elements || [], data, node, merge);
    }

    return newEl;
  });
};

// Walks the meta tree and fills in missing data fields (key/id/label/name).
// Preserves structural sharing: if a node and its descendants don't need any
// changes, the same reference is returned. This keeps Solid from re-rendering
// the entire designer on every drop — only the path from root to the touched
// nodes gets new identities.
const fixMeta = (structure?, path = "") => {
  try {
    let arrChanged = false;
    const result = structure.map((el, idx) => {
      const data: Record<string, any> = el.data || {};
      const writable = fieldIsWritable(el);
      // Do NOT use getNodeKey here: its fallback returns a RANDOM key, which
      // made fixMeta non-deterministic for keyless nodes (different keys on
      // every render/load -> SSR hydration mismatches and a base hash that
      // never matched the saved draft's).
      const currentKey = el.node ?? el.key ?? el.data?.key ?? null;
      // Deterministic fallback: derived from the node's position/content so
      // the same server meta always yields the same generated keys.
      const finalKey = currentKey || ("gk" + hashStr(`${path}/${idx}:${el.element}:${data.name || ""}`).replace("-", "n"));
      const needsKeyAtNode = el.node !== finalKey;
      const needsIdMirror = data.id == null;
      const needsLabel = writable && data.label == null;
      const needsName = writable && data.name == null;
      const dataChanged = needsIdMirror || needsLabel || needsName || el.data == null;
      const hasChildren = Array.isArray(el.elements) && el.elements.length > 0;
      const newChildren = hasChildren ? fixMeta(el.elements, `${path}/${idx}`) : el.elements;
      const childrenChanged = newChildren !== el.elements;

      if (!needsKeyAtNode && !dataChanged && !childrenChanged) return el;

      arrChanged = true;

      let newData = data;
      if (dataChanged) {
        newData = { ...data};
        if (newData.id == null) newData.id = finalKey;
        if (writable) {
          newData.label ??= loopar.utils.Capitalize((newData.name || finalKey).replaceAll("_", " "));
          newData.name ??= finalKey;
        }
      }

      const out = { ...el, node: finalKey, data: newData };

      if (newChildren === undefined) delete out.elements;
      else out.elements = newChildren;
      return out;
    });
    return arrChanged ? result : structure;
  } catch (error) {
    loopar.throw(error);
  }
}

// Preview renders the canvas with the same designer context the public site
// sees (no designer mode), so no wrappers, drop zones or design-only spacing
// are mounted: what you see is what gets published.
const PREVIEW_CONTEXT = { designerMode: false, designing: false, designerModeType: "preview", previewing: true };

// Web pages bring their own spacing (sections). Everything else is rendered
// by a host container in the desk or auth shell; the preview mirrors it:
// desk content padding + the host's stacking (auth forms: gap-4, desk forms:
// space-y-3, desk pages: the app gap, 1rem by default).
const PREVIEW_HOST = {
  form: "px-4 pt-2 pb-4 flex flex-col gap-4",
  desk: "px-4 pt-2 pb-4 flex flex-col gap-4",
  print: "px-4 pt-2 pb-4",
};
const PREVIEW_HOST_BY_TYPE = {
  Entity: "px-4 pt-2 pb-4 flex flex-col gap-3",
};
const previewHostClass = (documentType?) =>
  PREVIEW_HOST_BY_TYPE[documentType] || PREVIEW_HOST[documentContextName(documentType)];

const hashStr = (s?) => {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return h.toString(36);
};

/** Inline preview: the same link/action guard the full-screen frame uses. */
function Guarded(props: { children?: JSX.Element }) {
  let el!: HTMLDivElement;
  onSettled(() => guardInteractions(el));
  return <div ref={el}>{props.children}</div>;
}

function DesignerButton() {
  const designer = useDesigner();
  const document = useDocument();
  // Designing with the side panel open: the button switches to the preview;
  // otherwise it (re)opens the design.
  return (
    <Show
      when={designer.designerMode && !designer.previewInline && document.sidebarOpen}
      fallback={<><BrushIcon class="mr-2" /> {__("Design")}</>}
    >
      <EyeIcon class="mr-2" /> {__("Preview")}
    </Show>
  );
}

const tabLabel = (Icon: (p: any) => JSX.Element, text: string) => (
  <div class="flex"><Icon class="h-6 w-6 pr-2" /> {text}</div>
);

type DesignerProps = {
  data: Record<string, any>;
  node?: string;
  metaComponents: any[];
  onChange?: (json: string) => void;
};

export function BaseDesigner(props: DesignerProps) {
  const outer = useDesigner();
  const document = useDocument();
  // The layout's translations live in the document's `translations` field.
  const hasTranslations = useHasTranslations();
  // Website pages keep their search/social settings in the document's `seo` field.
  const hasSeo = useHasSeo();
  const [dragEnabled, setDragEnable] = createSignal(true, { ownedWrite: true });

  const name = () => document.name;
  const entity = () => document.entity;
  const selfKey = untrack(() => props.node || props.data.key);

  const [updatingElementName, setUpdatingElementName] = usePersist(() => name() + "updatingElementName");
  // Side panel view: "elements" (palette) | "navigator" | "properties".
  // null = follow the mode (editor → properties, otherwise the palette).
  const [sidebarView, setSidebarView] = createSignal<string | null>(null, { ownedWrite: true });
  const [designerModeType, setDesignerModeType] = usePersist<string>(() => name() + "designer-mode-type");
  const [sendingPrompt, setSendingPrompt] = createSignal(false, { ownedWrite: true });

  // Scoped by entity AND record: new records have no name, so a key without the
  // entity made every unsaved design (Page, Form, Print Format…) share one
  // draft. A new record keeps one draft per entity ("__new__").
  const draftKey = () => `loopar-designer-draft:${entity() || ""}:${name() || "__new__"}:${selfKey}`;
  const readDraft = () => {
    if (typeof window === "undefined") return null;
    try {
      const raw = window.localStorage.getItem(draftKey());
      const d = raw ? JSON.parse(raw) : null;
      return d && Array.isArray(d.meta) ? d : null;
    } catch { return null; }
  };
  const writeDraft = (meta: any[] | null) => {
    if (typeof window === "undefined") return;
    try {
      if (meta) window.localStorage.setItem(draftKey(), JSON.stringify({ meta, baseHash: state.serverBaseHash }));
      else window.localStorage.removeItem(draftKey());
    } catch {}
  };

  // Plain (non-reactive) state: written and read in the same tick, where a
  // signal's read would still give the previous value.
  const initialMeta = untrack(() => props.metaComponents || []);
  const store = new ElementStore();
  const base = fixMeta(initialMeta);
  store.populate(base);
  const state = {
    meta: base,
    // Hash the RAW server meta (not the fixMeta'd tree): deterministic by
    // construction and immune to anything fixMeta fills in.
    serverBaseHash: hashStr(JSON.stringify(initialMeta)),
    // Hashes of the JSON this designer itself emitted through onChange. The
    // parent feeds field.value straight back as metaComponents, so every edit
    // ECHOES into the prop — those echoes must never be mistaken for a
    // server-content change (that reset state and deleted the draft).
    emitted: new Set<string>(),
    history: { stack: [JSON.stringify(store.reconcileTree(base))], index: 0 },
    commitTimer: null as ReturnType<typeof setTimeout> | null,
    conflictDraft: null as any[] | null,
    previewOpen: false,
    previewInline: false,
    scrollAnchor: null as { key: string; offset: number; inFrame: boolean } | null,
  };

  const rememberEmitted = (json: string) => {
    state.emitted.add(hashStr(json));
    if (state.emitted.size > 20) state.emitted.delete(state.emitted.values().next().value);
  };
  const emit = (json: string) => {
    rememberEmitted(json);
    props.onChange?.(json);
  };

  // The first client render must match the server, which never has
  // localStorage: always seed from the server base, restore any draft after mount.
  const [metaTree, setMetaTreeSignal] = createSignal<any[]>(base, { ownedWrite: true });
  const setMetaTree = (meta: any[]) => {
    state.meta = meta;
    setMetaTreeSignal(meta);
  };

  // Draft UX state — client-only, both start false so SSR and the first client
  // render agree.
  const [hasUnsavedChanges, setHasUnsavedChanges] = createSignal(false, { ownedWrite: true });
  const [draftConflict, setDraftConflict] = createSignal(false, { ownedWrite: true });

  const [canUndo, setCanUndo] = createSignal(false, { ownedWrite: true });
  const [canRedo, setCanRedo] = createSignal(false, { ownedWrite: true });
  const syncHistory = () => {
    const h = state.history;
    setCanUndo(h.index > 0);
    setCanRedo(h.index < h.stack.length - 1);
  };

  // Apply a saved draft AFTER mount. Also "restore anyway" on a conflicting draft.
  const applyDraft = (draftMeta: any[]) => {
    const restored = fixMeta(draftMeta);
    store.populate(restored);
    const draftJson = JSON.stringify(store.reconcileTree(restored));
    state.history = { stack: [state.history.stack[0], draftJson], index: 1 };
    setMetaTree(restored);
    syncHistory();
    setDraftConflict(false);
    setHasUnsavedChanges(true);
    // Re-stamp the draft against the CURRENT base hash so "Restore anyway"
    // doesn't re-surface the same conflict on the next reload.
    writeDraft(JSON.parse(draftJson));
    emit(JSON.stringify(restored));
  };

  const discardDraft = () => {
    writeDraft(null);
    state.conflictDraft = null;
    setDraftConflict(false);
  };

  const clearCommit = () => {
    if (state.commitTimer) {
      clearTimeout(state.commitTimer);
      state.commitTimer = null;
    }
  };

  // The form-level "discard unsaved changes" (use-form-draft) covers this
  // designer too: drop our draft and go back to the server base. The form has
  // already reset the field, so no onChange here; the resulting prop update
  // hashes to the base and is ignored by the re-sync below.
  onSettled(() => {
    const onDiscard = (evt: Record<string, any> = {}) => {
      if (evt.entity !== entity() || (evt.name || "__new__") !== (name() || "__new__")) return;
      clearCommit();
      discardDraft();
      const baseJson = state.history.stack[0];
      const next = JSON.parse(baseJson);
      store.populate(next);
      state.history = { stack: [baseJson], index: 0 };
      state.emitted.clear();
      setMetaTree(next);
      setHasUnsavedChanges(false);
      syncHistory();
    };
    Emitter.on("form-draft:discard", onDiscard);
    return () => { Emitter.off("form-draft:discard", onDiscard); };
  });

  // Once, on mount: decide what to do with any persisted draft.
  onSettled(() => {
    const draft = readDraft();
    if (!draft) return;
    if (isEqual(pruneDocStructure(draft.meta), pruneDocStructure(fixMeta(initialMeta)))) {
      discardDraft();
      return;
    }
    // Server base changed since the draft was saved -> the draft is stale. Don't
    // silently apply it over newer content; let the user decide.
    if (draft.baseHash !== state.serverBaseHash) {
      state.conflictDraft = draft.meta;
      setDraftConflict(true);
      return;
    }
    applyDraft(draft.meta);
  });

  // Re-sync to the server meta when the prop changes AFTER mount (reload /
  // navigation) to different content than the base and than our own echoes.
  createEffect(
    () => props.metaComponents,
    (meta) => {
      if (state.commitTimer !== null) return;
      const nextHash = hashStr(JSON.stringify(meta || []));
      if (nextHash === state.serverBaseHash || state.emitted.has(nextHash)) return;
      const next = fixMeta(meta || []);
      store.populate(next);
      state.serverBaseHash = nextHash;
      state.history = { stack: [JSON.stringify(store.reconcileTree(next))], index: 0 };
      setMetaTree(next);
      syncHistory();
      setHasUnsavedChanges(false);
      state.emitted.clear();
      // Re-evaluate any stored draft against the NEW server content: one that
      // matches is a leftover from a completed save -> delete it; one that
      // differs is kept and surfaced as a conflict the user can restore.
      const draft = readDraft();
      if (draft && !isEqual(pruneDocStructure(draft.meta), pruneDocStructure(next))) {
        state.conflictDraft = draft.meta;
        setDraftConflict(true);
      } else {
        if (draft) writeDraft(null);
        setDraftConflict(false);
      }
    },
  );

  onCleanup(clearCommit);

  const findElement = (field: string, value: any, els?: any[]): any => {
    const list = els ?? state.meta;
    if (!value || value == "null" || value.length == 0 || !list) return null;
    for (const el of list) {
      if ((field == "node" && getNodeKey(el) == value) || (field != "node" && el?.data?.[field] == value)) return el;
      if (Array.isArray(el?.elements)) {
        const found = findElement(field, value, el.elements);
        if (found) return found;
      }
    }
    return null;
  };

  const liveElement = (found: any, extra: Record<string, any> = {}) => {
    const nodeKey = getNodeKey(found);
    const liveData = store.get(nodeKey) || found.data;
    return liveData === found.data && !Object.keys(extra).length ? found : { ...found, node: nodeKey, data: liveData, ...extra };
  };

  const [updatingElement, setUpdatingElement] = createSignal<any>(
    untrack(() => {
      const found = findElement("node", updatingElementName());
      return found ? liveElement(found) : null;
    }),
    { ownedWrite: true },
  );
  let current = untrack(updatingElement);
  const setEditing = (el: any) => {
    current = el;
    setUpdatingElement(el);
  };

  createEffect(
    () => [updatingElementName(), metaTree()] as const,
    ([key, tree]) => {
      const found = findElement("node", key, tree);
      if (!found) {
        if (current) setEditing(null);
        return;
      }
      if (current && getNodeKey(current) === getNodeKey(found)) return;
      setEditing(liveElement(found));
    },
  );

  const scheduleCommit = () => {
    clearCommit();
    state.commitTimer = setTimeout(() => {
      state.commitTimer = null;
      const reconciled = store.reconcileTree(state.meta);
      const json = JSON.stringify(reconciled);
      const h = state.history;
      if (h.stack[h.index] !== json) {
        h.stack = h.stack.slice(0, h.index + 1);
        h.stack.push(json);
        if (h.stack.length > 100) h.stack.shift();
        h.index = h.stack.length - 1;
        syncHistory();
      }
      const dirty = json !== h.stack[0];
      // A no-op commit must not leave a draft behind: stale drafts are what
      // resurfaced as phantom conflict/unsaved banners on reload.
      writeDraft(dirty ? reconciled : null);
      setHasUnsavedChanges(dirty);
      emit(json);
    }, 300);
  };

  // External content loaded INTO the design as a user edit (history entry,
  // unsaved badge, draft, echo-filtered onChange) — never as a server reset.
  //   Emitter.emit("designer:load", { field: "doc_structure", elements, mode: "replace" | "append" })
  // Used by the Print Format Builder's "Load entity".
  onSettled(() => {
    const onLoad = ({ field, elements, mode = "replace" }: Record<string, any> = {}) => {
      if (!field || field !== props.data?.name) return;
      const incoming = fixMeta(Array.isArray(elements) ? elements : []);
      const next = mode === "append" ? [...(state.meta || []), ...incoming] : incoming;
      store.populate(next);
      setMetaTree(next);
      scheduleCommit();
    };
    Emitter.on("designer:load", onLoad);
    return () => { Emitter.off("designer:load", onLoad); };
  });

  const applyHistory = (json: string) => {
    clearCommit();
    const next = JSON.parse(json);
    store.populate(next);
    setMetaTree(next);
    const dirty = json !== state.history.stack[0];
    writeDraft(dirty ? next : null); // undone back to base -> nothing to restore
    setHasUnsavedChanges(dirty);
    emit(json);

    const selKey = updatingElementName();
    if (selKey && selKey !== "null") {
      const found = findElement("node", selKey, next);
      setEditing(found ? liveElement(found, { __version__: Date.now() }) : null);
    }
  };

  const undo = () => {
    const h = state.history;
    if (h.index <= 0) return;
    h.index -= 1;
    applyHistory(h.stack[h.index]);
    syncHistory();
  };

  const redo = () => {
    const h = state.history;
    if (h.index >= h.stack.length - 1) return;
    h.index += 1;
    applyHistory(h.stack[h.index]);
    syncHistory();
  };

  // `asBase`: structural normalization a component applies on its own when it
  // mounts (e.g. Row adding the columns its layout requires). It is NOT a user
  // edit: it is folded into the history base (stack[0]) without a draft, the
  // "Unsaved changes" badge or onChange. Only honored while the user hasn't
  // edited yet; afterwards it's a normal edit.
  const setMeta = (meta: any, { asBase = false }: Record<string, any> = {}) => {
    let parsed;
    if (Array.isArray(meta)) {
      parsed = meta;
    } else if (loopar.utils.isJSON(meta)) {
      parsed = JSON.parse(meta);
    } else {
      console.error(["Invalid meta payload", meta]);
      loopar.throw("Invalid meta payload");
      return;
    }

    const fixed = fixMeta(parsed);
    store.populate(fixed);
    setMetaTree(fixed);

    const h = state.history;
    if (asBase && h.index === 0 && state.commitTimer === null) {
      h.stack = [JSON.stringify(store.reconcileTree(fixed))];
      syncHistory();
      return;
    }
    scheduleCommit();
  };

  const updateElements = (target: any, elements: any[], current: any = null, options: Record<string, any> = {}) => {
    const currentElements = store.reconcileTree(state.meta);
    const targetKey = getNodeKey(target);
    const currentKey = current ? getNodeKey(current) : null;
    const lastParentKey = current ? current.parentKey : null;

    const setElementsInTarget = (structure: any[]) => structure.map((el) => {
      el.elements = getNodeKey(el) === targetKey ? elements : setElementsInTarget(el.elements || []);
      return el;
    });

    let newElements = targetKey === selfKey ? elements : setElementsInTarget(currentElements);

    const deleteCurrentOnLastParent = (structure: any[], parent: string) => {
      if (lastParentKey === parent) return structure.filter((e) => getNodeKey(e) !== currentKey);
      return structure.map((el) => {
        el.elements = deleteCurrentOnLastParent(el.elements || [], getNodeKey(el));
        return el;
      });
    };

    if (current && lastParentKey !== targetKey) newElements = deleteCurrentOnLastParent(newElements, selfKey);
    setMeta(JSON.stringify(newElements), options);
  };

  const updateElement = (node: string, data: Record<string, any>, merge = true, fromEditor = false) => {
    if (data.name) {
      const exist = findElement("name", data.name, store.reconcileTree(state.meta));
      if (exist && getNodeKey(exist) !== node) {
        console.error(["Duplicate field", getNodeKey(exist), node, data.name]);
        return loopar.throw(
          "Duplicate field",
          `The field with the name: ${data.name} already exists, your current field will keep the name: ${data.name} please check your fields and try again.`,
          false,
        );
      }
    }

    if (fromEditor) {
      store.update(node, data, merge);
      scheduleCommit();
      return;
    }

    setMeta(JSON.stringify(updateE(store.reconcileTree(state.meta), data, node, merge)));

    if (node === updatingElementName() && current) {
      setEditing({
        ...current,
        data: merge ? { ...current.data, ...data } : { ...data },
        __version__: (current.__version__ || 0) + 1,
      });
    }
  };

  // Current structure for the AI prompt ("edit current design" mode)
  const getCurrentDesign = () => store.reconcileTree(state.meta);

  const deleteElement = (key: string) => {
    const removeElement = (elements: any[]) => elements.filter((el) => {
      if (getNodeKey(el) === key) return false;
      if (el.elements) el.elements = removeElement(el.elements);
      return true;
    });
    setMeta(JSON.stringify(removeElement(store.reconcileTree(state.meta))));
  };

  // Switching between design and preview remounts the whole canvas (wrappers
  // in, wrappers out), so the page height changes and a raw scroll offset
  // lands somewhere else. Instead, anchor on the element under the reading
  // line and bring that same element back to the same screen position.
  let canvas: HTMLDivElement | undefined;
  let frame: HTMLIFrameElement | undefined;
  // Preview, two levels:
  // - inline: rendered in the canvas itself, same container, width and
  //   breakpoints as the designer (coherent by construction);
  // - full screen (previewOpen): its own frame/viewport over everything, with
  //   device widths — the real render.
  const [previewInline, setPreviewInlineSignal] = createSignal(false, { ownedWrite: true });
  const [previewOpen, setPreviewOpenSignal] = createSignal(false, { ownedWrite: true });
  const setPreviewInline = (on: boolean) => { state.previewInline = on; setPreviewInlineSignal(on); };
  const setPreviewOpen = (on: boolean) => { state.previewOpen = on; setPreviewOpenSignal(on); };

  // Preview renders inside an iframe: its document is where nodes live then.
  const frameDoc = () => (frame?.isConnected ? frame.contentDocument : null);

  // Viewport-relative top of a node, in host coordinates (frame nodes are
  // offset by the frame's own position).
  const topOf = (el: Element) => {
    const top = el.getBoundingClientRect().top;
    return el.ownerDocument === window.document ? top : top + frame.getBoundingClientRect().top;
  };

  const nodeKeys = () => {
    const keys = new Set<string>();
    const walk = (elements: any[]) => (elements || []).forEach((el) => {
      if (!el?.data) return;
      keys.add(getNodeKey(el));
      walk(el.elements);
    });
    walk(state.meta);
    return keys;
  };

  // Design wrappers carry data-node-key; the published render exposes the key
  // as `node` (containers) or `id` (leaves).
  const keyOf = (el: any) => el.getAttribute?.("data-node-key") || el.getAttribute?.("node") || el.id || null;

  // `inFrame`: look only in the preview frame (true) or only in the design
  // canvas (false) — while the frame loads, the canvas underneath still has
  // the same keys and must not be scrolled instead.
  const findByKey = (key: string, inFrame: boolean) => {
    const root = inFrame ? frameDoc()?.getElementById("lp-preview-root") : canvas;
    if (!root || !key) return null;
    const k = CSS.escape(key);
    return root.querySelector(`[data-node-key="${k}"]`) || root.querySelector(`[node="${k}"]`) || root.querySelector(`#${k}`);
  };

  // Element under the reading line (a third down the visible area) of the
  // preview frame when it is open, of the design canvas otherwise.
  const captureScrollAnchor = () => {
    if (typeof window === "undefined") return null;
    const keys = nodeKeys();
    let el: Element | null, stop: Element | null | undefined;

    if (frame?.isConnected) {
      const fr = frame.getBoundingClientRect();
      const doc = frameDoc();
      el = doc?.elementFromPoint(fr.width / 2, fr.height * 0.35) || null;
      stop = doc?.body;
    } else {
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      // The side panel is fixed over the right edge; probe the visible canvas.
      const right = Math.min(rect.right, document.sidebarOpen ? window.innerWidth - 300 : window.innerWidth);
      const x = Math.max(rect.left + 8, (rect.left + right) / 2);
      const y = Math.min(Math.max(window.innerHeight * 0.35, rect.top + 8), rect.bottom - 8);
      if (y <= rect.top) return null;
      el = window.document.elementFromPoint(x, y);
      stop = canvas;
    }

    while (el && el !== stop) {
      const key = keyOf(el);
      if (key && keys.has(key)) return { key, offset: topOf(el) };
      el = el.parentElement;
    }
    return null;
  };

  const anchorFor = (inFrame: boolean) => {
    const anchor = captureScrollAnchor();
    state.scrollAnchor = anchor && { ...anchor, inFrame };
  };

  const openPreview = () => {
    anchorFor(true);
    setPreviewOpen(true);
  };

  const setInline = (on: boolean) => {
    if (state.previewInline === on) return;
    anchorFor(false);
    setPreviewInline(on);
  };

  const closePreview = () => {
    if (!state.previewOpen) return;
    anchorFor(false);
    setPreviewOpen(false);
  };

  createEffect(
    () => [previewOpen(), previewInline()] as const,
    () => {
      const anchor = state.scrollAnchor;
      state.scrollAnchor = null;
      if (!anchor) return;

      // Modules and wrappers mount over a few frames: keep correcting until the
      // anchor holds still, and give up as soon as the user scrolls.
      let cancelled = false, frames = 0, stable = 0;
      const cancel = () => { cancelled = true; };
      const events = ["wheel", "touchmove", "keydown", "pointerdown"];
      const targets: Window[] = [window];
      const listen = (w: Window | null) => {
        if (!w || targets.includes(w)) return;
        targets.push(w);
        events.forEach((ev) => w.addEventListener(ev, cancel, { passive: true }));
      };
      events.forEach((ev) => window.addEventListener(ev, cancel, { passive: true }));
      const cleanup = () => targets.forEach((w) => events.forEach((ev) => w.removeEventListener(ev, cancel)));

      let timer: ReturnType<typeof setTimeout>;
      const tick = () => {
        if (cancelled) return;
        frames++;
        const el = findByKey(anchor.key, anchor.inFrame);
        if (el) {
          // Opening restores inside the frame; closing restores the designer.
          const inFrame = el.ownerDocument !== window.document;
          if (inFrame) listen(el.ownerDocument.defaultView);
          const delta = topOf(el) - anchor.offset;
          if (Math.abs(delta) > 1) {
            (inFrame ? el.ownerDocument.defaultView : window).scrollBy(0, delta);
            stable = 0;
          } else {
            stable++;
          }
        }
        // setTimeout, not rAF: animation frames pause in background tabs.
        if (stable < 6 && frames < 240) timer = setTimeout(tick, 16);
        else cleanup();
      };
      timer = setTimeout(tick, 16);
      return () => { cancel(); clearTimeout(timer); cleanup(); };
    },
  );

  // "preview" used to be a designer mode; a persisted one resumes as design.
  createEffect(designerModeType, (mode) => {
    if (mode === "preview") setDesignerModeType("designer");
  });

  // "preview" = inline preview; design modes leave it and open the panel.
  const handleSetMode = (newMode: string) => {
    if (newMode === "preview") return setInline(true);
    setInline(false);
    setDesignerModeType(newMode);
    document.handleSetSidebarOpen(true);
  };

  // Toolbar toggle: full screen → back to inline; inline → design; a closed
  // side panel is reopened; otherwise design → inline preview.
  const handleChangeMode = (opt: string | null = null) => {
    if (opt !== null) return handleSetMode(opt);
    if (state.previewOpen) return closePreview();
    if (state.previewInline) return setInline(false);
    if (!document.sidebarOpen) return document.handleSetSidebarOpen(true);
    setInline(true);
  };

  // Ancestor chain (root → element) of a node, for the selection breadcrumb.
  const getElementPath = (key: string) => {
    const walk = (elements: any[], trail: any[]) => {
      for (const el of elements || []) {
        if (!el?.data) continue;
        const k = getNodeKey(el);
        const next = [...trail, { key: k, element: el.element }];
        if (k === key) return next;
        const found = walk(el.elements, next);
        if (found) return found;
      }
      return null;
    };
    return walk(state.meta, []) || [];
  };

  const handleEditElement = (key: string | null) => {
    setUpdatingElementName(key);
    setSidebarView((v) => (key ? "properties" : v === "properties" ? null : v));
    handleChangeMode(key ? "editor" : "designer");
  };

  // Selects without switching the side panel view (used by the navigator).
  const selectElement = (key: string | null) => {
    setUpdatingElementName(key);
    handleChangeMode(key ? "editor" : "designer");
  };

  // Moves a node next to (before/after) or into (inside, appended) another one.
  // Same path as any structural edit: setMeta → commit → undo history.
  const moveElement = (key: string, targetKey: string, position: string) => {
    if (!key || !targetKey || key === targetKey) return;
    let moved = null;

    const remove = (elements: any[]) => (elements || []).reduce((acc, el) => {
      if (el?.data && getNodeKey(el) === key) {
        moved = el;
        return acc;
      }
      acc.push(el?.elements ? { ...el, elements: remove(el.elements) } : el);
      return acc;
    }, []);

    const place = (elements: any[]): [any[], boolean] => {
      const i = elements.findIndex((el) => el?.data && getNodeKey(el) === targetKey);
      if (i >= 0) {
        const copy = [...elements];
        if (position === "inside") copy[i] = { ...copy[i], elements: [...(copy[i].elements || []), moved] };
        else copy.splice(position === "after" ? i + 1 : i, 0, moved);
        return [copy, true];
      }
      let done = false;
      const out = elements.map((el) => {
        if (done || !el?.elements) return el;
        const [children, ok] = place(el.elements);
        if (!ok) return el;
        done = true;
        return { ...el, elements: children };
      });
      return [out, done];
    };

    const without = remove(store.reconcileTree(state.meta));
    if (!moved) return;
    const [next, ok] = place(without);
    if (ok) setMeta(JSON.stringify(next));
  };

  const handleDeleteElement = (key: string) => {
    loopar.confirm("Are you sure you want to delete this element?", () => deleteElement(key));
  };

  onSettled(() => {
    const onKey = (e: KeyboardEvent) => {
      if (state.previewOpen || state.previewInline) return;
      const ae = window.document.activeElement as HTMLElement;
      if (ae && (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA" || ae.isContentEditable)) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        e.shiftKey ? redo() : undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
        return;
      }

      const selKey = updatingElementName();
      if (!selKey || selKey === "null") return;
      if (e.key === "Escape") {
        handleEditElement(null);
      } else if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        handleDeleteElement(selKey);
      }
    };
    window.addEventListener("keydown", onKey);
    syncHistory();
    if (!outer.designerMode) {
      const selected = updatingElementName();
      if (!selected || selected == "null") handleSetMode("designer");
      else if (!findElement("node", selected)) setUpdatingElementName(null);
    }
    return () => window.removeEventListener("keydown", onKey);
  });

  const handleSetMeta = (e: MouseEvent) => {
    e.preventDefault();
    if (outer.designerMode) return;
    loopar.prompt({
      title: "META",
      label: "JSON META object",
      placeholder: "Enter a valid JSON META object",
      ok: setMeta,
      size: "lg",
      validate: (meta: string) => {
        if (!loopar.utils.isJSON(meta)) loopar.throw("Invalid JSON object");
        return true;
      },
    });
  };

  const designing = () => designerModeType() === "designer" || designerModeType() === "editor";
  const designerRef = { updateElements, updateElement };

  const context = {
    get designerMode() { return !outer.designerMode; },
    get designerModeType() { return designerModeType(); },
    designerRef,
    // Drop zones render it directly: the designer already holds the module,
    // so opening it doesn't wait on the lazy chunk.
    DesignDroppable,
    updateElements,
    get updatingElement() { return updatingElement(); },
    updateElement,
    get designing() { return designing(); },
    handleEditElement,
    handleDeleteElement,
    handleChangeMode,
    handleSetMode,
    getElementPath,
    selectElement,
    moveElement,
    get metaTree() { return metaTree(); },
    get sidebarView() { return sidebarView(); },
    setSidebarView,
    get previewInline() { return previewInline(); },
    openPreview,
    get dragEnabled() { return dragEnabled(); },
    setDragEnable,
    undo,
    redo,
    get canUndo() { return canUndo(); },
    get canRedo() { return canRedo(); },
  };

  // The preview's fields live in a throwaway form of their own: typing works, nothing is kept.
  const preview = () => (
    <DesignerContext value={PREVIEW_CONTEXT}>
      <FormWrapper __DATA__={{}}>
        <div class={previewHostClass(entity())}>
          <MetaComponent elements={metaTree()} parentKey={selfKey} />
        </div>
      </FormWrapper>
    </DesignerContext>
  );

  // The canvas is client-only: the server and the hydration render the same
  // placeholder, then the design (drop zones load on demand) mounts.
  const [mounted, setMounted] = createSignal(false, { ownedWrite: true });
  onSettled(() => { setMounted(true); });

  const designerTab = () => (
    <Show when={mounted()} fallback={<div class="h-40 w-full animate-pulse rounded border bg-muted/30" />}>
      <div
        ref={(el) => { canvas = el; }}
        class="w-full rounded border shadow-sm transition-opacity duration-150"
      >
        <Show
          when={previewInline()}
          fallback={
            <DragAndDropProvider metaComponents={metaTree()} data={props.data} node={selfKey} onDrop={setMeta}>
              <Show when={document.sidebarOpen}><Sidebar /></Show>
            </DragAndDropProvider>
          }
        >
          <div class="flex items-center gap-2 border-b border-border px-3 py-1.5 text-xs text-muted-foreground">
            <EyeIcon class="h-3.5 w-3.5" />
            <span class="font-medium text-foreground">{__("Preview")}</span>
            <span class="hidden sm:inline">{__("Links and actions are disabled")}</span>
            <button
              type="button"
              class="ml-auto flex items-center gap-1.5 rounded-md px-2 py-1 hover:bg-muted hover:text-foreground"
              title={__("Full screen preview with device widths")}
              onClick={openPreview}
            >
              <Maximize2 class="h-3.5 w-3.5" />
              {__("Full screen")}
            </button>
          </div>
          {/* Inline preview: same link/action guard the full-screen frame uses. */}
          <Guarded>{preview()}</Guarded>
          <Show when={document.sidebarOpen}><Sidebar /></Show>
        </Show>
      </div>
      <PreviewModal open={previewOpen()} title={name() || props.data.label} onClose={closePreview} ref={(el) => { frame = el; }}>
        {preview()}
      </PreviewModal>
    </Show>
  );

  const tabs = createMemo(() => [
    { name: `${selfKey}-designer_tab`, label: tabLabel(BrushIcon, __("Designer")), content: designerTab },
    {
      name: `${selfKey}-meta_tab`,
      label: tabLabel(BracesIcon, __("META")),
      content: () => (
        <div class="max-h-[720px] overflow-x-auto">
          <div class="prose contents w-full dark:prose-invert">
            <MarkdownPreview source={`\`\`\`json\n${JSON.stringify(props.metaComponents, null, 2)}\n\`\`\``} />
          </div>
        </div>
      ),
    },
    {
      name: `${selfKey}-clean_tab`,
      label: tabLabel(BrushCleaning, __("Clean")),
      content: () => (
        <div class="max-h-[720px] overflow-x-auto">
          <div class="prose contents w-full dark:prose-invert">
            <Show when={name()}><OrphanColumnsManager document={name()} /></Show>
          </div>
        </div>
      ),
    },
    hasSeo() && { name: `${selfKey}-seo_tab`, label: tabLabel(SearchIcon, __("SEO")), content: () => <SeoTab /> },
    hasTranslations() && {
      name: `${selfKey}-translations_tab`,
      label: tabLabel(LanguagesIcon, __("Translations")),
      content: () => <TranslationsTab metaComponents={metaTree()} />,
    },
  ].filter(Boolean));

  return (
    <ElementStoreContext value={store}>
      <DesignerContext value={context}>
        <BaseFormContext value={{} as any}>
          <div>
            <Prompt
              defaultPrompt="Generate a form that allows me to manage inventory data"
              open={sendingPrompt()}
              onClose={() => setSendingPrompt(false)}
              onComplete={setMeta}
              getCurrentDesign={getCurrentDesign}
            />
            <div class="flex w-full flex-row justify-between px-2 pb-0 pt-2">
              <div>
                <h2 class="text-3xl">{props.data.label}</h2>
                <Show
                  when={draftConflict()}
                  fallback={
                    <Show when={hasUnsavedChanges()}>
                      <div class="mt-1 flex items-center gap-1.5 text-xs text-amber-600">
                        <span class="h-2 w-2 rounded-full bg-amber-500" />
                        <span>{__("Unsaved changes")}</span>
                      </div>
                    </Show>
                  }
                >
                  <div class="mt-1 flex flex-wrap items-center gap-2 text-xs text-destructive">
                    <span>{__("A local draft from an earlier version was found (the server content has changed).")}</span>
                    <button type="button" class="underline" onClick={() => applyDraft(state.conflictDraft)}>{__("Restore anyway")}</button>
                    <button type="button" class="underline" onClick={discardDraft}>{__("Discard")}</button>
                  </div>
                </Show>
              </div>
              <div class="space-x-1">
                <Button variant="secondary" title={__("Undo (Ctrl+Z)")} disabled={!canUndo()} onClick={undo}>
                  <Undo2 />
                </Button>
                <Button variant="secondary" title={__("Redo (Ctrl+Shift+Z)")} disabled={!canRedo()} onClick={redo}>
                  <Redo2 />
                </Button>
                <Button
                  variant="secondary"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (!outer.designerMode) handleChangeMode();
                  }}
                >
                  <DesignerButton />
                </Button>
                <Button variant="secondary" onClick={handleSetMeta}>
                  <BracesIcon class="mr-2" />
                  {__("META")}
                </Button>
                <Button variant="secondary" onClick={() => setSendingPrompt(true)}>
                  <SparkleIcon class="mr-2" />
                  {__("Design AI")}
                </Button>
              </div>
            </div>
            <Tabs data={{ name: selfKey }} asChild={true} canCustomize={false} tabs={tabs()} />
          </div>
        </BaseFormContext>
      </DesignerContext>
    </ElementStoreContext>
  );
}

/**
 * A designer field: the live designer, or — inside another design or a
 * preview — its placeholder (a live designer there would mount its own side
 * panel inside the canvas or the preview frame).
 */
export function Designer(props: DesignerProps) {
  const designer = useDesigner();
  return (
    <Show
      when={designer.designerMode || designer.previewing}
      fallback={<BaseDesigner {...props} />}
    >
      <div>
        <div class="flex w-full flex-row justify-between px-2 pb-0 pt-2">
          <div>
            <h2 class="text-3xl">{props.data.label}</h2>
          </div>
          <div class="pointer-events-none space-x-1">
            <Button variant="secondary"><BrushIcon class="mr-2" />{__("Design")}</Button>
            <Button variant="secondary"><BracesIcon class="mr-2" />{__("META")}</Button>
            <Button variant="secondary"><SparkleIcon class="mr-2" />{__("Design AI")}</Button>
          </div>
        </div>
        <div class="w-full p-2">
          <div class="flex h-[60px] items-center justify-center bg-slate-700/50">
            <h1 class="text-center text-2xl font-bold">{__("Design area")}</h1>
          </div>
        </div>
      </div>
    </Show>
  );
}
