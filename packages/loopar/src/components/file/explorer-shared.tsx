import { useEffect, useRef, useState } from "react";
import loopar from "loopar";
import fileManager from "./file-manager";
import { fileIcons } from "./defaults";
import { cn } from "@cn/lib/utils";
import { __ } from "@global/i18n";

/** A server row of the explorer with its URLs and type (fileManager.getMappedFiles). */
export const mapRow = (row?) => fileManager.getMappedFiles([row])[0] || row;

/** "41.6 KB" ("—" when unknown). */
export const fileSize = (bytes?) => {
  const value = fileManager.getFileSize(bytes);
  return Array.isArray(value) ? value.filter((v) => v !== "").join(" ") : String(value);
};

/** The file's URL as an absolute address (for copying and sharing). */
export const absoluteUrl = (src = "") => {
  try { return new URL(src, window.location.origin).href; } catch { return src; }
};

export const iconOf = (file?) => fileIcons[fileManager.getFileType(file)] || fileIcons.default;

/** The library's name: the workspace's or the app's. */
export const driveLabel = (app?) => (app ? app : __("Workspace"));

/** Can `file` be picked with an `accept` list (".pdf, image/*")? */
export function accepts(file?, accept?) {
  const list = String(accept || "").split(",").map((a) => a.trim().toLowerCase()).filter(Boolean);
  if (!list.length || list.some((a) => a === "*" || a === "*/*" || a === "/*")) return true;
  const type = fileManager.getFileType(file) || "";
  const ext = String(file.extention || file.name?.split(".").pop() || "").toLowerCase();
  return list.some((a) => {
    if (a.startsWith(".")) return a.slice(1) === ext;
    if (a.endsWith("/*")) return type === a.slice(0, -2);
    if (a.includes("/")) return a.split("/")[1] === ext || (a.split("/")[1] === "svg+xml" && ext === "svg");
    return a === type || a === ext;
  });
}

/** Thumbnail of a file: the image itself, or its type's icon. */
export function FileThumb({ file, className, iconClassName, full = false }: Record<string, any>) {
  // 0: the preview (or the file at `full`), 1: the file itself, 2: the type's icon.
  const [attempt, setAttempt] = useState(0);
  const icon = iconOf(file);
  const Icon = icon.icon;
  const preferred = full ? (file.src || file.previewSrc) : (file.previewSrc || file.src);
  const src = attempt === 0 ? preferred : file.src;
  const failed = attempt >= 2 || (attempt === 1 && src === preferred);
  const fail = () => setAttempt((a) => (a === 0 && file.src && file.src !== preferred ? 1 : 2));
  const imgRef = useRef(null);
  // Hidden until it has loaded: a broken image (or its alt text) never shows.
  const [loaded, setLoaded] = useState(false);

  // A server-rendered <img> can load or fail before hydration attaches its handlers: check it once mounted.
  useEffect(() => {
    setLoaded(false);
    const img = imgRef.current;
    if (!img?.complete) return;
    img.naturalWidth > 0 ? setLoaded(true) : fail();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);
  const isImage = fileManager.getFileType(file) === "image";

  if (isImage && src && !failed) {
    return (
      <img
        src={src}
        alt={file.name}
        loading="lazy"
        decoding="async"
        draggable={false}
        ref={imgRef}
        // A missing thumbnail falls back to the file, then to the icon.
        onError={fail}
        onLoad={() => setLoaded(true)}
        className={cn("h-full w-full object-contain transition-opacity duration-200", loaded ? "opacity-100" : "opacity-0", className)}
      />
    );
  }

  return <Icon className={cn("h-1/2 w-1/2", icon.color, iconClassName)} aria-hidden="true" />;
}

/** `loopar.call` on the File Manager; errors are shown, `success` gets the response. */
export function request(action?, { query, body, success, error, freeze }: Record<string, any> = {}) {
  loopar.call("File Manager", action, {
    query,
    body,
    freeze,
    success: (r?) => success?.(r),
    error: (message?) => (error ? error(message) : loopar.throw(message)),
  });
}
