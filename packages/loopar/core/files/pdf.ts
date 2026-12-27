/** What a PDF says: its text, or the pictures of its pages when it is a scan. */
import { deflateSync, crc32 } from 'node:zlib';

const fail = (message: string): never => { throw Object.assign(new Error(message), { code: 400, status: 400, expose: true }); };
/** Under this, a page has no text worth it: it was scanned. */
const FEW = 40;
/** The longest side of a page's picture: enough to read it. */
const SIDE = 1600;

const chunk = (type: string, data: Buffer) => {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
};

/** Pixels as a grey PNG no larger than SIDE: a page needs no colours, and weighs a third. */
export function greyPng({ data, width, height }: { data: Uint8Array | Uint8ClampedArray; width: number; height: number }): Buffer {
  // One bit per pixel (a fax), or 1, 3 or 4 bytes.
  const channels = Math.floor(data.length / (width * height));
  const line = Math.ceil(width / 8);
  const scale = Math.max(1, Math.max(width, height) / SIDE);
  const [w, h] = [Math.max(1, Math.floor(width / scale)), Math.max(1, Math.floor(height / scale))];
  const raw = Buffer.alloc((w + 1) * h);
  for (let y = 0; y < h; y++) {
    const [y0, y1] = [Math.floor(y * scale), Math.max(Math.floor(y * scale) + 1, Math.floor((y + 1) * scale))];
    for (let x = 0; x < w; x++) {
      const [x0, x1] = [Math.floor(x * scale), Math.max(Math.floor(x * scale) + 1, Math.floor((x + 1) * scale))];
      let sum = 0, n = 0;
      for (let yy = y0; yy < y1 && yy < height; yy++) for (let xx = x0; xx < x1 && xx < width; xx++) {
        const i = (yy * width + xx) * channels;
        sum += !channels ? ((data[yy * line + (xx >> 3)]! >> (7 - (xx & 7))) & 1) * 255 : channels < 3 ? data[i]! : data[i]! * 0.299 + data[i + 1]! * 0.587 + data[i + 2]! * 0.114;
        n++;
      }
      raw[y * (w + 1) + 1 + x] = n ? Math.round(sum / n) : 255;
    }
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4);
  head[8] = 8; // bits; 0: grey
  return Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

/** `maxScans`: pages read as pictures, at most. */
export async function readPdf(file: Buffer, { maxScans = 5 } = {}): Promise<{ pages: number; text: string; scans: Buffer[] }> {
  const { getDocumentProxy, extractText, extractImages } = await import('unpdf').catch(() => fail('PDFs can\'t be read yet: run "bun install" on the server.'));
  const pdf = await getDocumentProxy(new Uint8Array(file)).catch((e: any) => fail(/password/i.test(`${e?.name} ${e?.message}`) ? 'The PDF has a password: save it without one.' : 'The PDF could not be read.'));
  try {
    const { text } = await extractText(pdf, { mergePages: false });
    const pages = pdf.numPages;
    const written = text.map((t, i) => (pages > 1 ? `[Page ${i + 1}]\n${t.trim()}` : t.trim())).join('\n\n');
    if (text.some((t) => t.replace(/\s/g, '').length >= FEW)) return { pages, text: written, scans: [] };

    const scans: Buffer[] = [];
    for (let p = 1; p <= Math.min(pages, maxScans); p++) {
      const images = await extractImages(pdf, p).catch(() => []);
      const largest = images.sort((a, b) => b.width * b.height - a.width * a.height)[0];
      if (largest && largest.width >= 300 && largest.height >= 300) scans.push(greyPng(largest));
    }
    if (!scans.length && !text.join('').trim()) fail('Nothing could be read in the PDF. Try with a photo of it.');
    return { pages, text: written, scans };
  } finally { await (pdf as any).destroy?.(); }
}
