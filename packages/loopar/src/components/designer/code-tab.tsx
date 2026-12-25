import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import loopar from "loopar";
import { useDocument } from "@loopar/document";
import { award } from "@context/permissions";
import { Button } from "@cn/components/ui/button";
import { cn } from "@cn/lib/utils";
import { Loader2Icon, LockIcon, Maximize2Icon, Minimize2Icon, RefreshCcwDotIcon, SaveIcon } from "lucide-react";
import { __ } from "@global/i18n";

// Monaco: loaded when the tab opens, not with the designer, and only in the browser.
const CodeEditor = import.meta.env.SSR ? () => null : lazy(() => import("./code-editor.tsx"));

type CodeFile = {
  file: string;
  group: string;
  editable: boolean;
  exists: boolean;
  content: string;
  hash: string;
};
/** An unsaved edit, and the content (its hash) it was made on. */
type Draft = { content: string; hash: string };
/** `more`: how many others there are after it. */
type Issue = { message: string; line: number; column: number; more?: number };
/** A server file that doesn't load with the saved code. */
type Problem = { app: string; file: string; message: string };

/** The files by what they are (core/document/entity-code.ts), in this order. */
const GROUPS = [
  { name: "form", label: "Form" },
  { name: "model", label: "Model" },
  { name: "controller", label: "Controller" },
  { name: "view", label: "Views" },
];

/**
 * True when what is being designed has source files this user may read. A new
 * document has none until it is saved: that is what writes them.
 */
export function useHasCode(field?: string) {
  const { Document } = useDocument();
  return field === "doc_structure" && !!Document?.name && !Document.isNew && !!Document.Entity?.is_source && award("Entity", "code");
}

const draftsKey = (document: string) => `loopar-code-drafts:${document}`;

// Saving a new file reloads the page (Vite): the other files' edits stay here.
function readDrafts(document: string): Record<string, Draft> {
  try {
    return JSON.parse(window.sessionStorage.getItem(draftsKey(document)) || "{}") || {};
  } catch { return {}; }
}

function writeDrafts(document: string, drafts: Record<string, Draft>) {
  try {
    if (Object.keys(drafts).length) window.sessionStorage.setItem(draftsKey(document), JSON.stringify(drafts));
    else window.sessionStorage.removeItem(draftsKey(document));
  } catch { /* private mode: the edits live while the tab is open */ }
}

/**
 * The designer's "Code" tab: the source files of the document being designed.
 * Each is saved on its own, apart from the design. Client files (its form and
 * views) show at once; the model and the controller run once applied, which
 * starts the core again. The definition is the designer's: it only shows.
 */
export function CodeTab() {
  const { name } = useDocument();
  return name ? <DocumentCode key={name} document={name} /> : null;
}

function DocumentCode({ document }: { document: string }) {
  const [files, setFiles] = useState<CodeFile[] | null>(null);
  // The document's folder, from the project's root.
  const [folder, setFolder] = useState("");
  const [failed, setFailed] = useState("");
  const [chosen, setGroup] = useState("");
  // The file open in each group (the first one until another is picked).
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() => readDrafts(document));
  const [issues, setIssues] = useState<Record<string, Issue>>({});
  const [conflicts, setConflicts] = useState<Record<string, Draft>>({});
  // Grows when the text in the editor has to be replaced: loaded again, discarded.
  const [revision, setRevision] = useState(0);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const checkRef = useRef<(() => Promise<Issue[]>) | null>(null);
  const [fullScreen, setFullScreen] = useState(false);
  // Server files saved and not running yet, whoever saved them.
  const [unapplied, setUnapplied] = useState<string[]>([]);
  const [applying, setApplying] = useState(false);
  const [problems, setProblems] = useState<Problem[]>([]);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  const load = useCallback(() => {
    loopar.call("Entity", "code", {
      query: { name: document },
      freeze: false,
      notifyError: false,
      success: (r?) => { setFailed(""); setFolder(r?.folder || ""); setFiles(r?.files || []); setUnapplied(r?.unapplied || []); setRevision((n) => n + 1); },
      error: (e?) => setFailed(e?.message || __("The code could not be read.")),
    });
  }, [document]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { writeDrafts(document, drafts); }, [document, drafts]);

  // Over the whole page: it doesn't scroll behind, and Escape leaves (inside
  // the editor, Escape is the editor's: it closes its suggestions).
  useEffect(() => {
    if (!fullScreen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setFullScreen(false); };
    const { overflow } = window.document.body.style;
    window.addEventListener("keydown", onKey);
    window.document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      window.document.body.style.overflow = overflow;
    };
  }, [fullScreen]);

  const canSave = award("Entity", "saveCode");
  const canApply = award("Entity", "applyCode");

  const groups = GROUPS.filter((g) => files?.some((f) => f.group === g.name));
  // First what is written most: its form, or the page.
  const group = chosen || ["form", "view", "model"].find((name) => groups.some((g) => g.name === name)) || groups[0]?.name;
  const inGroup = (files || []).filter((f) => f.group === group);
  const current = inGroup.find((f) => f.file === picked[group]) || inGroup[0];
  const draft = current ? drafts[current.file] : undefined;
  const issue = current ? issues[current.file] : undefined;
  const conflict = current ? conflicts[current.file] : undefined;
  const editable = !!current?.editable && canSave;

  const without = <T,>(all: Record<string, T>, file: string) => {
    const { [file]: _gone, ...rest } = all;
    return rest;
  };

  const edit = (file: CodeFile, content: string) => {
    setIssues((all) => (all[file.file] ? without(all, file.file) : all));
    setDrafts((all) => (content === file.content
      ? without(all, file.file)
      : { ...all, [file.file]: { content, hash: all[file.file]?.hash ?? file.hash } }));
  };

  const discard = (file: string) => {
    setRevision((n) => n + 1);
    setDrafts((all) => without(all, file));
    setIssues((all) => without(all, file));
    setConflicts((all) => without(all, file));
  };

  /**
   * Nothing with errors is saved. A syntax error is refused by the server; a
   * type error here, where the types are: a field that doesn't exist reads as
   * empty without a word, and shows up much later, in someone's record.
   */
  const save = async (file: CodeFile, sent: Draft) => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    // A check that can't run doesn't keep anyone from saving.
    const errors = await checkRef.current?.().catch(() => []) ?? [];
    if (errors.length) {
      setIssues((all) => ({ ...all, [file.file]: { ...errors[0], more: errors.length - 1 } }));
      savingRef.current = false;
      setSaving(false);
      return;
    }
    loopar.call("Entity", "saveCode", {
      query: { name: document },
      body: { file: file.file, content: sent.content, hash: sent.hash },
      notifyError: false,
      success: (r?) => {
        if (r?.issue) return setIssues((all) => ({ ...all, [file.file]: r.issue }));
        if (r?.conflict) return setConflicts((all) => ({ ...all, [file.file]: r.conflict }));

        setFiles((all) => all.map((f) => (f.file === file.file ? { ...f, exists: true, content: sent.content, hash: r.hash } : f)));
        setIssues((all) => without(all, file.file));
        setConflicts((all) => without(all, file.file));
        setUnapplied(r.unapplied || []);
        setProblems([]);
        setDrafts((all) => {
          const now = all[file.file];
          // Typed while it was being saved: still unsaved, over what was just written.
          const next = now && now.content !== sent.content
            ? { ...all, [file.file]: { content: now.content, hash: r.hash } }
            : without(all, file.file);
          // Now, not in the effect: a new file reloads the page right away.
          writeDrafts(document, next);
          return next;
        });
        loopar.notify(r.needs_build ? __("Saved. Build the client to publish the change.") : __("Code saved"), r.needs_build ? "warning" : "success");
      },
      error: (e?) => loopar.notify(e?.message || __("The code could not be saved."), "error"),
      always: () => { savingRef.current = false; setSaving(false); },
    });
  };

  /** Waits for the core that comes after `run` to answer. */
  const waitForCore = async (run: string) => {
    for (let left = 90; left > 0 && mounted.current; left--) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      try {
        const r = await loopar.call("Entity", "code", { query: { name: document }, freeze: false, notifyError: false });
        if (r?.run && r.run !== run) return true;
      } catch { /* not listening yet */ }
    }
    return false;
  };

  const apply = async () => {
    setApplying(true);
    setProblems([]);
    try {
      const r = await loopar.call("Entity", "applyCode", { freeze: false, notifyError: false });
      if (!r?.applied) return setProblems(r?.problems || []);
      const back = await waitForCore(r.run);
      if (!mounted.current) return;
      if (back) {
        load();
        loopar.notify(__("Changes applied"), "success");
      } else loopar.notify(__("The server is taking long to start again. Check its log."), "error");
    } catch (e) {
      loopar.notify(e?.message || __("The changes could not be applied."), "error");
    } finally {
      if (mounted.current) setApplying(false);
    }
  };

  // A template is saved as it is; a file that exists, once it was edited.
  const pending: Draft | null = !current || !editable ? null
    : draft ?? (current.exists ? null : { content: current.content, hash: "" });

  if (failed) {
    return (
      <div className="flex items-center gap-3 p-4 text-sm text-destructive">
        {failed}
        <Button type="button" variant="secondary" size="sm" onClick={load}>{__("Retry")}</Button>
      </div>
    );
  }
  if (!files) return <p className="p-4 text-sm text-muted-foreground">{__("Loading…")}</p>;

  return (
    <div className={fullScreen ? "fixed inset-0 z-[100] flex flex-col bg-background" : "overflow-hidden rounded border border-border"}>
      <div className="flex shrink-0 flex-wrap items-center gap-1 border-b border-border p-1.5">
        {fullScreen && <span className="px-2 text-sm font-semibold">{document}</span>}
        {groups.map((g) => {
          const unsaved = files.some((f) => f.group === g.name && drafts[f.file]);
          return (
            <button
              key={g.name}
              type="button"
              aria-pressed={g.name === group}
              className={cn(
                "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground",
                g.name === group && "bg-muted font-medium text-foreground"
              )}
              onClick={() => setGroup(g.name)}
            >
              {__(g.label)}
              {unsaved && <span className="h-2 w-2 rounded-full bg-amber-500" title={__("Unsaved changes")} />}
            </button>
          );
        })}
        <div className="ml-auto flex items-center gap-2">
          {draft && (
            <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={() => discard(current.file)}>
              {__("Discard")}
            </Button>
          )}
          {editable && (
            <Button type="button" size="sm" disabled={!pending || saving} title={__("Save (Ctrl+S)")} onClick={() => save(current, pending)}>
              <SaveIcon className="mr-2 h-4 w-4" />
              {current.exists ? __("Save code") : __("Create file")}
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            title={fullScreen ? __("Exit full screen") : __("Full screen")}
            aria-label={fullScreen ? __("Exit full screen") : __("Full screen")}
            onClick={() => setFullScreen(!fullScreen)}
          >
            {fullScreen ? <Minimize2Icon className="h-4 w-4" /> : <Maximize2Icon className="h-4 w-4" />}
          </Button>
        </div>
      </div>

      {(unapplied.length > 0 || applying) && (
        <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-border bg-amber-500/10 px-3 py-2 text-xs">
          <span className="min-w-0 flex-1" title={unapplied.join("\n")}>
            {applying
              ? __("Checking the apps and starting the server again…")
              : canApply
                ? __("Server code saved, not running yet. Applying it starts the server again, for every site.")
                : __("Server code saved, not running yet: it will when the server starts again.")}
          </span>
          {canApply && (
            <Button type="button" size="sm" variant="secondary" disabled={applying || saving} onClick={apply}>
              {applying ? <Loader2Icon className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCcwDotIcon className="mr-2 h-4 w-4" />}
              {__("Apply changes")}
            </Button>
          )}
        </div>
      )}
      {problems.length > 0 && (
        <div role="alert" className="max-h-40 shrink-0 overflow-y-auto border-b border-border px-3 py-2 text-xs text-destructive">
          <p>{__("Not applied: the server goes on with the previous code, because these files don't load.")}</p>
          <ul className="mt-1 font-mono">
            {problems.map((p) => <li key={`${p.file}:${p.message}`} className="break-words">{p.file} — {p.message}</li>)}
          </ul>
        </div>
      )}

      {!current ? (
        <p className="p-4 text-sm text-muted-foreground">{__("This document has no source files.")}</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 shrink-0 border-b border-border px-3 py-1.5 text-xs text-muted-foreground">
            {inGroup.length > 1 ? (
              <select
                aria-label={__("File")}
                className="max-w-full rounded border border-border bg-background px-2 py-1 font-mono text-foreground"
                value={current.file}
                onChange={(e) => setPicked((all) => ({ ...all, [group]: e.target.value }))}
              >
                {inGroup.map((f) => <option key={f.file} value={f.file}>{f.file}{drafts[f.file] ? " •" : ""}</option>)}
              </select>
            ) : <span className="font-mono text-foreground">{current.file}</span>}
            {!editable && <span className="flex items-center gap-1"><LockIcon className="h-3 w-3" /> {__("Read only")}</span>}
            {!current.exists && <span>{__("Not created yet: this is its starting point.")}</span>}
          </div>

          {conflict && (
            <div className="flex flex-wrap items-center gap-3 border-b border-border px-3 py-2 text-xs text-destructive">
              <span>{__("This file changed on disk since you started editing it. Nothing was saved.")}</span>
              <button type="button" className="underline" onClick={() => { discard(current.file); load(); }}>{__("Load the file on disk")}</button>
              <button type="button" className="underline" onClick={() => save(current, { content: pending?.content ?? current.content, hash: conflict.hash })}>{__("Replace it with mine")}</button>
            </div>
          )}
          {issue && (
            <div className="border-b border-border px-3 py-2 font-mono text-xs text-destructive">
              {__("Not saved.")} {issue.line}:{issue.column} — {issue.message}
              {issue.more > 0 && ` (+${issue.more})`}
            </div>
          )}

          <Suspense fallback={<div className="h-[calc(65vh+2rem)]" />}>
            <CodeEditor
              key={current.file}
              document={document}
              file={`${folder}/${current.file}`}
              value={draft?.content ?? current.content}
              revision={revision}
              readOnly={!editable}
              project={editable ? (current.file.startsWith("client/") ? "client" : "server") : null}
              fill={fullScreen}
              issue={issue}
              onChange={(content) => edit(current, content)}
              onSave={(content) => {
                if (!editable || (current.exists && content === current.content)) return;
                save(current, { content, hash: draft?.hash ?? current.hash });
              }}
              checkRef={checkRef}
            />
          </Suspense>
        </>
      )}
    </div>
  );
}
