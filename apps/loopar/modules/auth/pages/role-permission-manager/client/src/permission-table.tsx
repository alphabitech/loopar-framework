'use strict';

import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import loopar from "loopar";
import { cap, getOwnActions, makeGridCols, buildPermissionsFromResolved, resolveCell, updateCell, updateColumn, updateAllDoc, permKey, scopeOf, nextScope, SCOPE_LABEL } from "../helper";
import { Checkbox } from "./Checkbox.tsx";
import { OwnChip } from "./own-chip.tsx";
import { AppTabs } from "./app-tabs.tsx";
import { usePersist } from "@services/persist-state";
import { __ } from "loopar";

const EMPTY = { direct: [], inherited: {}, denied: [], scopes: {} };

/**
 * The grid: documents × actions for ONE subject (a role or a user).
 * Every cell is resolved client-side from the server payload
 * (direct / inherited / denied / scopes) so it can show WHERE a grant
 * comes from (a wildcard, an app-level grant, a role) and its scope.
 */
export function PermissionTable(props: {
  role?: string | null;
  user?: string | null;
  catalog: any;
  commonActions: string[];
  reach?: any;
  readOnly?: boolean;
  manager?: string;
  refreshKey?: number;
}) {
  const manager = props.manager ?? "general";
  const [resolved, setResolved] = createSignal<any>(EMPTY, { ownedWrite: true });
  const [permissions, setPermissions] = createSignal<Record<string, any>>({}, { ownedWrite: true });
  const [currentApp, setCurrentApp] = usePersist(`${manager}currentApp`, null);
  const [search, setSearch] = usePersist(`${manager}search`, "");
  const [saving, setSaving] = createSignal<string | null>(null, { ownedWrite: true });
  const [expanded, setExpanded] = createSignal<Record<string, boolean>>({}, { ownedWrite: true });
  const [loading, setLoading] = createSignal(false, { ownedWrite: true });
  const [pending, setPending] = createSignal(false, { ownedWrite: true });

  const mode = () => (props.user ? "User" : "Role");
  const entity = () => props.user || props.role;
  const readOnly = () => !!props.readOnly;

  const refreshResolved = async () => {
    const catalog = props.catalog;
    if (!catalog) return;
    if (!entity()) {
      setResolved(EMPTY);
      setPermissions(buildPermissionsFromResolved(catalog, EMPTY));
      return;
    }
    setPending(true);
    const data = await loopar.call("Role Permission Manager", "getResolvedPermissions", { query: { role: props.role, user: props.user } });
    const next = {
      direct: data?.direct ?? data?.assigned ?? [],
      inherited: data?.inherited ?? {},
      denied: data?.denied ?? [],
      scopes: data?.scopes ?? {},
      modules: data?.modules ?? {},
      restricted: data?.restricted ?? [],
      linkReads: data?.linkReads ?? {},
    };
    setResolved(next);
    setPermissions(buildPermissionsFromResolved(catalog, next));
    setPending(false);
  };

  createEffect(
    () => [props.catalog, props.role, props.user],
    ([catalog]) => {
      if (!catalog) return;
      setLoading(true);
      refreshResolved().finally(() => setLoading(false));
    },
  );

  createEffect(() => props.refreshKey, (key) => { if (key) refreshResolved(); });

  createEffect(
    () => ({ app: currentApp(), apps: Object.keys(permissions()) }),
    ({ app, apps }) => { if (!app && apps.length) setCurrentApp(apps[0]); },
  );

  // ---- server calls (optimistic UI, then re-read the truth) ----------------
  const call = (action: string, body: Record<string, any>, key: string, revert?: () => void) => {
    setSaving(key);
    loopar.call("Role Permission Manager", action, {
      body: { mode: mode(), entity: entity(), ...body },
      success: async () => { setSaving(null); await refreshResolved(); },
      error: () => { revert?.(); setSaving(null); refreshResolved(); },
    });
  };

  const handleToggle = (document: string, action: string, assign: boolean) => {
    const app = currentApp();
    setPermissions((prev) => updateCell(prev, app, document, action, assign));
    call("toggle", { document, action, assign }, permKey(document, action),
      () => setPermissions((prev) => updateCell(prev, app, document, action, !assign)));
  };

  const handleSetScope = (document: string, action: string, scope: string) => {
    call("setScope", { document, action, scope }, permKey(document, action));
  };

  const handleToggleAll = (document: string, assign: boolean) => {
    setPermissions((prev) => updateAllDoc(prev, currentApp(), document, assign));
    call("toggleAll", { document, assign }, `${document}:*`);
  };

  const handleToggleCol = (action: string) => {
    const docs: Record<string, any> = permissions()[currentApp()] ?? {};
    let total = 0, assigned = 0;
    for (const acts of Object.values(docs)) if (action in acts) { total++; if (acts[action]) assigned++; }
    const assign = assigned < total;
    setPermissions((prev) => updateColumn(prev, currentApp(), action, assign));
    call("toggleCol", { app: currentApp(), action, assign }, `*:${action}`);
  };

  // App-level grant (the "Whole app" row): App:<app>:<action> or App:<app>:*
  const handleToggleApp = (action: string, assign: boolean, scope?: string) => {
    call("toggleApp", { app: currentApp(), action, assign, scope }, `App:${currentApp()}:${action}`);
  };

  const handleSetAppScope = (action: string, scope: string) => {
    call("setScope", { document: `App:${currentApp()}`, action, scope }, `App:${currentApp()}:${action}`);
  };

  // ---- derived -------------------------------------------------------------
  const currentDocs = (): Record<string, any> => permissions()[currentApp()] ?? {};

  // What the signed-in user can't give isn't shown (the server refuses it anyway).
  const appActions = () => (props.reach?.appGrants ? new Set(props.reach.appGrants[currentApp()] ?? []) : null);
  const canApp = (action: string) => !readOnly() && (!appActions() || appActions().has(action));
  const wholeDocs = () => (props.reach?.wholeDocs ? new Set(props.reach.wholeDocs) : null);
  const canWholeDoc = (doc: string) => !readOnly() && (!wholeDocs() || wholeDocs().has(doc));

  const hasAnyOwn = createMemo(() => Object.values(currentDocs()).some((acts) => getOwnActions(acts, props.commonActions).length > 0));
  const gridCols = () => makeGridCols(props.commonActions, hasAnyOwn());

  const directKeys = createMemo(() => new Set((resolved().direct ?? []).map((k) => k.toLowerCase())));
  const appKeyOf = (action: string) => permKey(`App:${currentApp()}`, action).toLowerCase();
  const appAll = () => directKeys().has(`app:${String(currentApp()).toLowerCase()}:*`);
  const appActionDirect = (action: string) => directKeys().has(appKeyOf(action));
  const appRowScope = (action: string) => {
    const s: Record<string, any> = resolved().scopes ?? {};
    const scopeAt = (k: string) => scopeOf(Object.entries(s).find(([sk]) => sk.toLowerCase() === k)?.[1]);
    if (appActionDirect(action)) return scopeAt(appKeyOf(action));
    if (appAll()) return scopeAt(`app:${String(currentApp()).toLowerCase()}:*`);
    return null;
  };
  // In user mode the app row may also be inherited from a role.
  const appRowInherited = (action: string) => {
    const inh: Record<string, any> = resolved().inherited ?? {};
    const find = (k: string) => Object.entries(inh).find(([ik]) => ik.toLowerCase() === k)?.[1];
    return find(appKeyOf(action)) || find(`app:${String(currentApp()).toLowerCase()}:*`) || null;
  };

  const colState = (action: string) => {
    let total = 0, assigned = 0;
    for (const acts of Object.values(currentDocs())) if (action in acts) { total++; if (acts[action]) assigned++; }
    if (!total) return "none";
    if (assigned === total) return "all";
    return assigned > 0 ? "partial" : "off";
  };

  const docState = (acts: Record<string, boolean>) => {
    const vals = Object.values(acts);
    if (!vals.length) return "none";
    if (vals.every(Boolean)) return "all";
    return vals.some(Boolean) ? "partial" : "off";
  };

  const filtered = createMemo(() =>
    Object.entries(currentDocs()).filter(([doc]) => doc.toLowerCase().includes((search() || "").toLowerCase())));

  const viaLabel = (cell: any) => {
    if (cell.kind === "wildcard") return `via ${cell.via}`;
    if (cell.kind === "role") return `via ${cell.via.join(", ")}`;
    if (cell.kind === "link") return `search only: linked from ${cell.via.join(", ")}`;
    return null;
  };
  // Cells this subject can't change from here: a link read follows the
  // linking documents' grants; in a role, a grant of a role it includes
  // belongs to that role (edit it there, or drop the include).
  // A role is read-only to who may not edit roles (they still see what it gives).
  const lockedCell = (cell: any) => readOnly() || cell?.kind === "link" || (mode() === "Role" && cell?.kind === "role");

  const PILL = {
    own: "bg-amber-500 text-white border-amber-400 shadow opacity-100",
    portal: "bg-sky-500 text-white border-sky-400 shadow opacity-100",
  };
  const ScopePill = (pill: { scope: any; onClick: (next: string) => void }) => {
    const current = () => scopeOf(pill.scope);
    const next = () => nextScope(current());
    return (
      <button type="button" title={`Scope: ${SCOPE_LABEL[current()]} — click for ${SCOPE_LABEL[next()]}`}
        onClick={(e) => { e.stopPropagation(); pill.onClick(next()); }}
        class={`absolute -bottom-2 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full border px-1.5 py-[2px] text-[10px] font-semibold leading-none transition-all
          ${PILL[current()] ?? "border-border bg-background text-muted-foreground opacity-0 group-hover/cell:opacity-100"}`}>
        {current()}
      </button>
    );
  };

  const Spinner = () => (
    <div class="inline-flex h-8 w-8 items-center justify-center"><div class="h-3 w-3 animate-spin rounded-full border border-border border-t-primary" /></div>
  );

  return (
    <Show
      when={!loading()}
      fallback={
        <div class="flex items-center justify-center py-12 text-sm text-muted-foreground">
          <div class="mr-2 h-4 w-4 animate-spin rounded-full border border-border border-t-primary" />
          {__("Loading permissions...")}
        </div>
      }
    >
      <div class="flex min-h-0 flex-1 flex-col overflow-hidden">
        <AppTabs
          permissions={permissions()}
          currentApp={currentApp()}
          onSelect={(app) => { setCurrentApp(app); setSearch(""); }}
          search={search()}
          onSearch={setSearch}
        />

        <div
          class="min-h-0 flex-1 overflow-auto transition-opacity duration-200"
          style={{ opacity: pending() ? 0.4 : 1, "pointer-events": pending() ? "none" : "auto", "scrollbar-width": "thin" }}
        >
          {/* Header */}
          <div class="sticky top-0 z-10 border-b border-border bg-secondary text-xs">
            <div class="grid bg-secondary" style={{ "grid-template-columns": gridCols(), "min-width": "max-content" }}>
              <div class="sticky left-0 z-20 flex items-center border-r border-border bg-secondary px-4 py-2">
                <span class="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">{__("Document")}</span>
              </div>
              <For each={props.commonActions}>{(a) => {
                const state = () => colState(a);
                return (
                  <div class="flex flex-col items-center gap-1 px-1 py-2">
                    <span class={`text-[9px] font-semibold uppercase tracking-wider ${state() === "all" ? "text-primary" : state() === "partial" ? "text-amber-500" : "text-muted-foreground"}`}>{a}</span>
                    <Checkbox checked={state() === "all"} partial={state() === "partial"} onClick={() => !readOnly() && handleToggleCol(a)} />
                  </div>
                );
              }}</For>
              <Show when={hasAnyOwn()}>
                <div class="flex items-center px-3 py-2">
                  <span class="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">{__("Custom")}</span>
                </div>
              </Show>
            </div>
          </div>

          {/* Whole-app row (App:<app> grants) */}
          <Show when={currentApp() && !readOnly() && (!appActions() || appActions().size > 0)}>
            <div class="grid border-b border-border bg-primary/[.04] text-xs" style={{ "grid-template-columns": gridCols(), "min-width": "max-content" }}>
              <div class="sticky left-0 z-[5] flex items-center gap-2 whitespace-nowrap border-r border-border bg-primary/[.04] px-3 py-1.5 font-medium text-foreground">
                <span class="w-4 flex-shrink-0" />
                <span class="text-[12px]">{__("Whole app")}</span>
                <span class="rounded-full border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-[9px] text-primary">{__("App:")}{currentApp()}</span>
                <Show when={canApp("*")}>
                  <button type="button"
                    onClick={() => handleToggleApp("*", !appAll())}
                    title={appAll() ? "Remove App:*:* — every action on every document of this app" : "Grant every action on every document of this app (App:*:*)"}
                    class={`ml-auto flex-shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] transition-all
                      ${appAll() ? "border-primary/25 bg-primary/10 text-primary hover:bg-primary/20" : "border-border bg-transparent text-muted-foreground hover:border-input"}`}>
                    {appAll() ? "✓ All" : "+ All"}
                  </button>
                </Show>
              </div>

              <For each={props.commonActions}>{(action) => {
                const key = () => `App:${currentApp()}:${action}`;
                const direct = () => appActionDirect(action);
                const covered = () => appAll() && !direct();
                const inheritedRoles = () => (!direct() && !appAll() ? appRowInherited(action) : null);
                const scope = () => appRowScope(action);
                const cellScope = () => scope() ?? (inheritedRoles() ? scopeOf(resolved().scopes?.[appKeyOf(action)]) : null);
                const title = () => (direct() ? `Direct: ${key()}`
                  : covered() ? `via App:${currentApp()}:*`
                  : inheritedRoles() ? `via ${inheritedRoles().join(", ")}`
                  : `Grant ${action} on every document of ${currentApp()}`);
                return (
                  <Show when={canApp(action)} fallback={<div />}>
                    <div class="flex items-center justify-center py-0.5">
                      <Show when={saving() !== key()} fallback={<Spinner />}>
                        <div class="group/cell relative">
                          <Checkbox
                            checked={direct()}
                            inherited={covered() || !!inheritedRoles()}
                            scope={cellScope()}
                            title={title()}
                            onClick={() => ((covered() || inheritedRoles()) ? handleToggleApp(action, true) : handleToggleApp(action, !direct()))}
                          />
                          <Show when={direct()}>
                            <ScopePill scope={scope()} onClick={(next) => handleSetAppScope(action, next)} />
                          </Show>
                        </div>
                      </Show>
                    </div>
                  </Show>
                );
              }}</For>
              <Show when={hasAnyOwn()}><div /></Show>
            </div>
          </Show>

          {/* Rows */}
          <Show
            when={!(filtered().length === 0 && (search() || "").length > 0)}
            fallback={
              <div class="flex items-center justify-center p-12 text-sm text-muted-foreground">
                {__("No documents match")} <strong class="ml-1">"{search()}"</strong>
              </div>
            }
          >
            <For each={filtered()}>{([doc, acts]) => {
              const extras = () => getOwnActions(acts, props.commonActions);
              const extraAssigned = () => extras().filter((a) => acts[a]).length;
              const state = () => docState(acts);
              const allChecked = () => state() === "all";
              const cellOf = (a: string) => resolveCell(resolved(), currentApp(), doc, a);
              // Row label: where most of this row comes from (first granted common cell)
              const rowVia = () => {
                const first = props.commonActions.map(cellOf).find((c) => c.granted && c.kind !== "direct");
                return first ? viaLabel(first) : null;
              };
              const hasOverride = () => props.commonActions.some((a) => { const c = cellOf(a); return c.kind === "direct" || c.kind === "deny"; });

              return (
                <div>
                  <div class="group grid border-b border-border/50 text-xs transition-colors hover:bg-primary/[.02]"
                    style={{ "grid-template-columns": gridCols(), "min-width": "max-content" }}>
                    <div class="sticky left-0 z-[5] flex items-center gap-1.5 whitespace-nowrap border-r border-border bg-card px-3 py-1.5 font-medium text-foreground transition-colors group-hover:bg-primary/[.02]">
                      <Show when={extras().length > 0} fallback={<span class="w-4 flex-shrink-0" />}>
                        <button type="button" onClick={() => setExpanded((p) => ({ ...p, [doc]: !p[doc] }))}
                          class="flex h-4 w-4 flex-shrink-0 items-center justify-center text-muted-foreground transition-colors hover:text-foreground">
                          <svg width="7" height="7" viewBox="0 0 8 8" fill="none" class={`transition-transform duration-150 ${expanded()[doc] ? "rotate-90" : ""}`}>
                            <path d="M2 1.5L5.5 4L2 6.5" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" />
                          </svg>
                        </button>
                      </Show>

                      <span class="truncate text-[12px]">{cap(doc)}</span>

                      <Show when={rowVia() && !hasOverride()}>
                        <span class="max-w-[110px] truncate rounded-full border border-border px-1.5 py-0.5 text-[9px] text-muted-foreground" title={rowVia()}>{rowVia()}</span>
                      </Show>
                      <Show when={hasOverride() && rowVia()}>
                        <span class="rounded-full border border-amber-500/40 px-1.5 py-0.5 text-[9px] text-amber-500">{__("override")}</span>
                      </Show>

                      <Show when={canWholeDoc(doc)}>
                        <button type="button" onClick={() => handleToggleAll(doc, !allChecked())}
                          class={`ml-auto flex-shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] transition-all
                            ${allChecked() ? "border-primary/25 bg-primary/10 text-primary hover:bg-primary/20"
                              : state() === "partial" ? "border-amber-500/25 bg-amber-500/10 text-amber-500 hover:bg-amber-500/20"
                              : "border-border bg-transparent text-muted-foreground hover:border-input"}`}>
                          {allChecked() ? "✓ All" : state() === "partial" ? "— Partial" : "+ All"}
                        </button>
                      </Show>
                    </div>

                    <For each={props.commonActions}>{(action) => {
                      const has = action in acts;
                      const cell = () => (has ? cellOf(action) : null);
                      const key = permKey(doc, action);
                      const checked = () => !!cell()?.granted;
                      const isDirect = () => cell()?.kind === "direct";
                      const isInherited = () => checked() && !isDirect();
                      const isDenied = () => cell()?.kind === "deny";
                      const canScope = () => isDirect() && !readOnly();
                      const title = () => {
                        const c = cell();
                        if (!has) return undefined;
                        const restricted = c?.restricted ? " · restricted: only a grant naming it (or *:*) gives it" : "";
                        const scoped = c?.scope && c.scope !== "all" ? ` · ${SCOPE_LABEL[c.scope]}` : "";
                        if (isDenied()) return "Denied for this user";
                        if (isDirect()) return `Direct grant${scoped}${restricted}`;
                        if (isInherited()) return `${viaLabel(c)}${scoped}${restricted}`;
                        return `Not granted${restricted}`;
                      };

                      return (
                        <div class="flex items-center justify-center py-0.5">
                          <Show when={saving() !== key} fallback={<Spinner />}>
                            <div class="group/cell relative">
                              <Checkbox
                                checked={isDirect()}
                                inherited={isInherited()}
                                denied={isDenied()}
                                scope={cell()?.scope}
                                title={title()}
                                na={!has}
                                onClick={() => has && !lockedCell(cell()) && handleToggle(doc, action, isDenied() ? true : !checked())}
                              />
                              <Show when={canScope()}>
                                <ScopePill scope={cell().scope} onClick={(next) => handleSetScope(doc, action, next)} />
                              </Show>
                            </div>
                          </Show>
                        </div>
                      );
                    }}</For>

                    <Show when={hasAnyOwn()}>
                      <div class="flex items-center px-3 py-1">
                        <Show when={extras().length > 0}>
                          <span class={`rounded-full border px-1.5 py-0.5 text-[9px] ${extraAssigned() > 0 ? "border-primary/25 bg-primary/10 text-primary" : "border-border bg-transparent text-muted-foreground"}`}>
                            {extraAssigned()}/{extras().length}
                          </span>
                        </Show>
                      </div>
                    </Show>
                  </div>

                  <Show when={expanded()[doc] && extras().length > 0}>
                    <div class="flex border-b border-border/50 bg-muted/20 text-xs" style={{ "min-width": "max-content" }}>
                      <div class="sticky left-0 z-[5] flex flex-shrink-0 items-center border-r border-border bg-muted/20 px-6 py-2" style={{ width: "260px" }}>
                        <span class="text-[9px] uppercase italic tracking-wider text-muted-foreground">{__("Custom actions")}</span>
                      </div>
                      <div class="flex flex-wrap gap-1.5 px-3 py-2">
                        <For each={extras()}>{(action) => (
                          <OwnChip action={action} checked={acts[action]} saving={saving() === permKey(doc, action)}
                            onClick={() => !readOnly() && handleToggle(doc, action, !acts[action])} />
                        )}</For>
                      </div>
                    </div>
                  </Show>
                </div>
              );
            }}</For>
          </Show>
        </div>

        {/* Legend */}
        <div class="flex flex-shrink-0 items-center gap-4 overflow-x-auto border-t border-border bg-secondary/60 px-4 py-2 text-[11px] text-muted-foreground" style={{ "scrollbar-width": "none" }}>
          <span class="flex items-center gap-1.5"><Checkbox checked /> {__("direct")}</span>
          <span class="flex items-center gap-1.5"><Checkbox inherited /> {__("inherited (App:x · Module:x · *:x · role · link)")}</span>
          <span class="flex items-center gap-1.5"><Checkbox checked scope="own" /> {__("own records")}</span>
          <span class="flex items-center gap-1.5"><Checkbox inherited scope="own" /> {__("inherited · own")}</span>
          <span class="flex items-center gap-1.5"><Checkbox checked scope="portal" /> {__("portal records")}</span>
          <span class="flex items-center gap-1.5"><Checkbox denied /> {__("denied")}</span>
          <span class="ml-auto whitespace-nowrap">{__("click = toggle · pill = scope · hover = source")}</span>
        </div>
      </div>
    </Show>
  );
}
