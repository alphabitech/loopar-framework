import React from 'react';
import './prism-languages.ts';
import MarkdownPreview from '@uiw/react-markdown-preview/common';
import { renderToString } from "react-dom/server";
import { prepareMarkdown } from './prepare.ts';

// CommonMark + GFM with raw HTML (the preview's defaults), read the way the
// editor writes it: see prepare.ts.

export function renderMarkdown(markdown) {
  if (!markdown || markdown.trim() === '') return '';

  const source = prepareMarkdown(markdown);

  try {
    return renderToString(
      React.createElement(MarkdownPreview, { source })
    );
  } catch (error) {
    console.error('[markdown] parse error:', error.message);
    return renderToString(
      React.createElement('div', { className: 'wmde-markdown wmde-markdown-color' },
        React.createElement('pre', { style: { whiteSpace: 'pre-wrap' } }, source)
      )
    );
  }
}
