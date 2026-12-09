import DeskUI from "../chrome/desk-ui";
import { defineLayout } from "../base/define-layout";
import { useDocument } from "../base/document-context";
import { DashboardBoard } from "@loopar/components/desk/dashboard-board";

function DashboardBody() {
  const { Document } = useDocument();
  const data: Record<string, any> = Document?.data || {};

  return <DashboardBoard name={data.name || Document?.name} description={data.description} items={data.items} link={null} />;
}

/** Dashboard record opened with `view`: the board instead of the form. */
export const DashboardLayout = defineLayout("DashboardLayout", ({ ctrl, children }: Record<string, any>) => (
  <DeskUI docRef={ctrl}>
    <DashboardBody />
    {children}
  </DeskUI>
));
