import { createMemo, createSignal, For, Show } from "solid-js";
import loopar from "loopar";
import { DownloadIcon, FileUpIcon, Loader2 } from "@@tools/icons";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@cn/components/ui/dialog";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@cn/components/ui/select";
import { Button } from "@cn/components/ui/button";
import { useWorkspace } from "@workspace/workspace-context";
import { parseCsv, toCsv, csvFileName } from "@global/csv";
import { isImportableField, matchImportColumn, MAX_IMPORT_ROWS } from "@global/list-import";
import { __ } from "@global/i18n";
import { useTable } from "./table-context";
import { downloadText } from "./list-url";

const SKIP = "__skip__";
const MAX_FILE_BYTES = 10 * 1024 * 1024;

type ImportFile = { name: string; header: string[]; rows: string[][] };

/**
 * Import of records into the list from a CSV file (`{Entity}/import`,
 * global/list-import.ts): pick the file, check which field each column
 * fills, validate without writing, then import. Rows fail on their own; the
 * ones that failed can be downloaded, fixed and imported again.
 */
export function ImportDialog(props: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const table = useTable();
  const workspace = useWorkspace();
  const entity = () => table.Document?.Entity?.name;
  let input: HTMLInputElement | undefined;

  const fields = createMemo(() => {
    const seen = new Set<string>();
    return table.baseColumns()
      .filter((el) => el?.data?.name && !el.isCustom && isImportableField(el) && !seen.has(el.data.name) && seen.add(el.data.name))
      .map((el) => ({ name: el.data.name as string, label: (el.data.label || el.data.name) as string, required: [1, "1", true, "true"].includes(el.data.required) }));
  });

  const [file, setFile] = createSignal<ImportFile | null>(null, { ownedWrite: true });
  const [mapping, setMapping] = createSignal<(string | null)[]>([], { ownedWrite: true });   // field name (or null) per file column
  const [mode, setMode] = createSignal("insert", { ownedWrite: true });
  const [busy, setBusy] = createSignal<string | null>(null, { ownedWrite: true });           // "validate" | "import"
  const [result, setResult] = createSignal<any>(null, { ownedWrite: true });
  const [issue, setIssue] = createSignal<string | null>(null, { ownedWrite: true });

  const reset = () => { setFile(null); setMapping([]); setResult(null); setIssue(null); if (input) input.value = ""; };

  const pick = async (picked?: File) => {
    setResult(null);
    setIssue(null);
    if (!picked) return;
    if (picked.size > MAX_FILE_BYTES) return setIssue(__("The file is too large (10 MB at most)."));

    const [header = [], ...rows] = parseCsv(await picked.text());
    if (!header.length || !rows.length) return setIssue(__("The file has no rows to import."));
    if (rows.length > MAX_IMPORT_ROWS) return setIssue(__("An import takes up to {0} rows; this file has {1}.", [MAX_IMPORT_ROWS, rows.length]));

    // Each field is filled by one column: the first whose header matches.
    const taken = new Set<string>();
    const auto = header.map((text) => {
      const name = matchImportColumn(text, fields());
      if (!name || taken.has(name)) return null;
      taken.add(name);
      return name;
    });
    setFile({ name: picked.name, header, rows });
    setMapping(auto);
  };

  const mapColumn = (index: number, name: string | null) => {
    setResult(null);
    // A field moved to this column leaves the one it had.
    setMapping((current) => current.map((value, i) => (i === index ? name : value === name ? null : value)));
  };

  const mapped = () => mapping().filter(Boolean);
  const missing = () => fields().filter((f) => f.required && f.name !== "name" && !mapped().includes(f.name));

  const send = async (dryRun: boolean) => {
    setBusy(dryRun ? "validate" : "import");
    setIssue(null);
    try {
      const records = file().rows.map((row) => Object.fromEntries(
        mapping().map((name, i) => (name ? [name, row[i] ?? ""] : null)).filter(Boolean),
      ));
      const response = await loopar.call(entity(), "import", { body: { records, mode: mode(), dry_run: dryRun ? 1 : 0 }, freeze: false, notifyError: false });
      setResult(response);
      if (!dryRun && (response.created || response.updated)) workspace.refresh();
    } catch (e) {
      setIssue(e?.message || __("The import could not be done."));
    } finally {
      setBusy(null);
    }
  };

  const downloadTemplate = () => downloadText(csvFileName(`${entity()} template`), toCsv([fields().map((f) => f.label)]));

  /** The rows that failed, as they came, plus why: fix them and import that file. */
  const downloadFailed = () => {
    const f = file();
    const failed = (result()?.issues || []).map((i) => [...(f.rows[i.row - 2] || []), i.message]);
    downloadText(csvFileName(`${entity()} import errors`), toCsv([[...f.header, __("Error")], ...failed]));
  };

  const done = () => !!result() && !result().dry_run;

  return (
    <Dialog open={props.open} onOpenChange={(next) => { if (!next) reset(); props.onOpenChange(next); }}>
      <DialogContent class="max-h-[85vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle class="flex items-center gap-2"><FileUpIcon class="size-4" />{__("Import {0}", [__(entity())])}</DialogTitle>
          <DialogDescription>
            {__("Records from a CSV file. The first row holds the column names; each record is saved as if it were typed in the form.")}
          </DialogDescription>
        </DialogHeader>

        <div class="flex flex-wrap items-center gap-2">
          <input
            ref={(el) => { input = el; }} type="file" accept=".csv,text/csv,text/plain" class="hidden"
            onChange={(e) => pick(e.currentTarget.files?.[0])}
          />
          <Button type="button" variant="outline" class="h-9 gap-1" onClick={() => input?.click()}>
            <FileUpIcon class="size-4" />
            {file() ? __("Choose another file") : __("Choose a file")}
          </Button>
          <Show when={file()} fallback={<div class="flex-1" />}>
            <span class="min-w-0 flex-1 truncate text-sm text-muted-foreground">{file().name} · {__("{0} rows", [file().rows.length])}</span>
          </Show>
          <Button type="button" variant="ghost" class="h-9 gap-1" onClick={downloadTemplate} title={__("An empty file with this list's columns")}>
            <DownloadIcon class="size-4" />
            {__("Template")}
          </Button>
        </div>

        <Show when={issue()}><p class="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm">{issue()}</p></Show>

        <Show when={file()}>
          {(f) => (
            <>
              <div class="rounded-md border">
                <div class="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)] gap-2 border-b bg-muted/40 px-3 py-2 text-xs font-medium text-muted-foreground">
                  <span>{__("Column in the file")}</span>
                  <span>{__("First value")}</span>
                  <span>{__("Field")}</span>
                </div>
                <div class="max-h-64 overflow-y-auto">
                  <For each={f().header}>{(text, i) => (
                    <div class="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)] items-center gap-2 border-b px-3 py-1.5 text-sm last:border-b-0">
                      <span class="truncate font-medium">{text || `#${i() + 1}`}</span>
                      <span class="truncate text-muted-foreground">{f().rows[0]?.[i()] ?? ""}</span>
                      <Select value={mapping()[i()] || SKIP} onValueChange={(name) => mapColumn(i(), name === SKIP ? null : name)}>
                        <SelectTrigger class="h-8"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value={SKIP}>{__("Don't import")}</SelectItem>
                          <For each={fields()}>{(field) => <SelectItem value={field.name}>{__(field.label)}{field.required ? " *" : ""}</SelectItem>}</For>
                        </SelectContent>
                      </Select>
                    </div>
                  )}</For>
                </div>
              </div>

              <Show when={missing().length > 0 && mode() === "insert"}>
                <p class="text-xs text-muted-foreground">
                  {__("Required fields without a column: {0}. New records need them unless they have a default.", [missing().map((m) => __(m.label)).join(", ")])}
                </p>
              </Show>

              <div class="flex flex-wrap items-center gap-2">
                <Select value={mode()} onValueChange={(next) => { setMode(next); setResult(null); }}>
                  <SelectTrigger class="h-9 w-72"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="insert">{__("Create new records")}</SelectItem>
                    <SelectItem value="upsert">{__("Create, and update the ones whose Name exists")}</SelectItem>
                  </SelectContent>
                </Select>
                <div class="flex-1" />
                <Button type="button" variant="outline" class="h-9" disabled={!mapped().length || !!busy()} onClick={() => send(true)}>
                  <Show when={busy() === "validate"}><Loader2 class="mr-1 size-4 animate-spin" /></Show>
                  {__("Validate")}
                </Button>
                <Button type="button" class="h-9" disabled={!mapped().length || !!busy() || done()} onClick={() => send(false)}>
                  <Show when={busy() === "import"}><Loader2 class="mr-1 size-4 animate-spin" /></Show>
                  {__("Import")}
                </Button>
              </div>
            </>
          )}
        </Show>

        <Show when={result()}>
          {(r) => (
            <div class="rounded-md border p-3 text-sm">
              <div class="font-medium">{r().dry_run ? __("Validation (nothing was written)") : __("Import finished")}</div>
              <div class="mt-1 flex flex-wrap gap-x-4 gap-y-1 tabular-nums text-muted-foreground">
                <span>{r().dry_run ? __("Would create: {0}", [r().created]) : __("Created: {0}", [r().created])}</span>
                <span>{r().dry_run ? __("Would update: {0}", [r().updated]) : __("Updated: {0}", [r().updated])}</span>
                <span class={r().failed ? "text-destructive" : ""}>{__("With errors: {0}", [r().failed])}</span>
              </div>
              <Show when={r().issues?.length > 0}>
                <ul class="mt-2 max-h-40 space-y-1 overflow-y-auto border-t pt-2 text-xs">
                  <For each={r().issues}>{(i: any) => (
                    <li><span class="font-medium tabular-nums">{__("Row {0}", [i.row])}:</span> {i.message}</li>
                  )}</For>
                </ul>
                <Show when={r().failed > r().issues.length}>
                  <p class="mt-1 text-xs text-muted-foreground">{__("Showing the first {0} errors.", [r().issues.length])}</p>
                </Show>
                <Button type="button" variant="ghost" class="mt-2 h-8 gap-1 px-2" onClick={downloadFailed}>
                  <DownloadIcon class="size-4" />
                  {__("Download the rows with errors")}
                </Button>
              </Show>
            </div>
          )}
        </Show>
      </DialogContent>
    </Dialog>
  );
}
