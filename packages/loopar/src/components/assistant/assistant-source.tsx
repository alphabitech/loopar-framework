import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import loopar from "loopar";
import { Modal } from "@dialog";
import { __ } from "@global/i18n";
import { loadCodeEditor } from "../designer/load-code-editor.ts";

const CodeEditor = lazy(loadCodeEditor);

/** A file the assistant names, at its line. Only to look at it. */
export function AssistantSource({ path, line, onClose }: { path: string; line: number; onClose: () => void }) {
  const [source, setSource] = useState<{ content: string } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    loopar.call("AI Conversation", "source", { query: { path }, freeze: false, notifyError: false })
      .then((r) => { if (alive) setSource(r); }).catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [path]);
  const issue = useMemo(() => ({ line, column: 1 }), [line]);
  return (
    <Modal open size="lg" title={`${path}:${line}`} buttons={[]} onClose={onClose}>
      {failed && <p className="text-sm text-muted-foreground">{__("That file isn't there any more.")}</p>}
      {source && (
        <Suspense fallback={<div className="h-[65vh]" />}>
          {/* Its own address: the same file may be open in the designer. */}
          <CodeEditor document="" file={`assistant/${path}`} value={source.content} readOnly issue={issue} />
        </Suspense>
      )}
    </Modal>
  );
}
