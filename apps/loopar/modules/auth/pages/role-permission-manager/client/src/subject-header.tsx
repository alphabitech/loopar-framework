import { createMemo, createSignal, For, Show } from "solid-js";
import { Link } from "@link";
import { avatarColor } from "../helper";
import { Plus, X, Check } from "@@tools/icons";
import { Popover, PopoverContent, PopoverTrigger } from "@cn/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@cn/components/ui/command";
import { __ } from "loopar";

/**
 * Header for the selected subject. Role: name, kind, description, counts.
 * User: name, email, and the roles row (chips with a checkbox to assign).
 */
export function SubjectHeader(props: Record<string, any>) {
  const allRoles = (): any[] => props.allRoles ?? [];
  const userRoles = (): Set<string> => props.userRoles ?? new Set();
  const isUser = () => props.subject?.type === "user";
  const color = () => (isUser() ? "#0ea5e9" : avatarColor(props.roleInfo?.app || props.subject.name));

  const kind = () => {
    const info = props.roleInfo;
    if (isUser()) return `user · ${(props.userInfo?.type || "System").toLowerCase()}`;
    if (info?.group === "system") return "system role";
    if (info?.group && info.group !== "custom") return `app role · ${info.group}`;
    return "custom role";
  };

  const editLink = () => (isUser()
    ? `/desk/User/update?name=${encodeURIComponent(props.subject.name)}`
    : `/desk/Role/update?name=${encodeURIComponent(props.subject.name)}`);
  const canEditRoles = () => props.canEditRoles !== false;

  return (
    <Show when={props.subject}>
      <div class="border-b border-border bg-card">
        <div class="flex items-center gap-3.5 px-5 pb-3 pt-4">
          <span class="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl text-[15px] font-bold text-white"
            style={{ background: color() }}>{props.subject.name[0].toUpperCase()}</span>

          <div class="flex min-w-0 flex-col gap-0.5">
            <div class="flex min-w-0 items-center gap-2">
              <span class="truncate text-[17px] font-semibold text-foreground">{props.subject.name}</span>
              <span class="whitespace-nowrap rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[10px] text-primary">{kind()}</span>
              <Show when={props.roleInfo?.disabled}>
                <span class="rounded-full border border-border px-2 py-0.5 text-[10px] text-muted-foreground">{__("disabled")}</span>
              </Show>
            </div>
            <span class="truncate text-[12px] text-muted-foreground">
              {isUser() ? (props.userInfo?.email || "") : (props.roleInfo?.description || "No description")}
            </span>
          </div>

          <div class="ml-auto flex items-center gap-4 whitespace-nowrap text-[12px] text-muted-foreground">
            <Show
              when={isUser()}
              fallback={
                <>
                  <span><b class="text-foreground">{props.roleInfo?.grants ?? 0}</b> {__("grants")}</span>
                  <span><b class="text-foreground">{props.roleInfo?.users ?? 0}</b> {__("users")}</span>
                  <Show when={props.roleInfo?.system && props.roleInfo?.app && props.onResetRole}>
                    <button type="button" onClick={props.onResetRole}
                      title={`Drop every grant of this role and seed again what the ${props.roleInfo.app} app defines. Users keep the role.`}
                      class="rounded-md border border-amber-500/40 px-3 py-1.5 text-amber-500 transition-colors hover:bg-amber-500/10">
                      {__("Reset to defaults")}
                    </button>
                  </Show>
                </>
              }
            >
              <span><b class="text-foreground">{userRoles().size}</b> {__("roles")}</span>
              <span><b class="text-foreground">{props.overrides ?? 0}</b> {__("overrides")}</span>
              <Show when={props.overrides > 0 && props.onClearOverrides}>
                <button type="button" onClick={props.onClearOverrides}
                  title={__("Remove every direct grant and deny of this user, keeping only what its roles provide")}
                  class="rounded-md border border-amber-500/40 px-3 py-1.5 text-amber-500 transition-colors hover:bg-amber-500/10">
                  {__("Clear overrides")}
                </button>
              </Show>
            </Show>
            <Show when={props.onEdited && (isUser() || canEditRoles())}>
              <Link to={editLink()} inModal bare closeOnSave={false} onSaved={props.onEdited}
                class="rounded-md border border-border px-3 py-1.5 text-foreground transition-colors hover:bg-muted/40">
                {isUser() ? __("Open user") : __("Edit role")}
              </Link>
            </Show>
          </div>
        </div>

        <Show when={!isUser() && props.roleInfo}>
          <div class="flex items-center gap-2 overflow-x-auto px-5 pb-3 text-[12px]" style={{ "scrollbar-width": "none" }}>
            <span class="mr-1 flex-shrink-0 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{__("Includes")}</span>
            <For each={props.roleInfo.includes ?? []}>{(name) => <RoleChip name={name} allRoles={allRoles()} onSelect={props.onSelectRole} />}</For>
            {/* The includes are the role's own rows (Role → Role Include): edited in its form, in a modal. */}
            <Show when={props.onEdited && canEditRoles()}>
              <Link to={editLink()} inModal bare closeOnSave={false} onSaved={props.onEdited}
                title={__("Choose the roles whose permissions this role also holds")}
                class="flex flex-shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-dashed border-border px-2.5 py-1 text-muted-foreground hover:border-primary/40 hover:text-primary">
                <Plus size={11} /> {props.roleInfo.includes?.length ? __("Edit") : __("Add roles")}
              </Link>
            </Show>
            <Show when={props.roleInfo.includedBy?.length > 0}>
              <span class="ml-4 mr-1 flex-shrink-0 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{__("Included by")}</span>
              <For each={props.roleInfo.includedBy}>{(name) => <RoleChip name={name} allRoles={allRoles()} onSelect={props.onSelectRole} />}</For>
            </Show>
            <Show when={props.roleInfo.includes?.length > 0}>
              <span class="ml-auto flex-shrink-0 whitespace-nowrap pl-4 text-[11px] text-muted-foreground/80">
                {__("Grants of included roles show dashed: change them in that role.")}
              </span>
            </Show>
          </div>
        </Show>

        <Show when={isUser()}>
          <div class="flex flex-wrap items-center gap-2 px-5 pb-3">
            <span class="mr-1 flex-shrink-0 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{__("Roles")}</span>
            <For each={allRoles().filter((r) => userRoles().has(r.name))}>{(r) => (
              <AssignedRole role={r} onSelect={props.onSelectRole} onRemove={() => props.onToggleUserRole?.(r.name, false)} />
            )}</For>
            <Show when={userRoles().size === 0}><span class="text-[12px] text-muted-foreground/80">{__("No roles yet")}</span></Show>
            <RolePicker allRoles={allRoles()} userRoles={userRoles()} onToggle={props.onToggleUserRole} />
            <span class="ml-auto flex-shrink-0 whitespace-nowrap pl-4 text-[11px] text-muted-foreground/80">
              {__("Inherited from roles shows dashed; unchecking an inherited cell denies it for this user only.")}
            </span>
          </div>
        </Show>
      </div>
    </Show>
  );
}

const Avatar = (props: { name: string; app?: string }) => (
  <span class="flex h-4 w-4 items-center justify-center rounded-full text-[8px] font-bold text-white"
    style={{ background: avatarColor(props.app || props.name) }}>{props.name[0].toUpperCase()}</span>
);

/** A role named in the header (includes / included by): selects it, or opens its form. */
function RoleChip(props: { name: string; allRoles: any[]; onSelect?: (name: string) => void }) {
  const app = () => props.allRoles.find((r) => r.name === props.name)?.app;
  const cls = "flex flex-shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-border py-1 pl-1 pr-2.5 text-foreground hover:border-input";
  return (
    <Show
      when={props.onSelect}
      fallback={
        <Link to={`/desk/Role/update?name=${encodeURIComponent(props.name)}`} inModal bare closeOnSave={false} class={cls}>
          <Avatar name={props.name} app={app()} />{props.name}
        </Link>
      }
    >
      <button type="button" onClick={() => props.onSelect(props.name)} class={cls}>
        <Avatar name={props.name} app={app()} />{props.name}
      </button>
    </Show>
  );
}

/** A role the user holds: opens the role in the manager; × takes it away. */
function AssignedRole(props: { role: any; onSelect?: (name: string) => void; onRemove: () => void }) {
  return (
    <span class={`flex items-center gap-1.5 whitespace-nowrap rounded-full border border-primary/40 bg-primary/10 py-0.5 pl-1 pr-1 text-[12px] ${props.role.disabled ? "opacity-60" : ""}`}
      title={props.role.disabled ? __("Disabled: grants nothing") : props.role.description || undefined}>
      <button type="button" onClick={() => props.onSelect?.(props.role.name)} disabled={!props.onSelect}
        class="flex items-center gap-1.5 text-foreground enabled:hover:underline">
        <Avatar name={props.role.name} app={props.role.app} />
        {props.role.name}
      </button>
      <button type="button" onClick={props.onRemove} title={__("Remove role")}
        class="flex h-4 w-4 items-center justify-center rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive">
        <X size={10} />
      </button>
    </span>
  );
}

const groupLabel = (g: string) => (g === "system" ? __("System") : g === "custom" ? __("Custom") : g);

/**
 * "Assign role": a searchable list of every role, grouped like the rail
 * (system, per app, custom). Picking one toggles it; the list stays open to
 * pick several.
 */
function RolePicker(props: { allRoles: any[]; userRoles: Set<string>; onToggle?: (name: string, on: boolean) => void }) {
  const [open, setOpen] = createSignal(false, { ownedWrite: true });
  const [query, setQuery] = createSignal("", { ownedWrite: true });

  const groups = createMemo(() => {
    const needle = query().trim().toLowerCase();
    const byGroup = new Map<string, any[]>();
    for (const r of props.allRoles) {
      if (needle && !`${r.name} ${r.app || ""}`.toLowerCase().includes(needle)) continue;
      const g = r.group || "custom";
      if (!byGroup.has(g)) byGroup.set(g, []);
      byGroup.get(g).push(r);
    }
    const order = ["system", ...[...byGroup.keys()].filter((g) => g !== "system" && g !== "custom").sort(), "custom"];
    return order.filter((g) => byGroup.has(g)).map((g) => [g, byGroup.get(g)] as [string, any[]]);
  });

  return (
    <Popover open={open()} onOpenChange={setOpen} placement="bottom-start">
      <PopoverTrigger as="button" type="button"
        class="flex items-center gap-1 whitespace-nowrap rounded-full border border-dashed border-border px-2.5 py-1 text-[12px] text-muted-foreground hover:border-primary/40 hover:text-primary">
        <Plus size={11} /> {__("Assign role")}
      </PopoverTrigger>
      <PopoverContent class="w-72 p-0">
        <Command>
          <CommandInput placeholder={__("Search role…")} value={query()} onValueChange={setQuery} />
          <CommandList class="max-h-80">
            <Show when={!groups().length}><CommandEmpty>{__("No roles found")}</CommandEmpty></Show>
            <For each={groups()}>{([g, roles]) => (
              <CommandGroup heading={groupLabel(g)}>
                <For each={roles}>{(r) => {
                  const on = () => props.userRoles.has(r.name);
                  return (
                    <CommandItem value={`${r.name} ${r.app || ""}`} onSelect={() => props.onToggle?.(r.name, !on())} class="flex items-center gap-2">
                      <span class={`flex h-4 w-4 items-center justify-center rounded-[4px] border ${on() ? "border-primary bg-primary" : "border-border"}`}>
                        <Show when={on()}><Check size={10} class="text-primary-foreground" /></Show>
                      </span>
                      <Avatar name={r.name} app={r.app} />
                      <span class={`truncate ${r.disabled ? "text-muted-foreground" : ""}`}>{r.name}</span>
                      <Show when={r.disabled}><span class="ml-auto text-[10px] text-muted-foreground">{__("disabled")}</span></Show>
                    </CommandItem>
                  );
                }}</For>
              </CommandGroup>
            )}</For>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
