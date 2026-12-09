import { Modal } from "@dialog";
import { Entity } from "@loopar/loader";
import { __ } from "@global/i18n";

/** A picked file as a file input stores it (the shape the server writes for uploads). */
const asReference = (file?) => ({
  name: file.name,
  src: file.src,
  previewSrc: file.previewSrc,
  type: file.type,
  size: file.size,
  extention: file.extention,
});

export function Browser(props?) {
  return (
    <Entity
      name="File Manager"
      action="list"
      hasBreadcrumb={false}
      hasSidebar={false}
      {...props}
      onSelect={props.onSelect && ((files) => props.onSelect(files.map(asReference)))}
      inModal={false}
    />
  );
}

/**
 * Picks files already on the server: the File Manager explorer in a modal.
 * `onSelect(files)` gets the chosen files (one unless `multiple`).
 */
export function FileBrowser(props?) {
  return (
    <Modal
      position="top"
      size="full"
      title={__("Choose from the file library")}
      scrollable={true}
      open={true}
      hasFooter={false}
      onClose={() => {
        props.onClose && props.onClose();
      }}
    >
      <Browser {...props} inModal={props.inModal}/>
    </Modal>
  );
}
