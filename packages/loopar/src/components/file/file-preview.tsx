import { Show } from "solid-js";
import fileManager, {getExtention} from "@global/file-manager";
import { XIcon } from "@@tools/icons";
import { cn } from "@cn/lib/utils";
import { __ } from "@global/i18n";
import { fileIcons } from "./defaults";
import { FallbackFile } from "./fallback-file";

/** A file held by a file input: its preview, name and size; `onDelete` takes it out. */
export default function FilePreview(props: { file: any; onDelete?: ((file: any) => void) | null; class?: string }) {
  const type = () => fileManager.getFileType(props.file);
  const size = () => fileManager.getFileSize(props.file.rawFile?.size || props.file.size);
  const icon = () => fileIcons[type()] || fileIcons["default"];

  return (
    <Show when={props.file}>
      <div class={cn("group relative h-[180px] w-[130px] flex-col items-center border p-2 shadow-sm transition-all hover:shadow-md", props.class)}>
        <FallbackFile
          src={props.file.previewSrc || props.file.src}
          fallbackSrc={props.file.src}
          icon={icon().icon}
          iconColor={icon().color}
        />
        <div class="absolute bottom-0 left-0 flex w-full flex-col space-y-0 p-1 pt-2 text-sm">
          <h3 class="w-full truncate font-medium leading-none" title={props.file.name}>
            {props.file.name.replace(/\.[^/.]+$/, "")}
          </h3>
          <p class="flex flex-row items-center justify-between text-xs text-muted-foreground">
            <span>{((v: any) => (Array.isArray(v) ? v.join(" ") : v))(size())}</span>
            <span>.{getExtention(props.file.name)}</span>
          </p>
        </div>
        <Show when={props.onDelete}>
          <button
            type="button"
            class="absolute right-1 top-1 rounded-full bg-background/90 p-1 shadow transition-opacity [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100"
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); props.onDelete(props.file); }}
            aria-label={__("Remove {0}", props.file.name)}
            title={__("Remove")}
          >
            <XIcon class="h-3.5 w-3.5" />
          </button>
        </Show>
      </div>
    </Show>
  );
}
