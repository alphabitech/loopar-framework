import { test } from "node:test";
import assert from "node:assert/strict";
import { diffLines } from "../../packages/loopar/core/ai/diff-lines.ts";

const show = (a: string, b: string) => diffLines(a, b).map((l) => l.t + l.s);

test("only what changes, with two lines around it", () => {
  const lines = Array.from({ length: 12 }, (_, i) => `l${i}`);
  const after = [...lines];
  after[5] = "new";
  assert.deepEqual(show(`${lines.join("\n")}\n`, `${after.join("\n")}\n`), ["…", " l3", " l4", "-l5", "+new", " l6", " l7", "…"]);
});

test("a new file is all added; two changes apart keep their own place", () => {
  assert.deepEqual(show("", "a\nb\n"), ["+a", "+b"]);
  assert.deepEqual(show("a\nb\nc\n", "x\na\nc\ny\n"), ["+x", " a", "-b", " c", "+y"]);
});
