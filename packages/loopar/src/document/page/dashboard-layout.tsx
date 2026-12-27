import MetaComponent from "@meta-component";
import DeskUI from "../chrome/desk-ui";
import { defineLayout } from "../base/define-layout";
import { useDocument } from "../base/document-context";
import { __ } from "@global/i18n";

/**
 * A dashboard, an app's or one created in the desk: AppBar (its title) + its
 * blocks stacked with the app's gap (the same value rows use between
 * columns), no history. Rows of cards would otherwise touch.
 */
function DashboardBody({ ctrl, children }: Record<string, any>) {
  const { spacing = {} } = useDocument();
  // An app without one has "": the default, as rows do.
  const gap = parseFloat(spacing.gap);
  const elements = ctrl.__STRUCTURE__;

  return (
    <DeskUI docRef={ctrl}>
      <div className="flex w-full flex-col" style={{ rowGap: `${Number.isFinite(gap) ? gap : 1}rem` }}>
        {elements.length > 0 || children ? <MetaComponent elements={elements} parent={ctrl} /> : (
          <div className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
            {__("This dashboard is empty. Edit it to add charts, numbers and lists.")}
          </div>
        )}
        {children}
      </div>
    </DeskUI>
  );
}

export const DashboardLayout = defineLayout("DashboardLayout", DashboardBody);
