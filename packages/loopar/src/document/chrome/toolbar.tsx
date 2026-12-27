import React, { Suspense, useState } from "react";
import { EntryModal } from "@loopar/entry-modal-host";
import loopar from "loopar";
import { Popover, PopoverTrigger, PopoverContent } from "@cn/components/ui/popover";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@cn/components/ui/dropdown-menu";
import { Button } from "@cn/components/ui/button";
import { Link } from "@link";
import { ChevronDownIcon, MoreHorizontalIcon } from "lucide-react";
import { cn } from "@cn/lib/utils";
import { __ } from "@global/i18n";

import { MAX_VISIBLE, normalizeActions, planActions } from "./plan-actions";

export { MAX_VISIBLE, normalizeActions, planActions };

const STUB_EVENT = { preventDefault() {}, stopPropagation() {} };

const ActionContent = ({ action }: Record<string, any>) => {
  const Icon = action.icon;
  return (
    <>
      {Icon && <Icon className="size-4 shrink-0" />}
      <span className="truncate">{action.label}</span>
    </>
  );
};

/** An action as a toolbar button (`variant="default"` = the primary). */
export function ActionButton({ action, variant = "secondary" }: Record<string, any>) {
  const filled = variant === "default";
  const className = cn(
    "gap-1.5",
    filled && "text-primary-foreground hover:text-primary-foreground",
    action.danger && !filled && "text-destructive hover:text-destructive"
  );

  if (action.to) {
    return (
      <Link variant={variant} to={action.to} inModal={action.inModal} onSaved={action.onSaved} className={className} title={action.title}>
        <ActionContent action={action} />
      </Link>
    );
  }
  return (
    <Button
      type="button"
      variant={variant}
      className={className}
      disabled={action.disabled}
      title={action.title}
      onClick={(e) => action.onClick?.(e)}
    >
      <ActionContent action={action} />
    </Button>
  );
}


/** A menu entry: `to` navigates — or opens in a modal with `inModal`, like the row's Link. */
const runAction = (action?, openModal?) => {
  if (action.to && action.inModal) return openModal(action);
  return action.to ? loopar.navigate(action.to) : action.onClick?.(STUB_EVENT);
};

const MenuItem = ({ action, className, openModal }: Record<string, any>) => (
  <DropdownMenuItem
    disabled={action.disabled}
    onSelect={() => runAction(action, openModal)}
    className={cn("gap-2 [&_svg]:size-4", action.danger && "text-destructive focus:text-destructive", className)}
  >
    <ActionContent action={action} />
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
function ActionsMenu({ menu, row }: Record<string, any>) {
  // The menu closes when an entry is picked: its modal lives here, not in the menu.
  const [modal, setModal] = useState(null);
  if (!menu.length && !row.length) return null;
  const sections = menuSections(menu);

  return (
    <>
    {modal && (
      <Suspense fallback={null}>
        <EntryModal
          initialPath={modal.to}
          onClose={() => setModal(null)}
          onSaved={(...args) => { setModal(null); modal.onSaved?.(...args); }}
        />
      </Suspense>
    )}
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="secondary" className={cn("shrink-0 gap-1 px-3", !menu.length && "sm:hidden")}>
          {__("Actions")}
          <ChevronDownIcon className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        {row.map((a) => <MenuItem key={a.key} action={a} className="sm:hidden" openModal={setModal} />)}
        {row.length > 0 && sections.length > 0 && <DropdownMenuSeparator className="sm:hidden" />}
        {sections.map((section, i) => (
          <div key={i}>
            {i > 0 && <DropdownMenuSeparator />}
            {section.map((a) => <MenuItem key={a.key} action={a} openModal={setModal} />)}
          </div>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
    </>
  );
}

const MenuEntries = ({ entries, className = "" }: Record<string, any>) => entries.map(([key, node]) => (
  <div key={key} className={cn("lp-toolbar-menu-item flex empty:hidden [&>*]:w-full [&>*]:justify-start", className)}>
    {node}
  </div>
));

/**
 * Header toolbar, left to right:
 *   row actions · Actions ▾ · custom controls · utilities · toggles · ⋯ · primary · end
 * - `actions`: planned view actions (planActions).
 * - `utilities`: `[key, node]` icon buttons (schedule, translations…): row on sm+, "⋯" on phones.
 * - `toggles`: `[key, node, className?]` always in the row (print).
 * - `end`: after everything, at the edge (the dock's button).
 * - `menu`: `[key, node]` document commands, always in "⋯" (rename…).
 * - `primary`: node, the only filled button.
 */
export function Toolbar({ actions, utilities = [], toggles = [], menu = [], primary = null, end = null, className = "" }: Record<string, any>) {
  const [open, setOpen] = useState(false);
  const { visible = [], menu: overflow = [], custom = [] }: Record<string, any> = actions || {};
  const customEntries = custom.map((a) => [a.key, a.render]);
  const phoneOnly = [...customEntries, ...utilities];
  const hasMenu = menu.length > 0;

  return (
    <div className={cn("lp-toolbar flex shrink-0 flex-row items-center gap-[6px]", className)}>
      {visible.map((a) => (
        <div key={a.key} className="lp-toolbar-item flex shrink-0 items-center max-sm:hidden">
          <ActionButton action={a} />
        </div>
      ))}

      <ActionsMenu menu={overflow} row={visible} />

      {phoneOnly.map(([key, node]) => (
        <div key={key} className="lp-toolbar-item flex shrink-0 items-center empty:hidden max-sm:hidden">
          {node}
        </div>
      ))}

      {toggles.map(([key, node, className]) => (
        <div key={key} className={cn("flex shrink-0 items-center empty:hidden", className)}>{node}</div>
      ))}

      {(hasMenu || phoneOnly.length > 0) && (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button
              variant="secondary"
              className={cn("shrink-0 px-2", !hasMenu && "sm:hidden")}
              aria-label={__("More")}
              title={__("More")}
            >
              <MoreHorizontalIcon />
            </Button>
          </PopoverTrigger>
          <PopoverContent
            align="end"
            className="flex w-auto min-w-48 flex-col items-stretch gap-1 p-1"
            onClick={(e) => { if ((e.target as HTMLElement).closest?.("button, a")) setOpen(false); }}
            onCloseAutoFocus={(e) => e.preventDefault()}
          >
            <MenuEntries entries={phoneOnly} className="sm:hidden" />
            {hasMenu && phoneOnly.length > 0 && <div role="separator" className="my-1 h-px bg-border sm:hidden" />}
            <MenuEntries entries={menu} />
          </PopoverContent>
        </Popover>
      )}

      {primary && <div className="flex shrink-0 flex-row items-center gap-[6px] empty:hidden">{primary}</div>}
      {end}
    </div>
  );
}
