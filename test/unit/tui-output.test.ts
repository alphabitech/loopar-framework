/** What the TUI draws of another process keeps its colors and can't touch the terminal. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { onlyColors } from "../../packages/tui/src/term.ts";

test("colors stay, everything else goes", () => {
  assert.equal(onlyColors("\x1b[32mok\x1b[0m \x1b[38;2;1;2;3mx\x1b[m"), "\x1b[32mok\x1b[0m \x1b[38;2;1;2;3mx\x1b[m");
  for (const seq of ["\x1b[?1000l", "\x1b[?1000;1002;1006l", "\x1b[2J", "\x1b[H", "\x1b[1A", "\x1b[!p", "\x1bc", "\x1b]0;title\x07", "\x1b]8;;http://x\x1b\\", "\r", "\x07", "\x1b"]) {
    assert.equal(onlyColors(`a${seq}b`), seq === "\x1b" ? "a" : "ab", JSON.stringify(seq));
  }
  assert.ok(!onlyColors("cut \x1b[3").includes("\x1b"), "nor a sequence cut in half");
  assert.equal(onlyColors(undefined), "");
});
