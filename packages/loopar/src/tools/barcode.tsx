import { For, Show } from "solid-js";

/**
 * Code 39 barcode as SVG (no dependency), plus a printable card carrying one
 * (a badge, an asset tag). Readable by any USB/Bluetooth
 * scanner (keyboard wedge) and by the browser BarcodeDetector ('code_39').
 * Supports 0-9, A-Z, space and - . $ / + %.
 */
const PATTERNS = {
  '0': 'nnnwwnwnn', '1': 'wnnwnnnnw', '2': 'nnwwnnnnw', '3': 'wnwwnnnnn', '4': 'nnnwwnnnw',
  '5': 'wnnwwnnnn', '6': 'nnwwwnnnn', '7': 'nnnwnnwnw', '8': 'wnnwnnwnn', '9': 'nnwwnnwnn',
  A: 'wnnnnwnnw', B: 'nnwnnwnnw', C: 'wnwnnwnnn', D: 'nnnnwwnnw', E: 'wnnnwwnnn',
  F: 'nnwnwwnnn', G: 'nnnnnwwnw', H: 'wnnnnwwnn', I: 'nnwnnwwnn', J: 'nnnnwwwnn',
  K: 'wnnnnnnww', L: 'nnwnnnnww', M: 'wnwnnnnwn', N: 'nnnnwnnww', O: 'wnnnwnnwn',
  P: 'nnwnwnnwn', Q: 'nnnnnnwww', R: 'wnnnnnwwn', S: 'nnwnnnwwn', T: 'nnnnwnwwn',
  U: 'wwnnnnnnw', V: 'nwwnnnnnw', W: 'wwwnnnnnn', X: 'nwnnwnnnw', Y: 'wwnnwnnnn',
  Z: 'nwwnwnnnn', '-': 'nwnnnnwnw', '.': 'wwnnnnwnn', ' ': 'nwwnnnwnn', '$': 'nwnwnwnnn',
  '/': 'nwnwnnnwn', '+': 'nwnnnwnwn', '%': 'nnnwnwnwn', '*': 'nwnnwnwnn',
};

export function code39Bars(value?) {
  const text = `*${String(value || '').toUpperCase().replace(/[^0-9A-Z\-. $/+%]/g, '')}*`;
  const bars = [];
  let x = 0;
  for (const ch of text) {
    const pattern = PATTERNS[ch];
    for (let i = 0; i < 9; i++) {
      const w = pattern[i] === 'w' ? 3 : 1;
      if (i % 2 === 0) bars.push({ x, w });
      x += w;
    }
    x += 1; // inter-character gap
  }
  return { bars, width: x };
}

export function Barcode(props: { id?: string; value: string; height?: number; class?: string; showText?: boolean }) {
  const quiet = 10;
  const height = () => props.height ?? 60;
  const showText = () => props.showText !== false;
  const code = () => code39Bars(props.value);
  return (
    <svg
      id={props.id}
      class={props.class}
      viewBox={`0 0 ${code().width + quiet * 2} ${height() + (showText() ? 18 : 0)}`}
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label={props.value}
    >
      <rect width="100%" height="100%" fill="#fff" />
      <For each={code().bars}>{(b) => <rect x={b.x + quiet} y={0} width={b.w} height={height()} fill="#000" />}</For>
      <Show when={showText()}>
        <text x="50%" y={height() + 14} text-anchor="middle" font-family="monospace" font-size="12" fill="#000">{props.value}</text>
      </Show>
    </svg>
  );
}

const esc = (v?) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/**
 * Prints a card (3.375 × 2.125 in, an ID card) with `title`, `subtitle` and
 * the barcode already rendered as `<svg id={barcodeId}>` on the page.
 */
export function printBarcodeCard({ barcodeId, title, subtitle = '', documentTitle = '' }: Record<string, any>) {
  const svg = document.getElementById(barcodeId)?.outerHTML || '';
  const win = window.open('', '_blank', 'width=420,height=320');
  if (!win) return;
  win.document.write(`<!doctype html><title>${esc(documentTitle || title)}</title>
<style>body{font-family:system-ui,sans-serif;margin:0;display:flex;justify-content:center}
.card{width:3.375in;height:2.125in;box-sizing:border-box;padding:.15in;border:1px dashed #999;display:flex;flex-direction:column;justify-content:space-between}
h1{font-size:15px;margin:0}p{margin:0;font-size:11px;color:#444}svg{width:100%;height:.8in}
@media print{.card{border:none}}</style>
<div class="card"><div><h1>${esc(title)}</h1><p>${esc(subtitle)}</p></div>${svg}</div>
<script>window.onload=()=>{window.print()}</script>`);
  win.document.close();
}
