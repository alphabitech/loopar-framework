import { useMemo, type ReactNode } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { FileCodeIcon } from "lucide-react";
import { Link } from "@link";

/**
 * What the assistant says, as Markdown. The text comes from outside: HTML
 * isn't rendered and images aren't loaded (an address can carry data away).
 * A file it names, with its line, opens where it says.
 */

const FILE = /^(?:\/?((?:apps|packages)\/[^\s:#]+|[\w.-]+(?:\/[\w.-]+)*)\.(tsx?|jsx?|css))(?:[:#]L?(\d+))?(?:-L?\d+)?$/;
const IN_TEXT = /((?:[\w.-]+\/)*[\w.-]+\.(?:tsx?|jsx?|css):\d+(?:-\d+)?)/;

type Open = (path: string, line: number) => void;

/** The file a name refers to: a path from the root, or the only one read that ends like it. */
function fileOf(name: string, files: string[]) {
  const [, path, extension, line] = FILE.exec(name.trim()) ?? [];
  if (!path) return null;
  const file = `${path}.${extension}`;
  if (/^(apps|packages)\//.test(file)) return { file, line: Number(line) || 1 };
  const found = files.filter((f) => f === file || f.endsWith(`/${file}`));
  return found.length === 1 ? { file: found[0], line: Number(line) || 1 } : null;
}

function FileLink({ at, onOpen, children }: { at: { file: string; line: number }; onOpen: Open; children: ReactNode }) {
  return (
    <button type="button" title={`${at.file}:${at.line}`} className="inline-flex max-w-full items-baseline gap-1 break-all rounded bg-background/70 px-1 text-left font-mono text-[0.85em] text-primary hover:underline" onClick={() => onOpen(at.file, at.line)}>
      <FileCodeIcon className="h-3 w-3 shrink-0 self-center" />{children}
    </button>
  );
}

/** Splits the texts of what was written: `pos.ts:12` becomes its link. */
const linked = (children: ReactNode, files: string[], onOpen: Open): ReactNode => (Array.isArray(children) ? children : [children]).map((child, i) => (
  typeof child !== "string" ? child : child.split(IN_TEXT).map((piece, j) => {
    const at = j % 2 ? fileOf(piece, files) : null;
    return at ? <FileLink key={`${i}-${j}`} at={at} onOpen={onOpen}>{piece}</FileLink> : piece;
  })
));

export default function AssistantText({ text, files = [], onOpen }: { text: string; files?: string[]; onOpen: Open }) {
  const components = useMemo<Components>(() => {
    const own = (children: ReactNode) => linked(children, files, onOpen);
    const heading = ({ children }: { children?: ReactNode }) => <p className="pt-1 font-semibold">{own(children)}</p>;
    return {
      p: ({ children }) => <p>{own(children)}</p>,
      li: ({ children }) => <li className="pl-0.5">{own(children)}</li>,
      td: ({ children }) => <td className="border border-border px-1.5 py-1 align-top">{own(children)}</td>,
      th: ({ children }) => <th className="border border-border px-1.5 py-1 text-left font-medium">{children}</th>,
      strong: ({ children }) => <strong className="font-semibold">{own(children)}</strong>,
      h1: heading, h2: heading, h3: heading, h4: heading, h5: heading, h6: heading,
      ul: ({ children }) => <ul className="list-disc space-y-1 pl-4">{children}</ul>,
      ol: ({ children, start }) => <ol start={start} className="list-decimal space-y-1 pl-5">{children}</ol>,
      table: ({ children }) => <div className="overflow-x-auto"><table className="w-full border-collapse text-xs">{children}</table></div>,
      pre: ({ children }) => <pre className="overflow-x-auto rounded border border-border bg-background p-2 font-mono text-xs [&_code]:bg-transparent [&_code]:p-0">{children}</pre>,
      code: ({ children }) => {
        const at = typeof children === "string" && /:\d/.test(children) ? fileOf(children, files) : null;
        return at ? <FileLink at={at} onOpen={onOpen}>{children}</FileLink> : <code className="break-words rounded bg-background/70 px-1 font-mono text-[0.85em]">{children}</code>;
      },
      a: ({ href = "", children }) => {
        const at = fileOf(decodeURIComponent(href), files);
        if (at) return <FileLink at={at} onOpen={onOpen}>{children}</FileLink>;
        if (/^\/(?!\/)/.test(href)) return <Link to={href} variant="link" size="sm" className="inline h-auto p-0 text-primary">{children}</Link>;
        return /^https?:/.test(href) ? <a href={href} target="_blank" rel="noreferrer noopener" className="text-primary underline">{children}</a> : <>{children}</>;
      },
    };
  }, [files, onOpen]);
  return (
    <div className="space-y-2 break-words">
      <ReactMarkdown remarkPlugins={[remarkGfm]} disallowedElements={["img"]} components={components} urlTransform={(url) => url}>{text}</ReactMarkdown>
    </div>
  );
}
