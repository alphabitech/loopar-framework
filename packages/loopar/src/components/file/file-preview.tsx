import fileManager, {getExtention} from "@global/file-manager";
import { XIcon } from "@@tools/icons";
import { cn } from "@cn/lib/utils";
import { __ } from "@global/i18n";
import { fileIcons } from "./defaults";
import { FallbackFile } from "./fallback-file";

/** A file held by a file input: its preview, name and size; `onDelete` takes it out. */
export default function FilePreview({ file, onDelete, className }: Record<string, any>) {
  if (!file) return null;

  const type = fileManager.getFileType(file);
  const size = fileManager.getFileSize(file.rawFile?.size || file.size);
  const icon = fileIcons[type] || fileIcons["default"];

  return (
    <div className={cn("group relative h-[180px] w-[130px] flex-col items-center border p-2 shadow-sm transition-all hover:shadow-md", className)}>
      <FallbackFile
        src={file.previewSrc || file.src}
        fallbackSrc={file.src}
        icon={icon.icon}
        iconColor={icon.color}
      />
      <div className="absolute bottom-0 left-0 flex w-full flex-col space-y-0 p-1 pt-2 text-sm">
        <h3 className="w-full truncate font-medium leading-none" title={file.name}>
          {file.name.replace(/\.[^/.]+$/, '')}
        </h3>
        <p className="flex flex-row items-center justify-between text-xs text-muted-foreground">
          <span>{Array.isArray(size) ? size.join(" ") : size}</span>
          <span>.{getExtention(file.name)}</span>
        </p>
      </div>
      {onDelete && (
        <button
          type="button"
          className="absolute right-1 top-1 rounded-full bg-background/90 p-1 shadow transition-opacity [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100"
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); onDelete(file); }}
          aria-label={__("Remove {0}", file.name)}
          title={__("Remove")}
        >
          <XIcon className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}
