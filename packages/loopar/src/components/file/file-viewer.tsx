import { createEffect, For, Match, onSettled, Show, Switch } from "solid-js";
import { Modal } from "@dialog";
import { Button } from "@cn/components/ui/button";
import { ChevronLeftIcon, ChevronRightIcon, DownloadIcon, InfoIcon, LinkIcon, ExternalLinkIcon, Trash2Icon, CheckIcon } from "@@tools/icons";
import fileManager from "./file-manager";
import { FileThumb, fileSize } from "./explorer-shared";
import { cn } from "@cn/lib/utils";
import { __ } from "@global/i18n";

/** The file at full size: image, video, audio or PDF; any other type shows its icon. */
function Stage(props: { file: any; onDownload: (file: any) => void }) {
  const type = () => fileManager.getFileType(props.file);
  const ext = () => String(props.file.extention || "").toLowerCase();

  return (
    <Switch
      fallback={
        <div class="flex flex-col items-center gap-3 text-sm text-muted-foreground">
          <div class="flex h-32 w-32 items-center justify-center"><FileThumb file={props.file} iconClass="h-24 w-24" /></div>
          <span>{__("No preview for this type of file")}</span>
          <Button class="gap-1.5" variant="outline" size="sm" onClick={() => props.onDownload(props.file)}><DownloadIcon class="h-4 w-4" />{__("Download")}</Button>
        </div>
      }
    >
      <Match when={type() === "image"}>
        <img src={props.file.src} alt={props.file.name} class="absolute inset-0 m-auto h-full w-full select-none object-contain p-4" draggable={false} />
      </Match>
      <Match when={type() === "video"}>
        <video src={props.file.src} controls class="absolute inset-0 m-auto max-h-full max-w-full p-4" />
      </Match>
      <Match when={type() === "audio"}>
        <audio src={props.file.src} controls class="w-full max-w-lg" />
      </Match>
      <Match when={type() === "pdf" || ext() === "pdf"}>
        <iframe src={props.file.src} title={props.file.name} class="absolute inset-4 h-[calc(100%-2rem)] w-[calc(100%-2rem)] rounded border bg-white" />
      </Match>
    </Switch>
  );
}

/**
 * Carousel over the files of the explorer's current listing: arrows (and
 * the keyboard ← →, swipe on touch) move between them; the strip below jumps.
 */
export function FileViewer(props: {
  files: any[];
  index: number;
  onIndex: (i: number) => void;
  onClose: () => void;
  onDetails: (file: any) => void;
  onDownload: (file: any) => void;
  onCopyUrl: (file: any) => void;
  onDelete?: (file: any) => void;
  onPick?: (file: any) => void;
}) {
  const file = () => props.files[props.index];
  const count = () => props.files.length;
  const go = (step: number) => props.onIndex((props.index + step + count()) % count());
  let strip: HTMLDivElement | undefined;
  let touchX: number | null = null;

  onSettled(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.("input, textarea")) return;
      if (e.key === "ArrowLeft") { e.preventDefault(); go(-1); }
      if (e.key === "ArrowRight") { e.preventDefault(); go(1); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  createEffect(() => props.index, (index) => {
    strip?.querySelector(`[data-index="${index}"]`)?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  });

  const iconButton = "h-8 w-8 gap-1.5";

  return (
    <Show when={file()}>
      <Modal open={true} size="full" title={file().name} hasFooter={false} onClose={props.onClose}>
        {/* Fills the modal: the stage takes what the bar and the strip leave; the strip sits at the bottom. */}
        <div class="flex min-h-0 w-full min-w-0 flex-1 flex-col gap-3">
          <div class="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span class="tabular-nums">{__("{0} of {1}", [props.index + 1, count()])}</span>
            <span>·</span>
            <span>{fileSize(file().size)}</span>
            <Show when={file().folder}><span>·</span><span class="truncate">{file().folder}</span></Show>
            <div class="ml-auto flex items-center gap-1">
              <Show when={props.onPick}>
                <Button class="gap-1.5" size="sm" onClick={() => props.onPick(file())}><CheckIcon class="h-4 w-4" />{__("Select")}</Button>
              </Show>
              <Button class="gap-1.5" variant="ghost" size="sm" onClick={() => props.onDetails(file())}><InfoIcon class="h-4 w-4" />{__("Details")}</Button>
              <Button variant="ghost" size="icon" class={iconButton} onClick={() => props.onCopyUrl(file())} title={__("Copy link")} aria-label={__("Copy link")}><LinkIcon class="h-4 w-4" /></Button>
              <Button variant="ghost" size="icon" class={iconButton} onClick={() => window.open(file().src, "_blank", "noopener")} title={__("Open in a new tab")} aria-label={__("Open in a new tab")}><ExternalLinkIcon class="h-4 w-4" /></Button>
              <Button variant="ghost" size="icon" class={iconButton} onClick={() => props.onDownload(file())} title={__("Download")} aria-label={__("Download")}><DownloadIcon class="h-4 w-4" /></Button>
              <Show when={props.onDelete}>
                <Button variant="ghost" size="icon" class={cn(iconButton, "text-destructive hover:text-destructive")} onClick={() => props.onDelete(file())} title={__("Delete")} aria-label={__("Delete")}><Trash2Icon class="h-4 w-4" /></Button>
              </Show>
            </div>
          </div>

          <div
            class="relative flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden rounded-lg bg-muted/40"
            onTouchStart={(e) => { touchX = e.touches[0].clientX; }}
            onTouchEnd={(e) => {
              if (touchX === null) return;
              const dx = e.changedTouches[0].clientX - touchX;
              touchX = null;
              if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
            }}
          >
            {/* A new file mounts a new stage (a video stops, an image loads fresh). */}
            <For each={[file()]}>{(f) => <Stage file={f} onDownload={props.onDownload} />}</For>
            <Show when={count() > 1}>
              <Button variant="secondary" size="icon" class="absolute left-3 top-1/2 h-10 w-10 -translate-y-1/2 gap-1.5 rounded-full shadow" onClick={() => go(-1)} aria-label={__("Previous")}>
                <ChevronLeftIcon class="h-5 w-5" />
              </Button>
              <Button variant="secondary" size="icon" class="absolute right-3 top-1/2 h-10 w-10 -translate-y-1/2 gap-1.5 rounded-full shadow" onClick={() => go(1)} aria-label={__("Next")}>
                <ChevronRightIcon class="h-5 w-5" />
              </Button>
            </Show>
          </div>

          <Show when={count() > 1}>
            <div ref={strip} class="flex w-full shrink-0 gap-2 overflow-x-auto pb-1 [&>:first-child]:ml-auto [&>:last-child]:mr-auto">
              <For each={props.files}>{(f, i) => (
                <button
                  type="button"
                  data-index={i()}
                  onClick={() => props.onIndex(i())}
                  class={cn(
                    "flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted/40 p-1 transition",
                    i() === props.index ? "border-primary ring-2 ring-primary" : "opacity-60 hover:opacity-100",
                  )}
                  title={f.name}
                  aria-label={f.name}
                  aria-current={i() === props.index ? "true" : undefined}
                >
                  <FileThumb file={f} iconClass="h-7 w-7" />
                </button>
              )}</For>
            </div>
          </Show>
        </div>
      </Modal>
    </Show>
  );
}
