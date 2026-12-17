import { createEffect, createSignal, For, Show } from "solid-js";
import { loopar, useRealtime } from "loopar";
import { Link } from "@link";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@cn/components/ui/dropdown-menu";
import { BellIcon } from "@@tools/icons";
import { __ } from "@global/i18n";
import { useWorkspace } from "@workspace/workspace-context";

/**
 * Notifications of the signed-in user (desk header): what others did on the
 * user's records — a customer approved a quote, someone commented, a
 * workflow moved. Loaded once, then followed live on the user's realtime
 * room (`user:<name>`, event `notification`) — no polling.
 */
const ago = (iso?) => {
  const t = new Date(String(iso || "").replace(" ", "T")).getTime();
  if (!t) return "";
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 60) return __("now");
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
};

const linkOf = (n?) => (n.document && n.document_name
  ? `/desk/${n.document}/update?name=${encodeURIComponent(n.document_name)}`
  : null);

type State = { unread: number; items: any[] } | null;

export function NotificationBell() {
  const workspace = useWorkspace();
  // The realtime room is named after the user (same id the server stamps: userId || name).
  const user = () => workspace.user?.userId || workspace.user?.name || null;
  const [state, setState] = createSignal<State>(null);

  const load = () => {
    loopar.call("Notification", "mine", { query: { limit: 20 }, freeze: false, notifyError: false })
      .then((r) => r && Array.isArray(r.items) && setState({ unread: Number(r.unread) || 0, items: r.items }))
      .catch(() => setState(null));
  };

  createEffect(user, (u) => { if (u) load(); });

  useRealtime(() => (user() ? `user:${user()}:notification` : null), (n: Record<string, any> = {}) => {
    loopar.notify(n.subject || __("New notification"), "info");
    setState((s) => {
      const items = (s?.items || []).filter((i) => i.name !== n.name);
      return { unread: (s?.unread || 0) + (n.coalesced ? 0 : 1), items: [{ ...n, is_read: 0 }, ...items].slice(0, 20) };
    });
  });

  const markRead = (body?) => loopar.call("Notification", "markRead", { body, freeze: false, notifyError: false })
    .then(() => setState((s) => s && {
      unread: body.all ? 0 : Math.max(0, s.unread - (body.names || []).length),
      items: s.items.map((i) => (body.all || (body.names || []).includes(i.name) ? { ...i, is_read: 1 } : i)),
    }))
    .catch(() => {});

  // Empties the bell (every notification, read or not).
  const clear = () => loopar.call("Notification", "clear", { body: { all: 1 }, freeze: false, notifyError: false })
    .then(() => setState({ unread: 0, items: [] }))
    .catch(() => {});

  return (
    <Show when={user() && state()}>
      <DropdownMenu placement="bottom-end">
        <DropdownMenuTrigger as="button" type="button" title={__("Notifications")} class="relative inline-flex h-8 w-8 items-center justify-center rounded-md hover:bg-accent">
          <BellIcon class="h-4 w-4" />
          <Show when={state().unread > 0}>
            <span class="absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-primary px-1 text-[10px] font-semibold leading-4 text-primary-foreground">
              {state().unread > 99 ? "99+" : state().unread}
            </span>
          </Show>
        </DropdownMenuTrigger>
        <DropdownMenuContent class="w-[24rem] bg-card p-1">
          <div class="flex items-center justify-between px-2 py-1">
            <span class="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">{__("Notifications")}</span>
            <span class="flex items-center gap-3">
              <Show when={state().unread > 0}>
                <button type="button" class="text-xs text-primary hover:underline" onClick={() => markRead({ all: 1 })}>
                  {__("Mark all as read")}
                </button>
              </Show>
              <Show when={state().items.length > 0}>
                <button type="button" class="text-xs text-muted-foreground hover:text-foreground hover:underline" onClick={clear}>
                  {__("Clear all")}
                </button>
              </Show>
            </span>
          </div>
          <div class="max-h-[26rem] overflow-y-auto">
            <For each={state().items}>
              {(n) => {
                const to = linkOf(n);
                const body = () => (
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-2">
                      <Show when={!Number(n.is_read)}><span class="size-1.5 shrink-0 rounded-full bg-primary" /></Show>
                      <span class="truncate text-sm font-medium text-foreground">{n.subject}</span>
                      <span class="ml-auto shrink-0 text-[11px] text-muted-foreground">{ago(n.created_at)}</span>
                    </div>
                    <Show when={n.message}><div class="line-clamp-2 text-xs text-muted-foreground">{n.message}</div></Show>
                  </div>
                );
                const read = () => !Number(n.is_read) && markRead({ names: [n.name] });
                return (
                  <Show
                    when={to}
                    fallback={<div onClick={read} class="flex w-full items-start gap-2 rounded px-2 py-1.5 hover:bg-accent">{body()}</div>}
                  >
                    <Link to={to} variant="ghost" onClick={read} class="flex w-full items-start gap-2 rounded px-2 py-1.5 text-left hover:bg-accent">
                      {body()}
                    </Link>
                  </Show>
                );
              }}
            </For>
            <Show when={!state().items.length}><div class="px-2 py-3 text-xs text-muted-foreground">{__("No notifications yet.")}</div></Show>
          </div>
        </DropdownMenuContent>
      </DropdownMenu>
    </Show>
  );
}
