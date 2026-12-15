// Server render to a complete HTML string (app/render-to-html.ts):
// every <Suspense> resolved in place, the timeout cuts what never settles,
// and a shell error rejects.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement as h, Suspense, use } from "react";
import { renderToHTML } from "../../app/render-to-html.ts";

const cache = new Map<string, Promise<string>>();
const load = (key: string, ms: number) => {
  if (!cache.has(key)) cache.set(key, new Promise((resolve) => setTimeout(() => resolve(`loaded ${key} ` + "ñ€😀 ".repeat(3000)), ms)));
  return cache.get(key)!;
};
const Lazy = ({ k, ms }: { k: string; ms: number }) => h("section", null, use(load(k, ms)));
const Tree = () => h("main", null,
  h("h1", null, "Título"),
  ...Array.from({ length: 12 }, (_, i) =>
    h(Suspense, { key: i, fallback: h("p", null, `loading ${i}`) }, h(Lazy, { k: `x${i}`, ms: 5 + i * 3 }))));

test("the HTML is complete: every boundary in place, no fallback or template", async () => {
  cache.clear();
  const html = await renderToHTML(h(Tree));
  for (let i = 0; i < 12; i++) assert.ok(html.includes(`loaded x${i} `), `boundary ${i} rendered`);
  assert.ok(!html.includes("loading "), "no fallback left");
  assert.ok(!html.includes("<template"), "no boundary moved out of place");
  assert.ok(html.includes("Título") && html.includes("😀"), "multi-byte text intact");
  assert.ok(html.indexOf("loaded x0") < html.indexOf("loaded x11"), "in document order");
});

test("a boundary that never resolves is cut by the timeout; the rest is returned", async () => {
  const Never = () => h("b", null, use(new Promise<string>(() => {})));
  const error = console.error;
  console.error = () => {};
  try {
    const html = await renderToHTML(h("main", null, h("p", null, "ok"), h(Suspense, { fallback: h("i", null, "wait") }, h(Never))), { timeoutMs: 150 });
    assert.ok(html.includes("<p>ok</p>"));
    assert.ok(html.includes("wait"), "the pending boundary is left for the client");
  } finally {
    console.error = error;
  }
});

test("an error outside every boundary rejects", async () => {
  const Boom = () => { throw new Error("shell boom"); };
  const error = console.error;
  console.error = () => {};
  try {
    await assert.rejects(() => renderToHTML(h(Boom)), /shell boom/);
  } finally {
    console.error = error;
  }
});
