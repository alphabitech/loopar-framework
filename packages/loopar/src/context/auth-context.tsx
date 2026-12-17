import type { JSX } from "@solidjs/web";
import loopar, { useRealtime } from "loopar";
import {
  AuthContext, initPermissions, refreshPermissionSets,
  award, scope, canOn,
} from "./permissions";

/**
 * Fills the page's permissions (context/permissions.ts) and keeps them fresh
 * on `permissionsChanged`. Only this provider lives here: the checks
 * (award, scope, canOn, useAuth) are imported from @context/permissions.
 */
export function AuthProvider(props: { permissions?: any; userId?: string; children?: JSX.Element }) {
  // Once, before anything below reads a permission.
  initPermissions(props.permissions, props.userId);

  const refreshPermissions = async () => {
    try {
      // In the desk, the menu comes along: modules and apps appear or go
      // with the permissions (App listens to workspace-meta and redraws).
      const inDesk = typeof window !== "undefined" && window.location.pathname.startsWith("/desk");
      const data = await loopar.call(
        "Role Permission Manager",
        "getOwnPermissions",
        { query: { user: props.userId, ...(inDesk ? { menu: 1 } : {}) }, freeze: false, notifyError: false }
      );
      refreshPermissionSets(data);
      if (data?.desk_menu?.menu_data) loopar.emit("workspace-meta", data.desk_menu);
    } catch (err) {
      console.error("[AuthProvider] Failed to refresh permissions:", err);
    }
  };

  // One read per burst of events: a read already queued covers later events,
  // and one in flight is followed by a single re-read.
  const st = { timer: null, running: false, again: false };
  const scheduleRefresh = () => {
    if (st.running) { st.again = true; return; }
    if (st.timer) return;
    st.timer = setTimeout(async () => {
      st.timer = null;
      st.running = true;
      await refreshPermissions();
      st.running = false;
      if (st.again) { st.again = false; scheduleRefresh(); }
    }, 300);
  };

  useRealtime(`permissionsChanged`, scheduleRefresh);

  return (
    <AuthContext value={{ award, scope, canOn, get userId() { return props.userId; } }}>
      {props.children}
    </AuthContext>
  );
}
