import { useEffect, useRef } from "react";
import { Modal } from "@dialog";
import { Button } from "@cn/components/ui/button";
import { ChevronLeftIcon, ChevronRightIcon, DownloadIcon, InfoIcon, LinkIcon, ExternalLinkIcon, Trash2Icon, CheckIcon } from "@@tools/icons";
import fileManager from "./file-manager";
import { FileThumb, fileSize } from "./explorer-shared";
import { cn } from "@cn/lib/utils";
import { __ } from "@global/i18n";

/** The file at full size: image, video, audio or PDF; any other type shows its icon. */
function Stage({ file, onDownload }: Record<string, any>) {
  const type = fileManager.getFileType(file);
  const ext = String(file.extention || "").toLowerCase();

  if (type === "image") {
    return <img key={file.name} src={file.src} alt={file.name} className="absolute inset-0 m-auto h-full w-full select-none object-contain p-4" draggable={false} />;
  }
  if (type === "video") {
    return <video key={file.name} src={file.src} controls className="absolute inset-0 m-auto max-h-full max-w-full p-4" />;
  }
  if (type === "audio") {
    return <audio key={file.name} src={file.src} controls className="w-full max-w-lg" />;
  }
  if (type === "pdf" || ext === "pdf") {
    return <iframe key={file.name} src={file.src} title={file.name} className="absolute inset-4 h-[calc(100%-2rem)] w-[calc(100%-2rem)] rounded border bg-white" />;
  }

  return (
    <div className="flex flex-col items-center gap-3 text-sm text-muted-foreground">
      <div className="flex h-32 w-32 items-center justify-center"><FileThumb file={file} iconClassName="h-24 w-24" /></div>
      <span>{__("No preview for this type of file")}</span>
      <Button className="gap-1.5" variant="outline" size="sm" onClick={() => onDownload(file)}><DownloadIcon className="h-4 w-4" />{__("Download")}</Button>
    </div>
  );
}

/**
 * Carousel over the files of the explorer's current listing: arrows (and
 * the keyboard ← →, swipe on touch) move between them; the strip below jumps.
 */
export function FileViewer({ files, index, onIndex, onClose, onDetails, onDownload, onCopyUrl, onDelete, onPick }: Record<string, any>) {
  const file = files[index];
  const strip = useRef(null);
  const touch = useRef(null);
  const count = files.length;
  const go = (step?) => onIndex((index + step + count) % count);

  useEffect(() => {
    const onKey = (e?) => {
      if (e.target.closest?.("input, textarea")) return;
      if (e.key === "ArrowLeft") { e.preventDefault(); go(-1); }
      if (e.key === "ArrowRight") { e.preventDefault(); go(1); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useEffect(() => {
    strip.current?.querySelector(`[data-index="${index}"]`)?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  }, [index]);

  if (!file) return null;

  const swipe = {
    onTouchStart: (e?) => { touch.current = e.touches[0].clientX; },
    onTouchEnd: (e?) => {
      if (touch.current === null) return;
      const dx = e.changedTouches[0].clientX - touch.current;
      touch.current = null;
      if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
    },
  };

  return (
    <Modal open={true} size="full" title={file.name} hasFooter={false} onClose={onClose}>
      {/* Fills the modal: the stage takes what the bar and the strip leave; the strip sits at the bottom. */}
      <div className="flex min-h-0 w-full min-w-0 flex-1 flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span className="tabular-nums">{__("{0} of {1}", [index + 1, count])}</span>
          <span>·</span>
          <span>{fileSize(file.size)}</span>
          {file.folder && <><span>·</span><span className="truncate">{file.folder}</span></>}
          <div className="ml-auto flex items-center gap-1">
            {onPick && <Button className="gap-1.5" size="sm" onClick={() => onPick(file)}><CheckIcon className="h-4 w-4" />{__("Select")}</Button>}
            <Button className="gap-1.5" variant="ghost" size="sm" onClick={() => onDetails(file)}><InfoIcon className="h-4 w-4" />{__("Details")}</Button>
            <Button variant="ghost" size="icon" className="gap-1.5 h-8 w-8" onClick={() => onCopyUrl(file)} title={__("Copy link")} aria-label={__("Copy link")}><LinkIcon className="h-4 w-4" /></Button>
            <Button variant="ghost" size="icon" className="gap-1.5 h-8 w-8" onClick={() => window.open(file.src, "_blank", "noopener")} title={__("Open in a new tab")} aria-label={__("Open in a new tab")}><ExternalLinkIcon className="h-4 w-4" /></Button>
            <Button variant="ghost" size="icon" className="gap-1.5 h-8 w-8" onClick={() => onDownload(file)} title={__("Download")} aria-label={__("Download")}><DownloadIcon className="h-4 w-4" /></Button>
            {onDelete && <Button variant="ghost" size="icon" className="gap-1.5 h-8 w-8 text-destructive hover:text-destructive" onClick={() => onDelete(file)} title={__("Delete")} aria-label={__("Delete")}><Trash2Icon className="h-4 w-4" /></Button>}
          </div>
        </div>

        <div className="relative flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden rounded-lg bg-muted/40" {...swipe}>
          <Stage file={file} onDownload={onDownload} />
          {count > 1 && (
            <>
              <Button variant="secondary" size="icon" className="gap-1.5 absolute left-3 top-1/2 h-10 w-10 -translate-y-1/2 rounded-full shadow" onClick={() => go(-1)} aria-label={__("Previous")}>
                <ChevronLeftIcon className="h-5 w-5" />
              </Button>
              <Button variant="secondary" size="icon" className="gap-1.5 absolute right-3 top-1/2 h-10 w-10 -translate-y-1/2 rounded-full shadow" onClick={() => go(1)} aria-label={__("Next")}>
                <ChevronRightIcon className="h-5 w-5" />
              </Button>
            </>
          )}
        </div>

        {count > 1 && (
          <div ref={strip} className="flex w-full shrink-0 gap-2 overflow-x-auto pb-1 [&>:first-child]:ml-auto [&>:last-child]:mr-auto">
            {files.map((f, i) => (
              <button
                key={f.name}
                type="button"
                data-index={i}
                onClick={() => onIndex(i)}
                className={cn(
                  "flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted/40 p-1 transition",
                  i === index ? "border-primary ring-2 ring-primary" : "opacity-60 hover:opacity-100",
                )}
                title={f.name}
                aria-label={f.name}
                aria-current={i === index ? "true" : undefined}
              >
                <FileThumb file={f} iconClassName="h-7 w-7" />
              </button>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}
