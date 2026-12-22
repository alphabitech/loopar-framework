/**
 * The TUI's input decoder (packages/tui/src/keys.ts): escape sequences are
 * read whole. A plain letter is an action there, so a piece of a sequence
 * that came out as letters would restart the server or open Destroy.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createDecoder, type InputEvent } from "../../packages/tui/src/keys.ts";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function decoder() {
  const events: InputEvent[] = [];
  const feed = createDecoder((e) => events.push(e));
  return {
    send: (...chunks: (string | Buffer)[]) => { for (const c of chunks) feed(Buffer.from(c as string)); },
    keys: () => events.map((e) => (e.type === "paste" ? `paste:${e.text}` : e.type === "mouse" ? "mouse" : e.seq)),
  };
}

test("keys the TUI doesn't use are dropped whole, never typed as letters", async () => {
  const unused = {
    "Ctrl+→": "\x1b[1;5C", "Ctrl+←": "\x1b[1;5D", "Shift+↑": "\x1b[1;2A",
    "F1 (xterm)": "\x1bOP", "F4 (xterm)": "\x1bOS", "F1 (Linux console)": "\x1b[[A", "F3 (Linux console)": "\x1b[[C",
    "F12": "\x1b[24~", "Alt+c": "\x1bc", "Alt+d": "\x1bd", "focus in": "\x1b[I", "device attributes": "\x1b[?62;22c",
  };
  for (const [name, seq] of Object.entries(unused)) {
    const d = decoder();
    d.send(seq);
    await wait(100);
    assert.deepEqual(d.keys(), [], name);
  }
});

test("every spelling of a key gives the same one", () => {
  const d = decoder();
  d.send("\x1bOA", "\x1b[A", "\x1b[1~", "\x1b[7~", "\x1b[4~", "\x1bOF", "\x1b[[E", "\x1b[15~");
  assert.deepEqual(d.keys(), ["\x1b[A", "\x1b[A", "\x1b[H", "\x1b[H", "\x1b[F", "\x1b[F", "\x1b[15~", "\x1b[15~"]);
});

test("a sequence split anywhere is put together", () => {
  for (const seq of ["\x1b[C", "\x1b[15~", "\x1bOC"]) {
    const whole = decoder();
    whole.send(seq);
    for (let i = 1; i < seq.length; i++) {
      const d = decoder();
      d.send(seq.slice(0, i), seq.slice(i));
      assert.deepEqual(d.keys(), whole.keys(), `${JSON.stringify(seq)} at ${i}`);
    }
  }
});

test("a lone ESC is Esc after a moment; the late half of an arrow is still an arrow", async () => {
  const d = decoder();
  d.send("\x1b");
  assert.deepEqual(d.keys(), []);
  await wait(150);
  assert.deepEqual(d.keys(), ["\x1b"]);
  d.send("[C");
  assert.deepEqual(d.keys(), ["\x1b", "\x1b[C"]);
});

test("Esc, then a letter typed on its own, are two keys", async () => {
  const d = decoder();
  d.send("\x1b");
  await wait(150);
  d.send("c");
  assert.deepEqual(d.keys(), ["\x1b", "c"]);
});

test("several events in one chunk, and characters split in half", () => {
  const d = decoder();
  const n = Buffer.from("ñ");
  d.send("jk\x1b[B\x1b[<0;3;4Mq", n.subarray(0, 1), n.subarray(1));
  assert.deepEqual(d.keys(), ["j", "k", "\x1b[B", "mouse", "q", "ñ"]);
});

test("pasted text is one event, whatever it holds and however it is cut", () => {
  const d = decoder();
  d.send("\x1b[200~bun run", " cd\nq\x1b[2", "01~x");
  assert.deepEqual(d.keys(), ["paste:bun run cd\nq", "x"]);
});
