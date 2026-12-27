/**
 * The first sheet with something in it of an .xlsx workbook, as a matrix of
 * texts (the shape parseCsv gives): what a list import needs, no more. Dates
 * come as YYYY-MM-DD; a formula, as its last result.
 */
import { inflateRawSync } from 'node:zlib';

const MAX_UNPACKED = 200 * 1024 * 1024;
const fail = (message: string): never => { throw Object.assign(new Error(message), { code: 400, status: 400, expose: true }); };

/** The files of a zip by name, unpacked when asked for. */
function unzip(zip: Buffer) {
  let end = zip.length - 22;
  while (end >= 0 && zip.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) fail('That is not an .xlsx file.');
  const entries = new Map<string, { at: number; size: number; full: number; method: number }>();
  let at = zip.readUInt32LE(end + 16);
  for (let n = zip.readUInt16LE(end + 10); n > 0 && at + 46 <= zip.length && zip.readUInt32LE(at) === 0x02014b50; n--) {
    const [name, extra, comment] = [28, 30, 32].map((o) => zip.readUInt16LE(at + o)) as [number, number, number];
    entries.set(zip.toString('utf8', at + 46, at + 46 + name), { method: zip.readUInt16LE(at + 10), size: zip.readUInt32LE(at + 20), full: zip.readUInt32LE(at + 24), at: zip.readUInt32LE(at + 42) });
    at += 46 + name + extra + comment;
  }
  let unpacked = 0;
  return (name: string): string | null => {
    const e = entries.get(name.replace(/^\//, ''));
    if (!e) return null;
    const from = e.at + 30 + zip.readUInt16LE(e.at + 26) + zip.readUInt16LE(e.at + 28);
    const raw = zip.subarray(from, from + e.size);
    const left = MAX_UNPACKED - unpacked;
    if (e.full > left) fail('The workbook is too large.');
    const data = e.method === 0 ? raw : inflateRawSync(raw, { maxOutputLength: Math.max(1, left) });
    unpacked += data.length;
    return data.toString('utf8');
  };
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const text = (xml: string) => xml.replace(/&(#x?[0-9a-f]+|\w+);/gi, (all, e: string) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENTITIES[e] ?? all));
/** The visible texts of a string item: not its phonetic reading. */
const texts = (xml: string) => [...xml.replace(/<rPh[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => text(m[1]!)).join('');
const attr = (tag: string, name: string) => new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(tag)?.[1];
const column = (ref: string) => [...(/^[A-Z]+/.exec(ref)?.[0] ?? 'A')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

/** Which cell styles are dates. */
function dateStyles(xml: string | null) {
  const custom = new Map([...(xml ?? '').matchAll(/<numFmt\s([^>]*?)\/?>/g)].map((m) => [Number(attr(m[1]!, 'numFmtId')), text(attr(m[1]!, 'formatCode') ?? '')]));
  const isDate = (id: number) => (id >= 14 && id <= 17) || id === 22 || (custom.has(id) && /[dmy]/i.test(custom.get(id)!.replace(/"[^"]*"|\\.|\[[^\]]*\]/g, '')) && /[dy]/i.test(custom.get(id)!.replace(/"[^"]*"|\\.|\[[^\]]*\]/g, '')));
  const cells = /<cellXfs[\s\S]*?<\/cellXfs>/.exec(xml ?? '')?.[0] ?? '';
  return [...cells.matchAll(/<xf\s([^>]*?)\/?>/g)].map((m) => isDate(Number(attr(m[1]!, 'numFmtId'))));
}

const day = (serial: number, from1904: boolean) => {
  const at = new Date(Math.round((serial + (from1904 ? 1462 : 0) - 25569) * 86400) * 1000).toISOString();
  return serial % 1 ? at.slice(0, 19).replace('T', ' ') : at.slice(0, 10);
};
/** 0.1 + 0.2 as the sheet shows it. */
const number = (v: string) => (v !== '' && Number.isFinite(Number(v)) ? String(Number(Number(v).toPrecision(15))) : v);

export function readXlsx(file: Buffer): string[][] {
  const read = unzip(file);
  const book = read('xl/workbook.xml') ?? fail('That is not an .xlsx file.');
  const links = new Map([...(read('xl/_rels/workbook.xml.rels') ?? '').matchAll(/<Relationship\s([^>]*?)\/?>/g)].map((m) => [attr(m[1]!, 'Id'), attr(m[1]!, 'Target')]));
  const from1904 = /date1904="(1|true)"/.test(book);
  const shared = [...(read('xl/sharedStrings.xml') ?? '').matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g)].map((m) => texts(m[1]!));
  const dates = dateStyles(read('xl/styles.xml'));

  for (const [, tag] of book.matchAll(/<sheet\s([^>]*?)\/?>/g)) {
    if (/state="(hidden|veryHidden)"/.test(tag!)) continue;
    const target = links.get(attr(tag!, 'r:id')) ?? '';
    const sheet = read(target.startsWith('/') ? target : `xl/${target}`);
    if (!sheet) continue;
    const rows: string[][] = [];
    for (const [, , cells] of sheet.matchAll(/<row(\s[^>]*?)?>([\s\S]*?)<\/row>/g)) {
      const row: string[] = [];
      for (const [, open, body = ''] of cells!.matchAll(/<c(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const at = attr(open ?? '', 'r') ? column(attr(open!, 'r')!) : row.length;
        if (at > 500) continue;
        const kind = attr(open ?? '', 't');
        const value = text(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? '');
        while (row.length < at) row.push('');
        row[at] = kind === 's' ? shared[Number(value)] ?? '' : kind === 'inlineStr' ? texts(body) : kind === 'str' ? value : kind === 'e' ? '' : kind === 'b' ? value
          : dates[Number(attr(open ?? '', 's') ?? 0)] && value !== '' && Number.isFinite(Number(value)) ? day(Number(value), from1904) : number(value);
      }
      if (row.some((v) => v.trim() !== '')) rows.push(row);
    }
    if (rows.length) return rows;
  }
  return [];
}
