/** A line of a diff: kept, added, removed, or the mark of lines left out. */
export type DiffLine = { t: " " | "+" | "-" | "…"; s: string };

const CONTEXT = 2;
/** Beyond this the middle is shown as replaced whole: comparing it line by line isn't worth it. */
const MAX_CELLS = 4_000_000;

/** What changes from `before` to `after`, with a little of what surrounds it. */
export function diffLines(before: string, after: string): DiffLine[] {
  const a = before ? before.replace(/\n$/, "").split("\n") : [];
  const b = after.replace(/\n$/, "").split("\n");
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  const x = a.slice(start, a.length - end), y = b.slice(start, b.length - end);

  const all: DiffLine[] = a.slice(0, start).map((s) => ({ t: " ", s }));
  if (x.length * y.length > MAX_CELLS) all.push(...x.map((s) => ({ t: "-" as const, s })), ...y.map((s) => ({ t: "+" as const, s })));
  else {
    // Longest common subsequence: `len[i][j]` of what is left from line i and j.
    const len = Array.from({ length: x.length + 1 }, () => new Uint32Array(y.length + 1));
    for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) len[i][j] = x[i] === y[j] ? len[i + 1][j + 1] + 1 : Math.max(len[i + 1][j], len[i][j + 1]);
    let i = 0, j = 0;
    while (i < x.length || j < y.length) {
      if (i < x.length && j < y.length && x[i] === y[j]) { all.push({ t: " ", s: x[i] }); i++; j++; }
      else if (i < x.length && (j >= y.length || len[i + 1][j] >= len[i][j + 1])) all.push({ t: "-", s: x[i++] });
      else all.push({ t: "+", s: y[j++] });
    }
  }
  all.push(...a.slice(a.length - end).map((s) => ({ t: " " as const, s })));

  const near = new Uint8Array(all.length);
  all.forEach((l, n) => { if (l.t !== " ") for (let k = Math.max(0, n - CONTEXT); k <= Math.min(all.length - 1, n + CONTEXT); k++) near[k] = 1; });
  const out: DiffLine[] = [];
  all.forEach((l, n) => {
    if (near[n]) out.push(l);
    else if (out.length ? out[out.length - 1].t !== "…" : true) out.push({ t: "…", s: "" });
  });
  return out;
}
