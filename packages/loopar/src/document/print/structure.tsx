import { createMemo, createSignal, For, lazy, Loading, onSettled, Show } from "solid-js";
import loopar from "loopar";
import fileManager from "@@file/file-manager";
// Lazy: this module sits under base-input (read-only fields), so it is on
// every form; the markdown renderer loads only when a value needs it.
const MarkdownPreview = lazy(() => import("../../components/markdown/preview.tsx"));
import { elementsDict } from "@global/element-definition";
import { useDocument } from "../base/document-context";
import { printKind, formatPrintValue, isEmptyValue, isNumericKind } from "./format-value";
import { formatDate } from "@global/format";
import { usePrintRecord } from "./record";

/**
 * The Document being printed: the print record's (a sheet may show a record
 * other than the page's — a signed copy on a website), else the entry's.
 */
function usePrintedDocument() {
  const record = usePrintRecord();
  const document = useDocument();
  return () => record?.Document || document?.Document || {};
}

const SECTION_ELEMENTS = new Set(["tab", "section", "panel"]);

const isTrue = (v?) => loopar.utils.trueValue(v);
const isWritable = (element?) => elementsDict[element]?.def?.isWritable === true || element === "metadata";
const isHidden = (data: Record<string, any> = {}) => isTrue(data.hidden) || isTrue(data.print_hide);

const parseJSON = (value?, fallback?) => {
  if (Array.isArray(value) || (value && typeof value === "object")) return value;
  return loopar.utils.JSONparse(value, fallback);
};

function PrintImages(props: { value: any }) {
  const files = () => (fileManager.getMappedFiles(props.value) || []).filter((f) => f?.src);
  return (
    <Show when={files().length}>
      <div class="lp-images">
        <For each={files()}>{(f) => <img src={f.src} alt={f.name || ""} />}</For>
      </div>
    </Show>
  );
}

function PrintFiles(props: { value: any }) {
  const files = () => (fileManager.getMappedFiles(props.value) || []).filter(Boolean);
  // Linked: on screen the file opens (private files check access on the server).
  return (
    <Show when={files().length}>
      <span>
        <For each={files()}>
          {(f, i) => (
            <span>
              {i() > 0 && ", "}
              <Show when={f.src} fallback={f.name}>
                <a href={f.src} target="_blank" rel="noopener noreferrer" class="underline underline-offset-2">{f.name || f.src}</a>
              </Show>
            </span>
          )}
        </For>
      </span>
    </Show>
  );
}

function PrintKeyValue(props: { value: any }) {
  const rows = () => (parseJSON(props.value, []) || []).filter((r) => r && (r.name ?? r.label) != null);
  return (
    <Show when={rows().length}>
      <dl class="lp-keyvalue">
        <For each={rows()}>
          {(r) => (
            <div>
              <dt>{String(r.name ?? r.label)}</dt>
              <dd>{r.value != null ? String(r.value) : ""}</dd>
            </div>
          )}
        </For>
      </dl>
    </Show>
  );
}

export function PrintValue(props: { element?: string; data?: Record<string, any>; value?: any }) {
  const Document = usePrintedDocument();
  const data = () => props.data || {};
  const kind = () => printKind(props.element, data());
  const empty = () => isEmptyValue(props.value);
  const text = () => formatPrintValue(kind(), props.value, { data: data(), titles: Document()?.linkTitles, currency: Document()?.data?.currency });

  return (
    <>{(() => {
      switch (kind()) {
        case "skip": return null;
        case "images": return empty() ? null : <PrintImages value={props.value} />;
        case "files": return empty() ? null : <PrintFiles value={props.value} />;
        case "keyvalue": return empty() ? null : <PrintKeyValue value={props.value} />;
        case "markdown":
          return empty() ? null : (
            <div class="lp-markdown">
              <Loading fallback={<div class="whitespace-pre-wrap">{String(props.value)}</div>}>
                <MarkdownPreview source={String(props.value)} />
              </Loading>
            </div>
          );
        default:
          return text() == null ? null : <span class={isNumericKind(kind()) ? "lp-num" : undefined}>{text()}</span>;
      }
    })()}</>
  );
}

function childColumns(el?, names = null) {
  const structure = parseJSON(el.__META__?.Entity?.doc_structure, []) || [];
  const fields = [];
  const walk = (nodes?) => nodes.forEach((n) => {
    if (!n?.element) return;
    if (isWritable(n.element)) {
      const kind = printKind(n.element, n.data);
      if (n.data?.name && !isHidden(n.data) && !["skip", "table", "images", "files", "keyvalue", "markdown"].includes(kind)) {
        fields.push({ element: n.element, data: n.data, kind });
      }
    } else if (n.elements) {
      walk(n.elements);
    }
  });
  walk(structure);

  if (names?.length) {
    const byName = new Map(fields.map((f) => [f.data.name, f]));
    return names.map((n) => byName.get(n)).filter(Boolean);
  }

  const listed = fields.filter((f) => isTrue(f.data.in_list_view));
  return listed.length ? listed : fields;
}

export function PrintTable(props: { el: any; value: any; columns?: string[] | null }) {
  const Document = usePrintedDocument();
  const rows = () => parseJSON(props.value, []) || [];
  const columns = createMemo(() => childColumns(props.el, props.columns ?? null));

  return (
    <Show when={rows().length && columns().length}>
      <table class="lp-table">
        <thead>
          <tr>
            <For each={columns()}>
              {(c) => <th class={isNumericKind(c.kind) ? "lp-num" : undefined}>{c.data.label || loopar.utils.Capitalize(c.data.name)}</th>}
            </For>
          </tr>
        </thead>
        <tbody>
          <For each={rows()}>
            {(row) => (
              <tr>
                <For each={columns()}>
                  {(c) => (
                    <td class={isNumericKind(c.kind) ? "lp-num" : undefined}>
                      {formatPrintValue(c.kind, row[c.data.name], { data: c.data, titles: Document()?.linkTitles, currency: Document()?.data?.currency }) ?? ""}
                    </td>
                  )}
                </For>
              </tr>
            )}
          </For>
        </tbody>
      </table>
    </Show>
  );
}

function hasContent(el?, values?) {
  if (!el?.element || isHidden(el.data)) return false;
  if (isWritable(el.element)) {
    const kind = printKind(el.element, el.data);
    if (kind === "skip") return false;
    const value = values[el.data?.name];
    if (kind === "bool") return value !== undefined && value !== null;
    if (kind === "table") return (parseJSON(value, []) || []).length > 0;
    return !isEmptyValue(value);
  }
  return (el.elements || []).some((child) => hasContent(child, values));
}

function Field(props: { el: any; value: any }) {
  const data = () => props.el.data || {};
  const element = () => props.el.element;
  const wide = () => ["textarea", "markdown_input", "metadata", "image_input"].includes(element());

  return (
    <Show
      when={element() !== "form_table"}
      fallback={
        <div class="lp-block">
          <Show when={data().label}><div class="lp-label">{data().label}</div></Show>
          <PrintTable el={props.el} value={props.value} />
        </div>
      }
    >
      <div class={wide() ? "lp-field lp-wide" : "lp-field"}>
        <div class="lp-label">{data().label || loopar.utils.Capitalize(data().name || "")}</div>
        <div class={element() === "textarea" ? "lp-value lp-multiline" : "lp-value"}>
          <PrintValue element={element()} data={data()} value={props.value} />
        </div>
      </div>
    </Show>
  );
}

function Node(props: { el: any; values: Record<string, any> }) {
  const data = () => props.el.data || {};
  const element = () => props.el.element;
  const children = () => (props.el.elements || []).filter((child) => hasContent(child, props.values));
  const body = () => <For each={children()}>{(child) => <Node el={child} values={props.values} />}</For>;
  const sectionTitle = () => data().title || data().label;

  return (
    <Show when={hasContent(props.el, props.values)}>
      {(() => {
        if (isWritable(element())) return <Field el={props.el} value={props.values[data().name]} />;
        if (element() === "row") {
          return <div class="lp-row" style={{ "--lp-cols": String(Math.max(children().length, 1)) }}>{body()}</div>;
        }
        if (SECTION_ELEMENTS.has(element()) && sectionTitle()) {
          return (
            <section class="lp-section">
              <h3 class="lp-section-title">{sectionTitle()}</h3>
              <div class="lp-stack">{body()}</div>
            </section>
          );
        }
        return <div class="lp-stack">{body()}</div>;
      })()}
    </Show>
  );
}

export function PrintStructure(props: { ctrl?: any }) {
  const document = useDocument();
  const ctrl = () => props.ctrl || document?.ctrl;
  const values = () => ctrl()?.Document?.data || {};
  const structure = () => ctrl()?.__STRUCTURE__ || [];

  return (
    <div class="lp-stack">
      <For each={structure()}>{(el) => <Node el={el} values={values()} />}</For>
    </div>
  );
}

export function PrintHeader(props: { title?: any; subtitle?: any; children?: any }) {
  const Document = usePrintedDocument();
  const entity = () => Document().Entity?.name;
  // Client-only: "today" on the server may not be today in the browser (hydration).
  // A frozen copy (Document.printedAt) keeps the day it was made.
  const [date, setDate] = createSignal("");
  onSettled(() => {
    const at = Document().printedAt;
    setDate(formatDate(at ? new Date(at) : new Date(), "medium"));
  });

  return (
    <header class="lp-header">
      <div>
        <div class="lp-title">{props.title ?? entity()}</div>
        <Show when={props.subtitle ?? Document().name}>
          <div class="lp-subtitle">{props.subtitle ?? Document().name}</div>
        </Show>
      </div>
      <div class="lp-header-aside">
        {props.children ?? <span>{date()}</span>}
      </div>
    </header>
  );
}
