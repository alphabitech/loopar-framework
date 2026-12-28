import { useRef, useState } from "react";
import { FileSpreadsheetIcon, FileTextIcon, ImageIcon, Loader2Icon, PlusIcon, XIcon } from "lucide-react";
import { Button } from "@cn/components/ui/button";
import { __ } from "@global/i18n";
import type { Attached } from "./assistant-store";

/** Files for the assistant: photos, PDFs and spreadsheets (ai/attachments.ts says what of them leaves the site). */

const MAX_FILES = 5;
/** The longest side of a photo: enough to read a bill, and it weighs ten times less. */
const SIDE = 2000;
const ACCEPT = "image/jpeg,image/png,image/webp,application/pdf,.pdf,.xlsx,.csv,.tsv";

/** Smaller, straight and as JPEG. What the browser can't read goes as it is: the server says why not. */
async function lighter(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, SIDE / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size < 500_000) return file;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((ok) => { canvas.toBlob(ok, "image/jpeg", 0.85); });
    return blob ? new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : file;
  } catch { return file; }
}

/** What is about to be sent with the next message. */
export function useAttach({ request, busy, onError }: { request: (action: string, data: FormData) => Promise<any>; busy: boolean; onError: (e: any) => void }) {
  const [files, setFiles] = useState<Attached[]>([]);
  const [reading, setReading] = useState(false);
  const add = async (picked: File[]) => {
    if (!picked.length || busy || reading) return;
    if (files.length + picked.length > MAX_FILES) return onError(new Error(__("At most {0} files.", [MAX_FILES])));
    setReading(true);
    try {
      const body = new FormData();
      const light = await Promise.all(picked.map(lighter));
      for (const f of light) body.append("files", f, f.name);
      const r = await request("attach", body);
      setFiles((now) => [...now, ...r.files.map((f: Attached, i: number) => (f.kind === "image" ? { ...f, picture: URL.createObjectURL(light[i]!) } : f))]);
    } catch (e) { onError(e); } finally { setReading(false); }
  };
  return { files, reading, add, remove: (id: string) => setFiles((now) => now.filter((f) => f.id !== id)), take: () => { setFiles([]); return files; } };
}

const ICON = { image: ImageIcon, pdf: FileTextIcon, sheet: FileSpreadsheetIcon };

export function AttachedFiles({ files, reading, onRemove }: { files: Attached[]; reading?: boolean; onRemove?: (id: string) => void }) {
  return (
    <ul className="flex flex-wrap gap-1.5 py-1">
      {files.map((f) => {
        const Icon = ICON[f.kind];
        return (
          <li key={f.id} className="flex max-w-full items-center gap-1.5 rounded border border-border bg-background px-2 py-1 text-xs text-foreground">
            {f.picture ? <img src={f.picture} alt="" className="h-8 w-8 rounded object-cover" /> : <Icon className="h-4 w-4 shrink-0" />}
            <span className="truncate">{f.name}{f.rows ? ` · ${__("{0} rows", [f.rows])}` : ""}</span>
            {onRemove && <button type="button" aria-label={__("Remove {0}", [f.name])} onClick={() => onRemove(f.id)}><XIcon className="h-3.5 w-3.5" /></button>}
          </li>
        );
      })}
      {reading && <li className="flex items-center gap-1.5 px-2 py-1 text-xs text-muted-foreground"><Loader2Icon className="h-4 w-4 animate-spin" /> {__("Reading the file…")}</li>}
    </ul>
  );
}

export function AttachButton({ disabled, onPick }: { disabled: boolean; onPick: (files: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input ref={input} type="file" multiple hidden accept={ACCEPT} aria-label={__("Attach files")} onChange={(e) => { onPick([...(e.target.files || [])]); e.target.value = ""; }} />
      <Button type="button" size="icon" variant="ghost" className="h-8 w-8 rounded-full" disabled={disabled} aria-label={__("Attach files")} title={__("Attach a photo, a PDF or a spreadsheet")} onClick={() => input.current?.click()}><PlusIcon className="h-5 w-5" /></Button>
    </>
  );
}
