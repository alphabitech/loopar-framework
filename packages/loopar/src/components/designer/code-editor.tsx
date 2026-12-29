import { useEffect, useRef, useState, type RefObject } from "react";
import { CircleXIcon, TriangleAlertIcon } from "lucide-react";
import { __ } from "@global/i18n";
import { monaco, type CodeProject, uriOf, applyTheme, checkTypes, colorNow, loadTypes, typeErrors, importsOf, type TypeIssue } from "./monaco.ts";

/**
 * A source file in Monaco, for the designer's "Code" tab. Loaded when the tab
 * opens. Mount one per file (`key`): its undo history is the file's own.
 */

type Props = {
  /** The document the file belongs to, and the file's path from the project's root. */
  document: string;
  file: string;
  /** The text it starts with. Later ones replace what is written only with a new `revision`. */
  value: string;
  revision?: number;
  readOnly?: boolean;
  /** Whose types it is checked with; without it, only the syntax is. */
  project?: CodeProject | null;
  /** The designer is full screen: almost all of it. */
  tall?: boolean;
  /** Where the last save found a mistake: the cursor goes there. */
  issue?: { line: number; column: number } | null;
  onChange?: (value: string) => void;
  /** Takes the text as it is: the last keys may not have been rendered yet. */
  onSave?: (value: string) => void;
  /** Filled with a function that checks the text as it is and gives its type errors. */
  checkRef?: RefObject<(() => Promise<TypeIssue[]>) | null>;
};

/** How long after the last key the types of a new import are asked for. */
const IMPORTS_DELAY = 600;
/** Monaco starts checking half a second after the last key. */
const CHECK_DELAY = 550;

export default function CodeEditor({ document: name, file, value, revision = 0, readOnly = false, project = null, tall = false, issue = null, onChange, onSave, checkRef }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const external = useRef(false);
  const latest = useRef({ onChange, onSave });
  latest.current = { onChange, onSave };
  const [types, setTypes] = useState<"loading" | "ready" | "failed">("loading");
  const [checking, setChecking] = useState(false);
  const [problems, setProblems] = useState({ errors: 0, warnings: 0 });

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    applyTheme();
    const uri = uriOf(file);
    monaco.editor.getModel(uri)?.dispose();
    const model = monaco.editor.createModel(value, undefined, uri);
    model.updateOptions({ tabSize: 2, insertSpaces: true });
    colorNow(model);
    const code = monaco.editor.create(element, {
      model,
      readOnly,
      automaticLayout: true,
      fixedOverflowWidgets: true,
      fontSize: 13,
      fontFamily: "'JetBrains Mono', 'Fira Code', ui-monospace, monospace",
      minimap: { enabled: false },
      padding: { top: 8 },
      quickSuggestions: { other: true, strings: true, comments: false },
      scrollBeyondLastLine: false,
      wordBasedSuggestions: "off",
      wordWrap: "on",
      // At the edges the page scrolls on.
      scrollbar: { alwaysConsumeMouseWheel: false },
    });
    editor.current = code;

    // The page's own shortcuts (the designer deletes the selected element with
    // Backspace, the form saves with Ctrl+S) never see what is typed here.
    const keep = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "s") {
        e.preventDefault();
        latest.current.onSave?.(model.getValue());
      }
      e.stopPropagation();
    };
    element.addEventListener("keydown", keep);

    const dark = new MutationObserver(applyTheme);
    dark.observe(window.document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme"] });

    let live = true;
    let asked = "";
    let typesReady = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let checkTimer: ReturnType<typeof setTimeout> | undefined;
    let turn = 0;
    // "No problems" is only said of the text that was checked.
    const check = () => {
      const mine = ++turn;
      setChecking(true);
      clearTimeout(checkTimer);
      checkTimer = setTimeout(() => {
        typeErrors(model).catch(() => {}).then(() => { if (live && mine === turn) setChecking(false); });
      }, CHECK_DELAY);
    };
    const syncTypes = async () => {
      const content = model.getValue();
      const imports = importsOf(content);
      if (asked && imports === asked.slice(1)) return;
      asked = `:${imports}`;
      try {
        const use = await loadTypes(name, file, content, project);
        if (!live) return;
        use();
        checkTypes(true);
        typesReady = true;
        setTypes("ready");
        check();
      } catch {
        if (live) setTypes("failed");
      }
    };
    checkTypes(false);
    let synced = project ? syncTypes() : Promise.resolve();
    // Without its types (they could not be loaded) nothing can be said of it.
    if (checkRef) checkRef.current = async () => {
      if (!project) return [];
      clearTimeout(timer);
      await synced;
      await (synced = syncTypes());
      return live && typesReady ? typeErrors(model) : [];
    };

    const listeners = [
      model.onDidChangeContent((e) => {
        if (!external.current) latest.current.onChange?.(model.getValue());
        if (!project) return;
        check();
        clearTimeout(timer);
        timer = setTimeout(() => { synced = syncTypes(); }, IMPORTS_DELAY);
        // An opened string takes a value of its type: a field, an option.
        if (!external.current && /^(['"])\1?$/.test(e.changes[0]?.text)) {
          setTimeout(() => live && code.trigger("code-tab", "editor.action.triggerSuggest", {}), 0);
        }
      }),
      monaco.editor.onDidChangeMarkers((changed) => {
        if (!changed.some((u) => u.toString() === uri.toString())) return;
        const markers = monaco.editor.getModelMarkers({ resource: uri });
        const count = (severity: monaco.MarkerSeverity) => markers.filter((m) => m.severity === severity).length;
        setProblems({ errors: count(monaco.MarkerSeverity.Error), warnings: count(monaco.MarkerSeverity.Warning) });
      }),
    ];

    return () => {
      live = false;
      if (checkRef) checkRef.current = null;
      clearTimeout(timer);
      clearTimeout(checkTimer);
      dark.disconnect();
      element.removeEventListener("keydown", keep);
      listeners.forEach((l) => l.dispose());
      editor.current = null;
      code.dispose();
      model.dispose();
    };
  }, []);

  useEffect(() => { editor.current?.updateOptions({ readOnly }); }, [readOnly]);

  // Reloaded or discarded. Never on `value` alone: while typing, it comes back
  // one render late, and would write the text of a moment ago over the current one.
  useEffect(() => {
    const model = editor.current?.getModel();
    if (!model || model.getValue() === value) return;
    external.current = true;
    model.setValue(value);
    external.current = false;
  }, [revision]);

  useEffect(() => {
    const code = editor.current;
    if (!code || !issue) return;
    const position = code.getModel().validatePosition({ lineNumber: issue.line, column: issue.column });
    code.setPosition(position);
    code.revealPositionInCenterIfOutsideViewport(position);
    code.focus();
  }, [issue]);

  const total = problems.errors + problems.warnings;
  const nextProblem = () => {
    editor.current?.focus();
    editor.current?.trigger("code-tab", "editor.action.marker.next", {});
  };

  return (
    <>
      <div className={tall ? "h-[calc(100vh-12.5rem)]" : "h-[65vh]"} ref={host} />
      {project && (
        <div className="flex h-8 shrink-0 items-center gap-3 border-t border-border px-3 text-xs text-muted-foreground" aria-live="polite">
          {types === "loading" && __("Loading types…")}
          {types === "failed" && __("The types could not be loaded: only the syntax is checked.")}
          {types === "ready" && !total && (checking ? __("Checking…") : __("No problems"))}
          {types !== "loading" && total > 0 && (
            <button type="button" className="flex items-center gap-3 hover:text-foreground" title={__("Go to the next problem")} onClick={nextProblem}>
              <span className="flex items-center gap-1"><CircleXIcon className="h-3.5 w-3.5 text-destructive" /> {problems.errors}</span>
              <span className="flex items-center gap-1"><TriangleAlertIcon className="h-3.5 w-3.5 text-amber-500" /> {problems.warnings}</span>
            </button>
          )}
        </div>
      )}
    </>
  );
}
