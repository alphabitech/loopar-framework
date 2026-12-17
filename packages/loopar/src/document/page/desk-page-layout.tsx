import type { JSX } from "@solidjs/web";
import MetaComponent from "@meta-component";
import DeskUI from "../chrome/desk-ui";
import { defineLayout } from "../base/define-layout";
import { useDocument } from "../base/document-context";

/**
 * Desk Page document: AppBar (the page title) + its blocks stacked with the
 * app's gap (the same value rows use between columns), no history. Rows of
 * cards would otherwise touch.
 */
function DeskPageBody(props: { ctrl: any; children?: JSX.Element }) {
  const document = useDocument();
  const gap = () => {
    const value = Number(document.spacing?.gap ?? 1);
    return Number.isFinite(value) ? value : 1;
  };

  return (
    <DeskUI docRef={props.ctrl}>
      <div class="flex w-full flex-col" style={{ "row-gap": `${gap()}rem` }}>
        <MetaComponent elements={props.ctrl.__STRUCTURE__} parent={props.ctrl} />
        {props.children}
      </div>
    </DeskUI>
  );
}

export const DeskPageLayout = defineLayout("DeskPageLayout", DeskPageBody);
