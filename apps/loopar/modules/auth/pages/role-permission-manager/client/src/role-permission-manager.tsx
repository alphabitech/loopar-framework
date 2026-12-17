'use strict';

import loopar from "loopar";
import { createEffect, createMemo, createSignal, onSettled, Show, untrack } from "solid-js";
import { usePersist } from "@services/persist-state";
import { PermissionTable } from "./permission-table.tsx";
import { SubjectRail } from "./subject-rail.tsx";
import { SubjectHeader } from "./subject-header.tsx";
import { __ } from "loopar";

/**
 * Roles & permissions manager.
 *   manager = "general" → full page: subject rail + header + grid
 *   manager = "role"    → embedded in the Role form (subject fixed = role)
 *   manager = "user"    → embedded in the User form (subject fixed = user)
 */
export function RolePermissionManager(props: { manager?: string; role?: string; user?: string }) {
  const manager = props.manager ?? "general";
  // Fetched on every mount; never a cookie (too big for 4KB and sent on every request).
  const [catalog, setCatalog] = createSignal<any>(null, { ownedWrite: true });
  const [commonActions, setCommonActions] = createSignal<string[]>([], { ownedWrite: true });
  // What the signed-in user may give beyond single cells (null = everything).
  const [reach, setReach] = createSignal<any>({ appGrants: null, wholeDocs: null, abilities: null }, { ownedWrite: true });
  const abilities = () => reach().abilities ?? { editRoles: true, createRoles: true, createUsers: true };
  const [subjects, setSubjects] = createSignal<any>(null, { ownedWrite: true });
  const fixedSubject = () => (props.user ? { type: "user" as const, name: props.user } : props.role ? { type: "role" as const, name: props.role } : null);
  const [selected, setSelected] = usePersist(`${manager}subject`, untrack(fixedSubject));
  const [userRoles, setUserRoles] = createSignal<Set<string>>(new Set(), { ownedWrite: true });
  const [refreshKey, setRefreshKey] = createSignal(0, { ownedWrite: true });
  const [overrides, setOverrides] = createSignal(0, { ownedWrite: true });

  const fixed = manager !== "general";
  const subject = () => (fixed ? fixedSubject() : selected());
  const user = () => (subject()?.type === "user" ? subject().name : null);
  const role = () => (subject()?.type === "role" ? subject().name : null);

  const loadSubjects = () => loopar.call("Role Permission Manager", "getSubjects", { success: setSubjects });

  onSettled(() => {
    loopar.call("Role Permission Manager", "getAllPerms", {
      success: (data?) => {
        setCommonActions(data.commonActions);
        setReach({ appGrants: data.appGrants ?? null, wholeDocs: data.wholeDocs ?? null, abilities: data.abilities ?? null });
        setCatalog(data.grouped);
      },
    });
    loadSubjects();
  });

  createEffect(user, (u) => {
    if (!u) { setUserRoles(new Set<string>()); return; }
    loopar.call("Role Permission Manager", "getUserRoles", {
      query: { user: u },
      success: (data?) => setUserRoles(new Set<string>(data.map((r) => r.role))),
    });
  });

  const toggleUserRole = (roleName: string, assign: boolean) => {
    const flip = (on: boolean) => setUserRoles((prev) => { const n = new Set(prev); on ? n.add(roleName) : n.delete(roleName); return n; });
    flip(assign);
    loopar.call("Role Permission Manager", "toggleUserRole", {
      body: { user: user(), role: roleName, assign },
      success: () => { setRefreshKey((v) => v + 1); loadSubjects(); },
      error: () => flip(!assign),
    });
  };

  createEffect(
    () => [user(), refreshKey()] as const,
    ([u]) => {
      if (!u) { setOverrides(0); return; }
      loopar.call("Role Permission Manager", "getResolvedPermissions", {
        query: { user: u },
        success: (d?) => setOverrides((d?.direct?.length ?? 0) + (d?.denied?.length ?? 0)),
      });
    },
  );

  const clearOverrides = () => {
    if (!user()) return;
    if (!window.confirm(`Remove every direct grant and deny of ${user()}? Roles are kept.`)) return;
    loopar.call("Role Permission Manager", "clearOverrides", {
      body: { user: user() },
      success: () => setRefreshKey((v) => v + 1),
    });
  };

  const resetRole = () => {
    if (!role()) return;
    if (!window.confirm(`Reset "${role()}" to the grants its app defines? Every current grant of the role is replaced. Users keep the role.`)) return;
    loopar.call("Role Permission Manager", "resetRole", {
      body: { role: role() },
      success: () => { setRefreshKey((v) => v + 1); loadSubjects(); },
    });
  };

  const roleInfo = createMemo(() => subjects()?.roles?.find((r) => r.name === role()) ?? null);
  const userInfo = createMemo(() => subjects()?.users?.find((u) => u.name === user()) ?? null);

  const header = () => (
    <SubjectHeader
      subject={subject()}
      roleInfo={roleInfo()}
      userInfo={userInfo()}
      allRoles={subjects()?.roles ?? []}
      userRoles={userRoles()}
      onToggleUserRole={toggleUserRole}
      onSelectRole={fixed ? undefined : (name) => setSelected({ type: "role", name })}
      // A role or user edited in its modal (includes, roles, description…): read both again.
      // Not when embedded in the Role/User form: that form is the editor.
      onEdited={fixed ? undefined : () => { loadSubjects(); setRefreshKey((v) => v + 1); }}
      overrides={overrides()}
      onClearOverrides={clearOverrides}
      onResetRole={abilities().editRoles ? resetRole : undefined}
      canEditRoles={abilities().editRoles}
    />
  );

  const body = () => (
    <Show
      when={subject()}
      fallback={
        <div class="flex flex-1 flex-col items-center justify-center gap-2 py-24 text-muted-foreground">
          <p class="text-sm">{__("Select a role or a user to manage its permissions")}</p>
        </div>
      }
    >
      <PermissionTable
        role={role()}
        user={user()}
        catalog={catalog()}
        commonActions={commonActions()}
        reach={reach()}
        readOnly={!!role() && !abilities().editRoles}
        manager={manager}
        refreshKey={refreshKey()}
      />
    </Show>
  );

  return (
    <Show
      when={!fixed}
      fallback={
        <div class="flex flex-col overflow-hidden rounded-xl border border-border bg-card" style={{ "min-height": "480px" }}>
          {header()}
          {body()}
        </div>
      }
    >
      <div class="flex overflow-hidden rounded-xl border border-border bg-card"
        style={{ height: "calc(100dvh - var(--header-height, 80px) - 24px)", "min-height": "520px" }}>
        <SubjectRail
          subjects={subjects()}
          loading={!subjects()}
          selected={selected()}
          onSelect={setSelected}
          canCreate={{ Role: abilities().createRoles, User: abilities().createUsers }}
          onCreated={(type, name) => { loadSubjects(); if (typeof name === "string" && name) setSelected({ type, name }); }}
        />
        <div class="flex min-h-0 min-w-0 flex-1 flex-col">
          {header()}
          {body()}
        </div>
      </div>
    </Show>
  );
}
