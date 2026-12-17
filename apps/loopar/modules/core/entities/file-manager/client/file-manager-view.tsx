import DeskUI from "@loopar/document/chrome/desk-ui";
import { useDocument } from "@loopar/document";
import { fileIcons } from "@@file/defaults";
import fileManager from "@@file/file-manager";
import { FallbackFile } from "@@file/fallback-file";

/** Custom body (no structure fields): the asset itself, full size. */
export default function FileManagerView() {
  const document = useDocument();
  const file = () => JSON.parse(document.Document.data.file_ref)[0];
  const icon = () => fileIcons[fileManager.getFileType(file())] || fileIcons["default"];

  return (
    <DeskUI docRef={document.ctrl}>
      <div class="flex h-full w-full flex-1 flex-col items-center justify-between p-3">
        <div class="container">
          {/* Full size first on the view page: the 200x200 preview (`previewSrc`)
              is meant for thumbnails in lists and cards. */}
          <FallbackFile src={file().src || file().previewSrc} icon={icon().icon} iconColor={file().color} />
        </div>
      </div>
    </DeskUI>
  );
}
