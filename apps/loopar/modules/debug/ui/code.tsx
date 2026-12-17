/**
 * Readable code for the Debugger: SQL highlighted with Prism grammars
 * (refractor, the same tokenizer the markdown renderer uses), plus a
 * console-style block for output, stacks and assertion diffs.
 */

import { createSignal, For, Show } from "solid-js";
import { refractor } from "refractor/core";
import sql from "refractor/sql";
import { toHtml } from "hast-util-to-html";
import { cn } from "@cn/lib/utils";

refractor.register(sql);

// Clauses that start a new line when a statement is shown in full.
const CLAUSE = /(select|from|where|and|or|order by|group by|having|limit|offset|values|set|returning|union(?: all)?|(?:left |right |inner |full |cross )?(?:outer )?join|on conflict|insert into|update|delete from)\b/iy;

/**
 * Light SQL layout: one clause per line, AND/OR indented, only at the top
 * level (nothing inside parentheses or string literals is touched).
 */
export function formatSql(sql?) {
  const s = String(sql ?? "").replace(/\s+/g, " ").trim();
  let out = "";
  let depth = 0;
  let quote = null;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quote) {
      out += ch;
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") { quote = ch; out += ch; continue; }
    if (ch === "(") depth++;
    if (ch === ")") depth = Math.max(0, depth - 1);
    if (depth === 0 && ch === " ") {
      CLAUSE.lastIndex = i + 1;
      const m = CLAUSE.exec(s);
      if (m && out.length) {
        const kw = m[1].toLowerCase();
        out += kw === "and" || kw === "or" ? "\n  " : "\n";
        continue;
      }
    }
    out += ch;
  }
  return out;
}

// VS Dark token colors, applied to Prism's token classes.
const TOKEN_COLORS = [
  "[&_.token.keyword]:text-[#569cd6]",
  "[&_.token.function]:text-[#dcdcaa]",
  "[&_.token.string]:text-[#ce9178]",
  "[&_.token.number]:text-[#b5cea8]",
  "[&_.token.boolean]:text-[#569cd6]",
  "[&_.token.operator]:text-[#d4d4d4]",
  "[&_.token.punctuation]:text-[#d4d4d4]",
  "[&_.token.comment]:text-[#6a9955]",
  "[&_.token.variable]:text-[#9cdcfe]",
  "[&_.token.identifier]:text-[#9cdcfe]",
].join(" ");

const highlight = (code: string) => toHtml(refractor.highlight(code, "sql"));

/** Highlighted SQL. `full` lays it out clause per line; otherwise one clamped line. */
export function SqlCode(props: { sql?: string; full?: boolean; class?: string }) {
  const code = () => (props.full ? formatSql(props.sql) : String(props.sql ?? "").replace(/\s+/g, " ").trim());
  return (
    <pre
      class={cn(
        "m-0 block w-full min-w-0 max-w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-xs leading-relaxed text-[#d4d4d4]",
        props.full ? "max-h-80 overflow-auto whitespace-pre-wrap break-words" : "overflow-hidden text-ellipsis whitespace-nowrap",
        TOKEN_COLORS,
        props.class,
      )}
      innerHTML={highlight(code())}
    />
  );
}

/** SQL that shows one line and opens to the full, laid-out statement on click. */
export function SqlToggle(props: { sql?: string; class?: string }) {
  const [open, setOpen] = createSignal(false, { ownedWrite: true });
  return (
    <div role="button" tabindex={0} title={open() ? "Collapse" : "Show the full statement"} class={cn("min-w-0 max-w-full cursor-pointer overflow-hidden", props.class)}
      onClick={() => setOpen((o) => !o)} onKeyDown={(e) => { if (e.key === "Enter") setOpen((o) => !o); }}>
      <SqlCode sql={props.sql} full={open()} />
    </div>
  );
}

const lineTone = (line?) => {
  if (/^\s+at\s/.test(line)) return /node:internal|node_modules/.test(line) ? "text-zinc-600" : "text-sky-300";
  if (/^\+(\s|$)/.test(line)) return "text-emerald-400";
  if (/^-(\s|$)/.test(line)) return "text-red-400";
  if (/^(\w*Error\b|AssertionError|Error:)/.test(line)) return "text-red-400 font-semibold";
  if (/^\[(error|warn)\]/i.test(line)) return "text-amber-300";
  return "";
};

/**
 * Terminal-looking block: dark, monospaced, stack frames dimmed (ours
 * highlighted), `+`/`-` diff lines colored. `lines` may be a string.
 */
export function Console(props: { children?: any; lines?: any[]; class?: string; maxHeight?: string }) {
  const list = () => (props.lines ?? String(props.children ?? "").split("\n")).map((l) => (typeof l === "string" ? { text: l } : l));
  return (
    <pre class={cn("m-0 min-w-0 max-w-full overflow-auto rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-xs leading-relaxed text-zinc-200", props.maxHeight ?? "max-h-80", props.class)}>
      <For each={list()}>{(line: any) => (
        <div class={cn("whitespace-pre-wrap [overflow-wrap:anywhere]", line.className ?? lineTone(line.text))}>
          <Show when={line.prefix}><span class="mr-2 select-none text-zinc-500">{line.prefix}</span></Show>
          {line.text || " "}
        </div>
      )}</For>
    </pre>
  );
}
