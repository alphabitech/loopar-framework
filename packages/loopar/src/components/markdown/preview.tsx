import 'markdown/prism-languages';
// The common-languages build, by file: the client's `@uiw` alias points into
// node_modules and skips the package's exports map.
import MarkdownPreview from '@uiw/react-markdown-preview/esm/common.js';
import remarkMdxHtml from 'markdown/remark-mdx-html';
import { ErrorBoundary } from 'react-error-boundary';
import { __ } from "@global/i18n";

/**
 * Read-only markdown rendering. Kept apart from markdown.jsx on purpose:
 * that module pulls in the whole MDX editor (+ CodeMirror, Lexical, CSS),
 * which must never ride along with code that only needs to DISPLAY markdown
 * (read-only fields, print, collection detail pages).
 *
 */
const remarkPlugins = [remarkMdxHtml];

const ParseError = ({ error, source }: Record<string, any>) => (
  <div className="wmde-markdown wmde-markdown-color">
    <p className="text-destructive text-sm">{__("Markdown error:")} {error.message}</p>
    <pre style={{ whiteSpace: 'pre-wrap' }}>{source}</pre>
  </div>
);

export function Preview({ source }: Record<string, any>) {
  return (
    <div className="lp-markdown p-2">
      <ErrorBoundary
        resetKeys={[source]}
        fallbackRender={({ error }: Record<string, any>) => <ParseError error={error} source={source} />}
      >
        <MarkdownPreview source={source} remarkPlugins={remarkPlugins} />
      </ErrorBoundary>
    </div>
  );
}

export default Preview;
