import { useRef, useState } from "react";
import loopar from "loopar";
import { Input } from "@cn/components/ui/input";
import { Button } from "@cn/components/ui/button";
import { FileBrowser } from "@@file/file-browser";
import Image from "@tiptap/extension-image";
import { ImageIcon, Loader2Icon, MonitorUpIcon, DatabaseIcon } from "lucide-react";
import { cn } from "@cn/lib/utils";
import { __ } from "@global/i18n";

/**
 * The image dialog of the markdown editor: where the image comes from (a
 * link, a file uploaded from this computer, or one already in the file
 * library), its alt text, title, Tailwind classes and size, with a preview.
 *
 * A plain image is written as markdown, `![alt](src "title")`; one with
 * classes or a size, which markdown can't carry, as an HTML `<img>` tag
 * (the renderer keeps raw HTML). The editor reads both back as an image.
 */

export type ImageAttrs = { src: string; alt?: string; title?: string; class?: string; width?: string; height?: string };

const EXTRA = ["class", "width", "height"] as const;
const hasExtras = (image: Partial<ImageAttrs>) => EXTRA.some((k) => String(image[k] ?? "").trim() !== "");

const escapeAttr = (value: string) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const unescapeAttr = (value: string) => value.replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;/g, "'").replace(/&amp;/g, "&");

const IMAGE_ATTRS = new Set(["src", "alt", "title", "class", "width", "height"]);

/** An `<img …>` tag at the start of `src`, if there is one. */
export const IMG_TAG_RE = /^<img\b(?:[^>"']|"[^"]*"|'[^']*')*?\/?>/i;

/** The attributes of an `<img>` tag the dialog can edit (src, alt, title, class, width, height); null for any other tag. */
export function parseImgTag(tag: string): ImageAttrs | null {
  const t = tag.trim();
  if (IMG_TAG_RE.exec(t)?.[0].length !== t.length) return null; // the tag alone
  const attrs: Record<string, string> = {};
  for (const m of tag.matchAll(/([A-Za-z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>/]+))/g)) {
    attrs[m[1].toLowerCase()] = unescapeAttr(m[2] ?? m[3] ?? m[4] ?? "");
  }
  // Only what the dialog edits: an <img> with other attributes (style,
  // loading, srcset…) stays raw HTML, written back exactly as it was.
  if (!attrs.src || Object.keys(attrs).some((k) => !IMAGE_ATTRS.has(k))) return null;
  return { src: attrs.src, alt: attrs.alt || "", title: attrs.title || "", class: attrs.class || "", width: attrs.width || "", height: attrs.height || "" };
}

/** Where uploaded images go: an app's file library, named by the app or by a module of it. */
export type ImageLibrary = { app?: string; module?: string } | null;

/**
 * The library of the document being edited: the app that owns it, so its
 * images travel with the app (saved with its files, in its repository).
 * In a designer, the module of the entity or page being designed; in the
 * App record itself, that app; in any other record, its entity's module.
 * Without one, the workspace's library.
 */
export function libraryOf(Document?: Record<string, any> | null): ImageLibrary {
  if (!Document) return null;
  const data = Document.data || {};
  const entity = Document.Entity || {};
  if (data.module) return { module: data.module };
  if (entity.name === "App" && data.name) return { app: data.name };
  if (entity.module) return { module: entity.module };
  return null;
}

/** Opens the dialog; `onSave` gets the image when the user confirms it. */
export function openImageDialog(initial: Partial<ImageAttrs>, onSave: (image: ImageAttrs) => void, library: ImageLibrary = null) {
  const current = { current: { src: "", alt: "", title: "", ...initial } as ImageAttrs };
  const editing = !!initial.src;

  loopar.dialog({
    id: `md-image-${Math.random().toString(36).slice(2)}`,
    title: editing ? __("Edit image") : __("Insert image"),
    size: "lg",
    content: <ImageForm initial={current.current} library={library} onChange={(next) => { current.current = next; }} />,
    buttons: [
      { name: "cancel", text: __("Cancel"), variant: "secondary", dismiss: true, onClick: () => {} },
      {
        name: "save",
        text: editing ? __("Save") : __("Insert"),
        dismiss: true,
        onClick: () => {
          const image = current.current;
          if (!image.src?.trim()) return;
          onSave({
            src: image.src.trim(),
            alt: image.alt || "",
            title: image.title || "",
            class: image.class?.trim() || "",
            width: image.width?.trim() || "",
            height: image.height?.trim() || "",
          });
        },
      },
    ],
  });
}

/** The image as the editor writes it: markdown, or an `<img>` tag when it has classes or a size. */
export function imageMarkdown(image: Partial<ImageAttrs>) {
  const { src = "", alt = "", title = "" } = image;
  if (hasExtras(image)) {
    const attrs = [["src", src], ["alt", alt], ["title", title], ...EXTRA.map((k) => [k, image[k]])]
      .filter(([k, v]) => k === "src" || k === "alt" || String(v ?? "").trim() !== "")
      .map(([k, v]) => `${k}="${escapeAttr(String(v ?? "").trim())}"`);
    return `<img ${attrs.join(" ")} />`;
  }
  return title ? `![${alt}](${src} "${title.replace(/"/g, "&quot;")}")` : `![${alt}](${src})`;
}

/**
 * Tiptap's image with the dialog's attributes (class, width, height),
 * written back as markdown or as an `<img>` tag (imageMarkdown) and read
 * from either.
 */
export const LooparImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      class: { default: null },
      width: { default: null },
      height: { default: null },
    };
  },
  markdownTokenizer: {
    name: "htmlImage",
    level: "inline",
    start: (src: string) => src.search(/<img\b/i),
    tokenize(src: string) {
      const tag = IMG_TAG_RE.exec(src)?.[0];
      const image = tag && parseImgTag(tag);
      return image ? { type: "image", raw: tag, href: image.src, text: image.alt, title: image.title || null, attrs: image } : undefined;
    },
  },
  parseMarkdown: (token: any, helpers: any) => helpers.createNode("image", {
    src: token.href,
    alt: token.text || null,
    title: token.title || null,
    class: token.attrs?.class || null,
    width: token.attrs?.width || null,
    height: token.attrs?.height || null,
  }),
  renderMarkdown: (node: any) => imageMarkdown(node.attrs || {}),
});

function ImageForm({ initial, library, onChange }: { initial: ImageAttrs; library: ImageLibrary; onChange: (image: ImageAttrs) => void }) {
  const [image, setImage] = useState<ImageAttrs>(initial);
  const [uploading, setUploading] = useState(false);
  const [browsing, setBrowsing] = useState(false);
  const [broken, setBroken] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const set = (patch: Partial<ImageAttrs>) => {
    const next = { ...image, ...patch };
    setImage(next);
    onChange(next);
    if ("src" in patch) setBroken(false);
  };

  // Without a name of its own, the image is described by its file name.
  const fromFile = (src: string, name?: string) =>
    set({ src, ...(!image.alt && name ? { alt: name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ") } : {}) });

  const upload = (file?: File) => {
    if (!file) return;
    const body = new FormData();
    body.append("files[]", file);
    setUploading(true);
    loopar.call("File Manager", "upload", {
      // The app's library; the workspace's where the app's files are
      // read-only (an installed app in production).
      query: { ...(library || {}), fallback: "workspace" },
      body,
      freeze: false,
      // The whole response (not collapsed to its message): it has `files`.
      followRedirect: false,
      success: (r?) => {
        const uploaded = r?.files?.[0];
        if (uploaded?.src) fromFile(uploaded.src, file.name);
      },
      always: () => setUploading(false),
    });
  };

  return (
    <div className="grid gap-4">
      <div className="grid gap-1.5">
        <label className="text-sm font-medium">{__("Image")}</label>
        <div className="flex gap-2">
          <Input value={image.src} placeholder="https://…" onChange={(e) => set({ src: e.target.value })} className="flex-1" autoFocus />
          <Button type="button" variant="outline" className="gap-1.5" disabled={uploading} onClick={() => fileInput.current?.click()} title={__("Upload from this computer")}>
            {uploading ? <Loader2Icon className="size-4 animate-spin" /> : <MonitorUpIcon className="size-4" />}
            {__("Upload")}
          </Button>
          <Button type="button" variant="outline" className="gap-1.5" onClick={() => setBrowsing(true)} title={__("Choose from the file library")}>
            <DatabaseIcon className="size-4" />
            {__("Library")}
          </Button>
          <input
            ref={fileInput}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }}
          />
        </div>
      </div>
      <div className="grid gap-1.5">
        <label className="text-sm font-medium">{__("Alt text")}</label>
        <Input value={image.alt || ""} placeholder={__("What the image shows (read by screen readers and search engines)")} onChange={(e) => set({ alt: e.target.value })} />
      </div>
      <div className="grid gap-1.5">
        <label className="text-sm font-medium">{__("Title")}</label>
        <Input value={image.title || ""} placeholder={__("Shown on hover (optional)")} onChange={(e) => set({ title: e.target.value })} />
      </div>
      <div className="grid gap-1.5">
        <label className="text-sm font-medium">{__("Class")}</label>
        <Input value={image.class || ""} placeholder="rounded-lg shadow-md mx-auto w-full md:w-1/2" className="font-mono text-xs" onChange={(e) => set({ class: e.target.value })} />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="grid gap-1.5">
          <label className="text-sm font-medium">{__("Width")}</label>
          <Input value={image.width || ""} placeholder="auto" onChange={(e) => set({ width: e.target.value })} />
        </div>
        <div className="grid gap-1.5">
          <label className="text-sm font-medium">{__("Height")}</label>
          <Input value={image.height || ""} placeholder="auto" onChange={(e) => set({ height: e.target.value })} />
        </div>
      </div>
      <div className="flex max-h-[40vh] min-h-32 items-center justify-center overflow-auto rounded-md border bg-muted/30 p-2">
        {image.src && !broken
          ? <img src={image.src} alt={image.alt} title={image.title} width={image.width || undefined} height={image.height || undefined} className={cn("max-h-[38vh] max-w-full object-contain", image.class)} onError={() => setBroken(true)} />
          : (
            <span className="flex flex-col items-center gap-1 text-xs text-muted-foreground">
              <ImageIcon className="size-6" />
              {image.src ? __("The image can't be loaded from this link") : __("No image yet")}
            </span>
          )}
      </div>
      {browsing && (
        <FileBrowser
          library={library}
          hasTitle={false}
          accept="image/*"
          multiple={false}
          height={512}
          onClose={() => setBrowsing(false)}
          onSelect={(picked) => {
            const file = picked?.[0];
            if (file?.src) fromFile(file.src, file.name);
            setBrowsing(false);
          }}
        />
      )}
    </div>
  );
}
