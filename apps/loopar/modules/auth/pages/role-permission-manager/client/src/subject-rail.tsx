import { createMemo, createSignal, For, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { Search, Plus, ChevronDown } from "@@tools/icons";
import { avatarColor } from "../helper";
import { __ } from "loopar";
import { Link } from "@link";

type Subject = { type: "role" | "user"; name: string };

/**
 * Left rail: every subject the manager can edit — roles grouped by
 * system / app / custom, then users. Replaces the role tabs and the
 * user selector.
 *
 *   subjects = { roles: [{name, app, description, group, grants, users, disabled}], users: [{name, email, roles}] }
 *   selected = { type: 'role'|'user', name }
 *   onCreated(type, name) – a role or user was created from the rail's "+" (a modal)
 */
export function SubjectRail(props: {
  subjects: any;
  selected: Subject | null;
  onSelect: (subject: Subject) => void;
  onCreated?: (type: "role" | "user", name: string) => void;
  loading?: boolean;
  canCreate?: Record<string, boolean>;
}) {
  const [q, setQ] = createSignal("", { ownedWrite: true });
  const [collapsed, setCollapsed] = createSignal<Record<string, boolean>>({}, { ownedWrite: true });

  const groups = createMemo(() => {
    const roles = props.subjects?.roles ?? [];
    const users = props.subjects?.users ?? [];
    const needle = q().trim().toLowerCase();
    const match = (s: string) => !needle || s.toLowerCase().includes(needle);

    const byGroup = new Map<string, any[]>();
    for (const r of roles) {
      if (!match(r.name)) continue;
      const g = r.group || "custom";
      if (!byGroup.has(g)) byGroup.set(g, []);
      byGroup.get(g).push(r);
    }
    const order = ["system", ...[...byGroup.keys()].filter((g) => g !== "system" && g !== "custom").sort(), "custom"];
    const roleGroups = order.filter((g) => byGroup.has(g)).map((g) => ({
      id: g,
      label: g === "system" ? "System" : g === "custom" ? "Custom" : g,
      items: byGroup.get(g),
    }));
    return { roleGroups, users: users.filter((u) => match(u.name) || match(u.email || "")) };
  });

  const toggle = (id: string) => setCollapsed((p) => ({ ...p, [id]: !p[id] }));

  const Item = (item: { type: "role" | "user"; name: string; sub?: string; count?: number; color: string; muted?: boolean }) => {
    const active = () => props.selected?.type === item.type && props.selected?.name === item.name;
    return (
      <button
        type="button"
        onClick={() => props.onSelect({ type: item.type, name: item.name })}
        class={`mx-0 flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-[12px] transition-colors
          ${active() ? "bg-primary/10 text-foreground ring-1 ring-primary/30" : "text-muted-foreground hover:bg-muted/40 hover:text-foreground"}
          ${item.muted ? "opacity-50" : ""}`}>
        <span class="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full text-[9px] font-bold text-white"
          style={{ background: item.color }}>{item.name[0].toUpperCase()}</span>
        <span class="min-w-0 flex-1">
          <span class="block truncate">{item.name}</span>
          <Show when={item.sub}><span class="block truncate text-[10px] text-muted-foreground/70">{item.sub}</span></Show>
        </span>
        <Show when={item.count != null}><span class="text-[10px] tabular-nums text-muted-foreground/70">{item.count}</span></Show>
      </button>
    );
  };

  // "+": the create form of `type`, in a modal; the new subject is selected once saved.
  const Section = (section: { id: string; label: string; create?: string | null; children?: JSX.Element }) => (
    <div class="mt-2">
      <div class="flex items-center justify-between px-3 pb-1 pt-2">
        <button type="button" onClick={() => toggle(section.id)} class="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground">
          <ChevronDown size={11} class={`transition-transform ${collapsed()[section.id] ? "-rotate-90" : ""}`} />
          {section.label}
        </button>
        <Show when={section.create && props.canCreate?.[section.create] !== false}>
          <Link to={`/desk/${section.create}/create`} inModal bare title={__("New")}
            onSaved={(name) => props.onCreated?.(section.create === "Role" ? "role" : "user", name)}
            class="text-muted-foreground hover:text-primary">
            <Plus size={12} />
          </Link>
        </Show>
      </div>
      <Show when={!collapsed()[section.id]}><div class="flex flex-col gap-0.5 px-1.5">{section.children}</div></Show>
    </div>
  );

  return (
    <aside class="flex w-[236px] flex-shrink-0 flex-col overflow-hidden border-r border-border bg-secondary/40">
      <div class="p-2.5">
        <div class="flex items-center gap-2 rounded-md border border-border bg-background px-2.5 py-1.5 text-muted-foreground">
          <Search size={12} class="flex-shrink-0" />
          <input
            value={q()}
            onInput={(e) => setQ(e.currentTarget.value)}
            placeholder={__("Search role or user…")}
            class="min-w-0 flex-1 border-none bg-transparent text-[12px] text-foreground outline-none placeholder:text-muted-foreground"
          />
          <Show when={q()}><button type="button" onClick={() => setQ("")} class="text-[10px] hover:text-foreground">✕</button></Show>
        </div>
      </div>

      <div class="flex-1 overflow-y-auto pb-3" style={{ "scrollbar-width": "thin" }}>
        <Show when={props.loading}>
          <div class="px-4 py-6 text-[11px] text-muted-foreground">{__("Loading…")}</div>
        </Show>

        <For each={groups().roleGroups}>{(g) => (
          <Section id={g.id} label={g.label} create={g.id === "custom" ? "Role" : null}>
            <For each={g.items}>{(r) => (
              <Item type="role" name={r.name} count={r.grants} color={avatarColor(r.app || r.name)} muted={r.disabled} />
            )}</For>
          </Section>
        )}</For>
        <Show when={!props.loading && !groups().roleGroups.some((g) => g.id === "custom")}>
          <Section id="custom" label={__("Custom")} create="Role">
            <div class="px-2.5 py-1 text-[11px] text-muted-foreground/70">{__("No custom roles yet")}</div>
          </Section>
        </Show>

        <Section id="users" label={__("Users")} create="User">
          <For each={groups().users}>{(u) => <Item type="user" name={u.name} sub={u.email} color="#0ea5e9" />}</For>
          <Show when={!props.loading && groups().users.length === 0}>
            <div class="px-2.5 py-1 text-[11px] text-muted-foreground/70">{__("No users")}</div>
          </Show>
        </Section>
      </div>
    </aside>
  );
}
