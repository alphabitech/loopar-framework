import { createSignal, For, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { Dynamic } from "@solidjs/web";
import { EntryModal } from "@loopar/entry-modal-host";
import loopar from "loopar";
import { Popover, PopoverTrigger, PopoverContent } from "@cn/components/ui/popover";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@cn/components/ui/dropdown-menu";
import { Button } from "@cn/components/ui/button";
import { Link } from "@link";
import { ChevronDownIcon, MoreHorizontalIcon } from "@@tools/icons";
import { cn } from "@cn/lib/utils";
import { __ } from "@global/i18n";

import { MAX_VISIBLE, normalizeActions, planActions } from "./plan-actions";

export { MAX_VISIBLE, normalizeActions, planActions };

const STUB_EVENT = { preventDefault() {}, stopPropagation() {} };

/**
 * A toolbar entry's content: a render function (called where it is placed —
 * the same entry can show in the row and in "⋯") or an element.
 */
export type ToolbarNode = JSX.Element | (() => JSX.Element);
const draw = (node: ToolbarNode) => (typeof node === "function" ? (node as () => JSX.Element)() : node);

const ActionContent = (props: { action: any }) => (
  <>
    <Show when={props.action.icon}><Dynamic component={props.action.icon} class="size-4 shrink-0" /></Show>
    <span class="truncate">{props.action.label}</span>
  </>
);

/** An action as a toolbar button (`variant="default"` = the primary). */
export function ActionButton(props: { action: any; variant?: string }) {
  const variant = () => props.variant || "secondary";
  const filled = () => variant() === "default";
  const className = () => cn(
    "gap-1.5",
    filled() && "text-primary-foreground hover:text-primary-foreground",
    props.action.danger && !filled() && "text-destructive hover:text-destructive"
  );

  return (
    <Show
      when={props.action.to}
      fallback={
        <Button
          type="button"
          variant={variant() as any}
          class={className()}
          disabled={props.action.disabled}
          title={props.action.title}
          onClick={(e) => props.action.onClick?.(e)}
        >
          <ActionContent action={props.action} />
        </Button>
      }
    >
      <Link variant={variant()} to={props.action.to} inModal={props.action.inModal} onSaved={props.action.onSaved} class={className()} title={props.action.title}>
        <ActionContent action={props.action} />
      </Link>
    </Show>
  );
}

/** A menu entry: `to` navigates — or opens in a modal with `inModal`, like the row's Link. */
const runAction = (action?, openModal?) => {
  if (action.to && action.inModal) return openModal(action);
  return action.to ? loopar.navigate(action.to) : action.onClick?.(STUB_EVENT);
};

const MenuItem = (props: { action: any; class?: string; openModal: (a: any) => void }) => (
  <DropdownMenuItem
    disabled={props.action.disabled}
    onSelect={() => runAction(props.action, props.openModal)}
    class={cn("gap-2 [&_svg]:size-4", props.action.danger && "text-destructive focus:text-destructive", props.class)}
  >
    <ActionContent action={props.action} />
  </DropdownMenuItem>
);

/** Ungrouped first, then each group (in order of appearance), then the destructive ones. */
function menuSections(items?) {
  const plain = [];
  const groups = new Map<any, any>();
  const danger = [];
  for (const a of items) {
    if (a.danger) danger.push(a);
    else if (a.group) groups.set(a.group, [...(groups.get(a.group) || []), a]);
    else plain.push(a);
  }
  return [plain, ...groups.values(), danger].filter((s) => s.length);
}

/**
 * "Actions ▾": the overflow of the record's actions. On phones it also lists
 * the row's actions (the row hides them).
 */
function ActionsMenu(props: { menu: any[]; row: any[] }) {
  // The menu closes when an entry is picked: its modal lives here, not in the menu.
  const [modal, setModal] = createSignal<any>(null);
  const sections = () => menuSections(props.menu);

  return (
    <Show when={props.menu.length || props.row.length}>
      <Show when={modal()}>
        {(m) => (
          <EntryModal
            initialPath={m().to}
            onClose={() => setModal(null)}
            onSaved={(...args) => { setModal(null); m().onSaved?.(...args); }}
          />
        )}
      </Show>
      <DropdownMenu placement="bottom-end">
        <DropdownMenuTrigger as={Button} variant="secondary" class={cn("shrink-0 gap-1 px-3", !props.menu.length && "sm:hidden")}>
          {__("Actions")}
          <ChevronDownIcon class="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent class="min-w-48">
          <For each={props.row}>{(a) => <MenuItem action={a} class="sm:hidden" openModal={setModal} />}</For>
          <Show when={props.row.length > 0 && sections().length > 0}><DropdownMenuSeparator class="sm:hidden" /></Show>
          <For each={sections()}>
            {(section, i) => (
              <div>
                <Show when={i() > 0}><DropdownMenuSeparator /></Show>
                <For each={section}>{(a) => <MenuItem action={a} openModal={setModal} />}</For>
              </div>
            )}
          </For>
        </DropdownMenuContent>
      </DropdownMenu>
    </Show>
  );
}

const MenuEntries = (props: { entries: [string, ToolbarNode][]; class?: string }) => (
  <For each={props.entries}>
    {([, node]) => (
      <div class={cn("lp-toolbar-menu-item flex empty:hidden [&>*]:w-full [&>*]:justify-start", props.class)}>
        {draw(node)}
      </div>
    )}
  </For>
);

/**
 * Header toolbar, left to right:
 *   row actions · Actions ▾ · custom controls · utilities · toggles · ⋯ · primary
 * - `actions`: planned view actions (planActions).
 * - `utilities`: `[key, node]` icon buttons (schedule, translations…): row on sm+, "⋯" on phones.
 * - `toggles`: `[key, node]` always in the row (print, record panel).
 * - `menu`: `[key, node]` document commands, always in "⋯" (rename…).
 * - `primary`: node, the only filled button.
 * Nodes shown in two places (row and "⋯") must be render functions.
 */
export function Toolbar(props: {
  actions?: any;
  utilities?: [string, ToolbarNode][];
  toggles?: [string, ToolbarNode][];
  menu?: [string, ToolbarNode][];
  primary?: ToolbarNode;
  class?: string;
}) {
  const [open, setOpen] = createSignal(false);
  const visible = () => props.actions?.visible || [];
  const overflow = () => props.actions?.menu || [];
  const custom = () => props.actions?.custom || [];
  const phoneOnly = (): [string, ToolbarNode][] => [...custom().map((a) => [a.key, a.render] as [string, ToolbarNode]), ...(props.utilities || [])];
  const menu = () => props.menu || [];
  const hasMenu = () => menu().length > 0;

  return (
    <div class={cn("lp-toolbar flex shrink-0 flex-row items-center gap-[6px]", props.class)}>
      <For each={visible()}>
        {(a) => (
          <div class="lp-toolbar-item flex shrink-0 items-center max-sm:hidden">
            <ActionButton action={a} />
          </div>
        )}
      </For>

      <ActionsMenu menu={overflow()} row={visible()} />

      <For each={phoneOnly()}>
        {([, node]) => <div class="lp-toolbar-item flex shrink-0 items-center empty:hidden max-sm:hidden">{draw(node)}</div>}
      </For>

      <For each={props.toggles || []}>
        {([, node]) => <div class="flex shrink-0 items-center empty:hidden">{draw(node)}</div>}
      </For>

      <Show when={hasMenu() || phoneOnly().length > 0}>
        <Popover open={open()} onOpenChange={setOpen} placement="bottom-end">
          <PopoverTrigger
            as={Button}
            variant="secondary"
            class={cn("shrink-0 px-2", !hasMenu() && "sm:hidden")}
            aria-label={__("More")}
            title={__("More")}
          >
            <MoreHorizontalIcon />
          </PopoverTrigger>
          <PopoverContent
            class="flex w-auto min-w-48 flex-col items-stretch gap-1 p-1"
            onClick={(e) => { if ((e.target as HTMLElement).closest?.("button, a")) setOpen(false); }}
            onCloseAutoFocus={(e) => e.preventDefault()}
          >
            <MenuEntries entries={phoneOnly()} class="sm:hidden" />
            <Show when={hasMenu() && phoneOnly().length > 0}><div role="separator" class="my-1 h-px bg-border sm:hidden" /></Show>
            <MenuEntries entries={menu()} />
          </PopoverContent>
        </Popover>
      </Show>

      <Show when={props.primary}>
        <div class="flex shrink-0 flex-row items-center gap-[6px] empty:hidden">{draw(props.primary)}</div>
      </Show>
    </div>
  );
}
