'use strict';

import { Link } from "@link";
import { avatarColor } from "../helper";
import { useMemo, useState } from "react";
import { Plus, X, Check } from "@@tools/icons";
import { Popover, PopoverContent, PopoverTrigger } from "@cn/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@cn/components/ui/command";
import { __ } from "loopar";

/**
 * Header for the selected subject. Role: name, kind, description, counts.
 * User: name, email, and the roles row (chips with a checkbox to assign).
 */
export function SubjectHeader({ subject, roleInfo, userInfo, allRoles = [], userRoles = new Set<any>(), onToggleUserRole, overrides = 0, onClearOverrides, onResetRole, onSelectRole, onEdited, canEditRoles = true }: Record<string, any>) {
  if (!subject) return null;
  const isUser = subject.type === "user";
  const color = isUser ? "#0ea5e9" : avatarColor(roleInfo?.app || subject.name);

  const kind = isUser
    ? `user · ${(userInfo?.type || "System").toLowerCase()}`
    : roleInfo?.group === "system" ? "system role"
    : roleInfo?.group && roleInfo.group !== "custom" ? `app role · ${roleInfo.group}`
    : "custom role";

  const editLink = isUser ? `/desk/User/update?name=${encodeURIComponent(subject.name)}`
                          : `/desk/Role/update?name=${encodeURIComponent(subject.name)}`;

  return (
    <div className="border-b border-border bg-card">
      <div className="flex items-center gap-3.5 px-5 pt-4 pb-3">
        <span className="w-10 h-10 rounded-xl flex items-center justify-center text-[15px] font-bold text-white flex-shrink-0"
          style={{ background: color }}>{subject.name[0].toUpperCase()}</span>

        <div className="flex flex-col gap-0.5 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[17px] font-semibold text-foreground truncate">{subject.name}</span>
            <span className="text-[10px] px-2 py-0.5 rounded-full border border-primary/30 bg-primary/10 text-primary whitespace-nowrap">{kind}</span>
            {roleInfo?.disabled && (
              <span className="text-[10px] px-2 py-0.5 rounded-full border border-border text-muted-foreground">{__("disabled")}</span>
            )}
          </div>
          <span className="text-[12px] text-muted-foreground truncate">
            {isUser ? (userInfo?.email || "") : (roleInfo?.description || "No description")}
          </span>
        </div>

        <div className="ml-auto flex items-center gap-4 text-[12px] text-muted-foreground whitespace-nowrap">
          {isUser ? (
            <>
              <span><b className="text-foreground">{userRoles.size}</b> {__("roles")}</span>
              <span><b className="text-foreground">{overrides}</b> {__("overrides")}</span>
              {overrides > 0 && onClearOverrides && (
                <button onClick={onClearOverrides}
                  title={__("Remove every direct grant and deny of this user, keeping only what its roles provide")}
                  className="px-3 py-1.5 rounded-md border border-amber-500/40 text-amber-500 hover:bg-amber-500/10 transition-colors">
                  {__("Clear overrides")}
                </button>
              )}
            </>
          ) : (
            <>
              <span><b className="text-foreground">{roleInfo?.grants ?? 0}</b> {__("grants")}</span>
              <span><b className="text-foreground">{roleInfo?.users ?? 0}</b> {__("users")}</span>
              {roleInfo?.system && roleInfo?.app && onResetRole && (
                <button onClick={onResetRole}
                  title={`Drop every grant of this role and seed again what the ${roleInfo.app} app defines. Users keep the role.`}
                  className="px-3 py-1.5 rounded-md border border-amber-500/40 text-amber-500 hover:bg-amber-500/10 transition-colors">
                  {__("Reset to defaults")}
                </button>
              )}
            </>
          )}
          {onEdited && (isUser || canEditRoles) && (
            <Link to={editLink} inModal bare closeOnSave={false} onSaved={onEdited}
              className="px-3 py-1.5 rounded-md border border-border text-foreground hover:bg-muted/40 transition-colors">
              {isUser ? __("Open user") : __("Edit role")}
            </Link>
          )}
        </div>
      </div>

      {!isUser && roleInfo && (
        <div className="flex items-center gap-2 px-5 pb-3 overflow-x-auto text-[12px]" style={{ scrollbarWidth: "none" }}>
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mr-1 flex-shrink-0">{__("Includes")}</span>
          {(roleInfo.includes ?? []).map(name => <RoleChip key={name} name={name} allRoles={allRoles} onSelect={onSelectRole} />)}
          {/* The includes are the role's own rows (Role → Role Include): edited in its form, in a modal. */}
          {onEdited && canEditRoles && <Link to={editLink} inModal bare closeOnSave={false} onSaved={onEdited}
            title={__("Choose the roles whose permissions this role also holds")}
            className="flex items-center gap-1 px-2.5 py-1 rounded-full border border-dashed border-border text-muted-foreground hover:text-primary hover:border-primary/40 whitespace-nowrap flex-shrink-0">
            <Plus size={11} /> {roleInfo.includes?.length ? __("Edit") : __("Add roles")}
          </Link>}
          {roleInfo.includedBy?.length > 0 && (
            <>
              <span className={`text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mr-1 flex-shrink-0 ml-4`}>{__("Included by")}</span>
              {roleInfo.includedBy.map(name => <RoleChip key={name} name={name} allRoles={allRoles} onSelect={onSelectRole} />)}
            </>
          )}
          {roleInfo.includes?.length > 0 && (
            <span className="ml-auto text-[11px] text-muted-foreground/80 whitespace-nowrap pl-4 flex-shrink-0">
              {__("Grants of included roles show dashed: change them in that role.")}
            </span>
          )}
        </div>
      )}

      {isUser && (
        <div className="flex items-center gap-2 px-5 pb-3 flex-wrap">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mr-1 flex-shrink-0">{__("Roles")}</span>
          {allRoles.filter(r => userRoles.has(r.name)).map(r => (
            <AssignedRole key={r.name} role={r} onSelect={onSelectRole} onRemove={() => onToggleUserRole?.(r.name, false)} />
          ))}
          {userRoles.size === 0 && <span className="text-[12px] text-muted-foreground/80">{__("No roles yet")}</span>}
          <RolePicker allRoles={allRoles} userRoles={userRoles} onToggle={onToggleUserRole} />
          <span className="ml-auto text-[11px] text-muted-foreground/80 whitespace-nowrap pl-4 flex-shrink-0">
            {__("Inherited from roles shows dashed; unchecking an inherited cell denies it for this user only.")}
          </span>
        </div>
      )}
    </div>
  );
}

/** A role named in the header (includes / included by): selects it, or opens its form. */
function RoleChip({ name, allRoles, onSelect }: Record<string, any>) {
  const app = allRoles.find(r => r.name === name)?.app;
  const className = "flex items-center gap-1.5 pl-1 pr-2.5 py-1 rounded-full border border-border text-foreground hover:border-input whitespace-nowrap flex-shrink-0";
  const content = (
    <>
      <span className="w-4 h-4 rounded-full flex items-center justify-center text-[8px] font-bold text-white"
        style={{ background: avatarColor(app || name) }}>{name[0].toUpperCase()}</span>
      {name}
    </>
  );
  if (onSelect) return <button type="button" onClick={() => onSelect(name)} className={className}>{content}</button>;
  return <Link to={`/desk/Role/update?name=${encodeURIComponent(name)}`} inModal bare closeOnSave={false} className={className}>{content}</Link>;
}

/** A role the user holds: opens the role in the manager; × takes it away. */
function AssignedRole({ role, onSelect, onRemove }: Record<string, any>) {
  return (
    <span className={`flex items-center gap-1.5 pl-1 pr-1 py-0.5 rounded-full border border-primary/40 bg-primary/10 text-[12px] whitespace-nowrap ${role.disabled ? "opacity-60" : ""}`}
      title={role.disabled ? __("Disabled: grants nothing") : role.description || undefined}>
      <button type="button" onClick={() => onSelect?.(role.name)} disabled={!onSelect}
        className="flex items-center gap-1.5 text-foreground enabled:hover:underline">
        <span className="w-4 h-4 rounded-full flex items-center justify-center text-[8px] font-bold text-white"
          style={{ background: avatarColor(role.app || role.name) }}>{role.name[0].toUpperCase()}</span>
        {role.name}
      </button>
      <button type="button" onClick={onRemove} title={__("Remove role")}
        className="w-4 h-4 rounded-full flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10">
        <X size={10} />
      </button>
    </span>
  );
}

const groupLabel = g => (g === "system" ? __("System") : g === "custom" ? __("Custom") : g);

/**
 * "Assign role": a searchable list of every role, grouped like the rail
 * (system, per app, custom). Picking one toggles it; the list stays open to
 * pick several.
 */
function RolePicker({ allRoles, userRoles, onToggle }: Record<string, any>) {
  const [open, setOpen] = useState(false);
  const groups = useMemo(() => {
    const byGroup = new Map<any, any>();
    for (const r of allRoles) {
      const g = r.group || "custom";
      if (!byGroup.has(g)) byGroup.set(g, []);
      byGroup.get(g).push(r);
    }
    const order = ["system", ...[...byGroup.keys()].filter(g => g !== "system" && g !== "custom").sort(), "custom"];
    return order.filter(g => byGroup.has(g)).map(g => [g, byGroup.get(g)]);
  }, [allRoles]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button"
          className="flex items-center gap-1 px-2.5 py-1 rounded-full border border-dashed border-border text-[12px] text-muted-foreground hover:text-primary hover:border-primary/40 whitespace-nowrap">
          <Plus size={11} /> {__("Assign role")}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="p-0 w-72">
        <Command>
          <CommandInput placeholder={__("Search role…")} />
          <CommandList className="max-h-80">
            <CommandEmpty>{__("No roles found")}</CommandEmpty>
            {groups.map(([g, roles]) => (
              <CommandGroup key={g} heading={groupLabel(g)}>
                {roles.map(r => {
                  const on = userRoles.has(r.name);
                  return (
                    <CommandItem key={r.name} value={`${r.name} ${r.app || ""}`} onSelect={() => onToggle?.(r.name, !on)}
                      className="flex items-center gap-2">
                      <span className={`w-4 h-4 rounded-[4px] border flex items-center justify-center ${on ? "bg-primary border-primary" : "border-border"}`}>
                        {on && <Check size={10} className="text-primary-foreground" />}
                      </span>
                      <span className="w-4 h-4 rounded-full flex items-center justify-center text-[8px] font-bold text-white"
                        style={{ background: avatarColor(r.app || r.name) }}>{r.name[0].toUpperCase()}</span>
                      <span className={`truncate ${r.disabled ? "text-muted-foreground" : ""}`}>{r.name}</span>
                      {r.disabled && <span className="ml-auto text-[10px] text-muted-foreground">{__("disabled")}</span>}
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
