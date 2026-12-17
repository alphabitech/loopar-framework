import { useDocument } from '@loopar/document';
import { PageLayout } from '@loopar/page';
import { RolePermissionManager } from "./src/role-permission-manager.tsx";

export default function RolePermissionManagerPage() {
  const document = useDocument();
  // `?role=` / `?user=` preselect a subject; otherwise the last one used is restored.
  const role = () => document.Document?.role;
  const user = () => document.Document?.user;

  return (
    <PageLayout>
      <RolePermissionManager role={role() && role() !== "core" ? role() : undefined} user={user() || undefined} />
    </PageLayout>
  );
}
