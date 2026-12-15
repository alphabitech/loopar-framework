/**
 * Server render of the React tree to a complete HTML string (entry-server.tsx).
 *
 * renderToReadableStream — the web-stream API, Bun's own — read only after
 * `allReady`: React waits for every <Suspense> (element modules loaded
 * through `use()`) and only then are the bytes pulled, so the HTML is complete
 * — what SEO and hydration need. The Node-stream API (renderToPipeableStream
 * through node:stream) did the same about three times slower on Bun.
 *
 *   - progressiveChunkSize: Infinity — every element has its own <Suspense>;
 *     without it React moves any finished boundary bigger than ~12.8 KB out
 *     of place (hidden, revealed by an inline script after paint).
 *   - Errors inside a boundary don't fail the page: React leaves that
 *     boundary for the client to render (logged). An error outside every
 *     boundary (the shell) rejects.
 *   - A render that never settles is cut after `timeoutMs`: what is pending
 *     is left for the client, and the HTML rendered so far is returned.
 */
import { renderToReadableStream } from "react-dom/server";
import type { ReactNode } from "react";

export async function renderToHTML(element: ReactNode, { timeoutMs = 10_000 }: { timeoutMs?: number } = {}): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error(`SSR timed out after ${timeoutMs}ms`)), timeoutMs);
  try {
    const stream = await renderToReadableStream(element, {
      progressiveChunkSize: Number.POSITIVE_INFINITY,
      signal: controller.signal,
      onError(error) {
        console.error("[SSR]", error);
      },
    });
    await stream.allReady;
    return await new Response(stream).text();
  } finally {
    clearTimeout(timer);
  }
}
