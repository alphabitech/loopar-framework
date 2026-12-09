import { useCallback, useRef } from "react";
import loopar, { useRealtime } from "loopar";
import {
  AuthContext, initPermissions, refreshPermissionSets,
  award as checkPermission, scope as permissionScope, canOn as checkRecordPermission,
} from "./permissions";

/**
 * Fills the page's permissions (context/permissions.js) and keeps them fresh
 * on `permissionsChanged`. Only this provider lives here: the checks
 * (award, scope, canOn, useAuth) are imported from @context/permissions.
 */
export function AuthProvider({ permissions: initialPermissions, userId, children }: Record<string, any>) {
  const initialized = useRef(false);
  if (!initialized.current) {
    initPermissions(initialPermissions, userId);
    initialized.current = true;
  }

  const refreshPermissions = useCallback(async () => {
    try {
      // In the desk, the menu comes along: modules and apps appear or go
      // with the permissions (App listens to workspace-meta and redraws).
      const inDesk = typeof window !== "undefined" && window.location.pathname.startsWith("/desk");
      const data = await loopar.call(
        "Role Permission Manager",
        "getOwnPermissions",
        { query: { user: userId, ...(inDesk ? { menu: 1 } : {}) }, freeze: false, notifyError: false }
      );
      refreshPermissionSets(data);
      if (data?.desk_menu?.menu_data) loopar.emit("workspace-meta", data.desk_menu);
    } catch (err) {

      console.error("[AuthProvider] Failed to refresh permissions:", err);
    }
  }, [userId]);

  // One read per burst of events: a read already queued covers later events,
  // and one in flight is followed by a single re-read.
  const refreshState = useRef({ timer: null, running: false, again: false });
  const scheduleRefresh = useCallback(() => {
    const st = refreshState.current;
    if (st.running) { st.again = true; return; }
    if (st.timer) return;
    st.timer = setTimeout(async () => {
      st.timer = null;
      st.running = true;
      await refreshPermissions();
      st.running = false;
      if (st.again) { st.again = false; scheduleRefresh(); }
    }, 300);
  }, [refreshPermissions]);

  useRealtime(`permissionsChanged`, scheduleRefresh);

  const award = useCallback((document?, action?) => {
    return checkPermission(document, action);
  }, []);

  const scope = useCallback((document?, action?) => {
    return permissionScope(document, action);
  }, []);

  const canOn = useCallback((document?, action?, record?, opts?) => {
    return checkRecordPermission(document, action, record, opts);
  }, []);

  return (
    <AuthContext.Provider value={{ award, scope, canOn, userId }}>
      {children}
    </AuthContext.Provider>
  );
}
