import { loopar } from "loopar";
import { fileManage } from "../file-manage.ts";
import { PERMISSION_ALIASES } from "./permission-aliases.ts";

// Actions authorized by another action's grant are not grantable themselves:
// the framework's aliases and the controller's own (`static permissionAliases`).
const grantableIn = (ControllerClass) => (action) => {
  const key = String(action).toLowerCase();
  return !PERMISSION_ALIASES[key] && !(ControllerClass?.permissionAliases || {})[key];
};

export class ActionScanner {
  static async getActions(documentName, root, publicOnly = false) {
    try {
      const ControllerClass = await fileManage.importClass(
        loopar.makePath(root, `${documentName}Controller`)
      );
  
      if (!ControllerClass) return [];
  
      const candidates = loopar.extractControllerMethods(ControllerClass, null);
  
      if (candidates.length === 0) return [];
  
      const clean = action => action.replace(/^(public)?action/i, '');
      const grantable = grantableIn(ControllerClass);
  
      if (publicOnly) {
        const publicArr = (ControllerClass.publicActions ?? []).map(a => a.toLowerCase());
        const revoked = (ControllerClass.revokedPublicActions ?? []).map(a => String(a).toLowerCase());
        return candidates
          .filter(action =>
            action.startsWith('public') || publicArr.includes(action.toLowerCase())
          )
          .map(clean)
          .filter(action => !revoked.includes(action.toLowerCase()));
      }
  
      const enabled = ControllerClass.actionsEnabled;
      if (Array.isArray(enabled) && enabled.length > 0) {
        const enabledSet = new Set(enabled);
        return candidates
          .filter(action => enabledSet.has(clean(action)))
          .map(clean)
          .filter(grantable);
      }
  
      return candidates.map(clean).filter(grantable);
    } catch {
      return [];
    }
  }

  static async getAllActions(publicOnly = false) {
    const map  = [];
    const refs = loopar.getRefs() ?? {};

    await Promise.all(
      Object.values(refs).filter((ref) => !ref.is_storage).map(async (ref) => {
        const actions = await ActionScanner.getActions(ref.__NAME__, ref.__ROOT__, publicOnly);
        if (actions.length > 0) {
          for (const action of actions) {
            map.push({ document: ref.__NAME__, app: ref.__APP__, action });
          }
        }
      })
    );

    return map;
  }

  static async getPublicActions() {
    return ActionScanner.getAllActions(true);
  }

  /**
   * Actions each controller lists in `static restrictedActions`: no wildcard
   * grant covers them, only `*:*` or a grant naming them (PermissionManager).
   */
  static async getRestrictedActions() {
    const out = [];
    await Promise.all(Object.values(loopar.getRefs() ?? {}).map(async (ref) => {
      try {
        const ControllerClass = await fileManage.importClass(
          loopar.makePath(ref.__ROOT__, `${ref.__NAME__}Controller`)
        );
        for (const action of ControllerClass?.restrictedActions ?? []) {
          out.push({ document: ref.__NAME__, app: ref.__APP__, action: String(action) });
        }
      } catch { /* no controller */ }
    }));
    return out;
  }

  /** App that owns `documentName` (refs are keyed by normalized entity key). */
  static getApp(documentName) {
    const ref = loopar.getRef(documentName);
    return ref?.__APP__ ?? null;
  }
}