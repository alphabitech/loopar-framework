import { createMemo, For, Show } from "solid-js";
import { useWorkspace } from "@workspace/workspace-context";
import loopar from "loopar";
import MetaComponent from "@meta-component";
import DeskUI from "../chrome/desk-ui";
import { defineLayout } from "../base/define-layout";
import { ViewOptionsScope } from "../base/view-options";
import { PrintHeader, PrintStructure } from "./structure";
import { PrintRecordProvider, indexFields } from "./record";
import { LetterheadBlock, LetterheadFooter } from "./letterhead";
import { usePersist } from "@services/persist-state";
import { PrinterIcon } from "@@tools/icons";
import { __ } from "@global/i18n";

export const PAPER_SIZES = {
  letter: { label: "Letter", css: "letter", width: "8.5in", height: "11in" },
  legal: { label: "Legal", css: "legal", width: "8.5in", height: "14in" },
  a4: { label: "A4", css: "A4", width: "210mm", height: "297mm" },
  // Thermal rolls: narrow paper, small margins, compact type (print.css).
  "receipt 80mm": { label: "Receipt 80 mm", css: "80mm 297mm", width: "80mm", height: "297mm", margin: "3mm", roll: true },
  "receipt 58mm": { label: "Receipt 58 mm", css: "58mm 297mm", width: "58mm", height: "297mm", margin: "2mm", roll: true },
};

const MARGIN = "12mm";
const STANDARD = "standard";

const selectClass =
  "h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground disabled:opacity-60";

const lower = (v?) => (v ? String(v).toLowerCase() : null);

function DesignedFormat(props: { format: Record<string, any> }) {
  const structure = createMemo(() => loopar.utils.JSONparse(props.format.doc_structure, []) || []);
  return <MetaComponent elements={structure()} />;
}

function AutomaticFormat(props: { ctrl: any }) {
  return (
    <>
      <LetterheadBlock />
      <PrintHeader />
      <PrintStructure ctrl={props.ctrl} />
      <LetterheadFooter />
    </>
  );
}

export const PrintLayout = defineLayout("PrintLayout", (props) => {
  const ctrl = props.ctrl;
  const Document: Record<string, any> = ctrl.Document || {};
  const entity = Document.Entity?.name;
  const print: Record<string, any> = Document.print || {};
  const format = print.format || null;
  const formats = print.formats || [];

  const [userPaper, setPaper] = usePersist("print:paper", "letter", { scope: "workspace" });
  const [userOrientation, setOrientation] = usePersist("print:orientation", "portrait", { scope: "workspace" });

  // A format that fixes paper/orientation wins over the user's pick.
  const paper = () => lower(format?.paper_size) || userPaper();
  const orientation = () => lower(format?.orientation) || userOrientation();

  const size = () => PAPER_SIZES[paper()] || PAPER_SIZES.letter;
  const landscape = () => orientation() === "landscape";
  const sheetWidth = () => (landscape() && !size().roll ? size().height : size().width);
  // A roll has no landscape.
  const pageCss = () => `@page { size: ${size().css}${size().roll ? "" : ` ${landscape() ? "landscape" : "portrait"}`}; margin: ${size().margin || MARGIN}; }`;

  const record = {
    Document,
    data: Document.data || {},
    fields: indexFields(ctrl.__STRUCTURE__),
    letterhead: print.letterhead ?? null,
  };

  // Stay in the workspace the sheet is shown in (the portal serves prints too).
  const workspace = useWorkspace();
  const portal = () => workspace.workspace === "portal";
  // A print made for another record keeps that record's URL (core/document/linked-records.ts).
  const owner = Document.printedFor?.entity ? Document.printedFor : { entity, name: Document.name };
  const printUrl = (formatName: string) =>
    `/${portal() ? "portal" : "desk"}/${encodeURIComponent(owner.entity)}/print?name=${encodeURIComponent(owner.name)}&format=${encodeURIComponent(formatName)}`;

  const toolbar = createMemo(() => ({
    // The sheet's Print is the page's primary action (the only filled button).
    printNow: { label: __("Print"), icon: PrinterIcon, primary: true, onClick: () => window.print() },
    printFormat: formats.length > (portal() ? 1 : 0) && Document.name ? {
      render: () => (
        <select aria-label={__("Print format")} class={selectClass} value={format?.name || STANDARD}
          onChange={(e) => loopar.navigate(printUrl(e.currentTarget.value))}>
          {/* The portal offers the designed (customer-facing) formats only. */}
          <Show when={!portal()}><option value={STANDARD}>{__("Standard")}</option></Show>
          <For each={formats}>{(f) => <option value={f.name}>{f.name}{f.is_default ? " (default)" : ""}</option>}</For>
        </select>
      ),
    } : null,
    printPaper: {
      render: () => (
        <select aria-label={__("Paper size")} class={selectClass} value={paper()}
          disabled={!!format?.paper_size} onChange={(e) => setPaper(e.currentTarget.value)}>
          <For each={Object.entries(PAPER_SIZES)}>{([key, p]) => <option value={key}>{p.label}</option>}</For>
        </select>
      ),
    },
    printOrientation: {
      render: () => (
        <select aria-label={__("Orientation")} class={selectClass} value={orientation()}
          disabled={!!format?.orientation} onChange={(e) => setOrientation(e.currentTarget.value)}>
          <option value="portrait">{__("Portrait")}</option>
          <option value="landscape">{__("Landscape")}</option>
        </select>
      ),
    },
  }));

  return (
    <ViewOptionsScope defaults={{ actions: toolbar() }}>
      <DeskUI docRef={ctrl}>
        <style>{pageCss()}</style>
        <div class="lp-print-stage">
          <article
            class="lp-print-sheet"
            data-print-sheet
            data-roll={size().roll ? "" : undefined}
            style={{ "--lp-sheet-width": sheetWidth(), "--lp-page-margin": size().margin || MARGIN }}
          >
            <PrintRecordProvider value={record}>
              <Show when={format} fallback={props.children ?? <AutomaticFormat ctrl={ctrl} />}>
                <DesignedFormat format={format} />
              </Show>
            </PrintRecordProvider>
          </article>
        </div>
      </DeskUI>
    </ViewOptionsScope>
  );
}, { hasSidebar: false, hasHistory: false, canUpdate: false });
