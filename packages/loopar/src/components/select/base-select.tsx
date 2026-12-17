import { createEffect, createMemo, createSignal, For, Show, untrack } from "solid-js";
import type { JSX } from "@solidjs/web";
import { ChevronsUpDown as CaretSortIcon, Check as CheckIcon, X as Cross2Icon, Loader2, ArrowUpRight, Search } from "@@tools/icons";
import { cn } from "@cn/lib/utils";
import { invalidClass } from "../input/index.ts";
import { useDialogContext } from "../dialog-context";
import { Popover, PopoverContent, PopoverTrigger } from "@cn/components/ui/popover";
import { __ } from "@global/i18n";
import { groupOptions } from "./options.ts";

const PAGE_SIZE = 20;

type Option = { value: any; label?: any; formattedValue?: any; [key: string]: any };
type Action = { key: string; label: JSX.Element; icon?: JSX.Element; onSelect: (query: string) => void };

export type SelectProps = {
  /** Asked with the search box's event (`null` when the list opens). */
  search: (event: any, typed?: boolean) => Promise<unknown>;
  loadMore?: () => Promise<unknown>;
  pagination?: { hasMore?: boolean; page?: number; pages?: number };
  data: Record<string, any>;
  onSelect: (value: any) => void;
  options?: Option[];
  selected?: Option | null;
  field?: { isInvalid?: boolean };
  isLoading?: boolean;
  error?: string | null;
  /** All the options are here (paged on the client); else `loadMore` asks for more. */
  isLocal?: boolean;
  actions?: Action[] | ((query: string) => Action[]) | null;
  openLink?: { href?: string; label?: string; onOpen?: () => void } | null;
  renderOption?: (option: Option) => JSX.Element;
  model?: string;
};

const fieldButtonClass =
  "inline-flex h-10 w-full items-center justify-between rounded-md border border-input bg-background px-3 pr-1 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50";

/**
 * A searchable single choice: a button that opens a list with a search box.
 * Keyboard: ↑/↓ move, Enter picks, Esc closes. Long lists render a page at a
 * time as they scroll.
 */
export function Select(props: SelectProps) {
  const [open, setOpen] = createSignal(false);
  // Text typed in the search box (actions such as "Create «…»" use it).
  const [query, setQuery] = createSignal("");
  const [active, setActive] = createSignal(false);
  const [highlight, setHighlight] = createSignal(0);
  const [page, setPage] = createSignal(1);
  // Inside a modal dialog the body is inert to the pointer; a popover that
  // portals to body must be modal itself to stay usable.
  const dialog = useDialogContext();

  const options = () => (props.options || []).filter(Boolean);
  const isLocal = () => props.isLocal !== false;
  const totalLocalPages = () => Math.ceil(options().length / PAGE_SIZE);
  const visibleRows = createMemo(() => (isLocal() ? options().slice(0, page() * PAGE_SIZE) : options()));
  const hasMore = () => (isLocal() ? page() < totalLocalPages() : !!props.pagination?.hasMore);
  const current = () => (props.selected && typeof props.selected === "object" && props.selected.value ? props.selected : null);
  const actionItems = () => (typeof props.actions === "function" ? props.actions(query()) : props.actions) || [];

  // Options change (a search answered): back to the first page and the first row.
  createEffect(options, () => { setPage(1); setHighlight(0); });

  let loadingMore = false;
  const loadMoreRows = async () => {
    if (loadingMore || props.isLoading) return;
    if (isLocal()) {
      if (page() < totalLocalPages()) setPage((p) => p + 1);
    } else if (props.pagination?.hasMore && props.loadMore) {
      loadingMore = true;
      try { await props.loadMore(); } finally { loadingMore = false; }
    }
  };

  const openHandler = (shouldOpen: boolean) => {
    setOpen(shouldOpen);
    if (!shouldOpen) return;
    setQuery("");
    setPage(1);
    setHighlight(0);
    props.search(null, false).catch((err) => console.error("Search error:", err));
  };

  const searchHandler = (event: any) => {
    setQuery(event?.target?.value || "");
    setPage(1);
    props.search(event, true).catch((err) => console.error("Search error:", err));
  };

  const pick = (value: any) => {
    openHandler(false);
    props.onSelect(value);
  };

  const clearHandler = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    pick(null);
  };

  // Every row the keyboard can reach: options, then actions.
  const reachable = () => [
    ...visibleRows().map((option) => ({ pick: () => pick(option.value) })),
    ...actionItems().map((action) => ({ pick: () => { openHandler(false); action.onSelect(query()); } })),
  ];

  let list: HTMLDivElement | undefined;
  const scrollToHighlight = () => queueMicrotask(() => {
    list?.querySelector<HTMLElement>(`[data-index="${highlight()}"]`)?.scrollIntoView({ block: "nearest" });
  });

  const onKeyDown = (e: KeyboardEvent) => {
    const rows = reachable();
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlight((i) => Math.min(i + 1, rows.length - 1));
      scrollToHighlight();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlight((i) => Math.max(i - 1, 0));
      scrollToHighlight();
    } else if (e.key === "Enter") {
      e.preventDefault();
      rows[highlight()]?.pick();
    }
  };

  // Loads the next page when the end of the list comes into view.
  let sentinel: HTMLDivElement | undefined;
  createEffect(
    () => open() && hasMore() && visibleRows().length,
    (watch) => {
      if (!watch || !sentinel) return;
      const observer = new IntersectionObserver(
        (entries) => { if (entries[0].isIntersecting) untrack(loadMoreRows); },
        { root: list, rootMargin: "100px", threshold: 0 },
      );
      observer.observe(sentinel);
      return () => observer.disconnect();
    },
  );

  const label = (option: Option) => option.formattedValue || option.label || option.value;

  const buttonContent = () => (
    <>
      <span class="truncate flex-1 text-left">
        <Show when={current()} fallback={<span class="truncate text-slate-600/70">{__("Select")} {props.data.label}</span>}>
          {props.renderOption ? props.renderOption(current()) : label(current())}
        </Show>
      </span>
      <div class="flex flex-row items-center justify-between ml-2">
        <Show when={!props.data.disabled && current()}>
          <Cross2Icon
            class={cn("h-5 w-5 shrink-0 transition-opacity", active() ? "opacity-50" : "opacity-0")}
            onClick={clearHandler}
          />
        </Show>
        {/* Room for the open link, laid over the button (an <a> can't nest in it). */}
        <Show when={link()}><span class="w-6 shrink-0" aria-hidden="true" /></Show>
        <CaretSortIcon class="ml-1 h-5 w-5 shrink-0 opacity-50" />
      </div>
    </>
  );

  const buttonClass = () => cn(fieldButtonClass, !current() && "text-muted-foreground", props.field?.isInvalid && invalidClass.border);

  // ↗ to the selected record: a real link (Ctrl/Cmd/middle click → new tab);
  // a plain click calls onOpen (e.g. a modal) when given.
  const link = () => (props.openLink?.href && current() ? props.openLink : null);
  const renderLink = () => (
    <Show when={link()}>
      {(l) => (
        <a
          href={l().href}
          title={l().label}
          aria-label={l().label}
          onMouseEnter={() => setActive(true)}
          onClick={(e) => {
            e.stopPropagation();
            if (!l().onOpen || e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
            e.preventDefault();
            l().onOpen();
          }}
          class="absolute top-1/2 -translate-y-1/2 z-10 inline-flex h-6 w-6 items-center justify-center rounded text-muted-foreground hover:text-foreground hover:bg-muted transition-colors right-[28px]"
        >
          <ArrowUpRight class="h-4 w-4" />
        </a>
      )}
    </Show>
  );

  return (
    <div class="relative w-full">
      <Show
        when={!props.data.disabled}
        fallback={
          <button type="button" class={buttonClass()} disabled aria-label={`Select ${props.data.label}`}>{buttonContent()}</button>
        }
      >
        <Popover open={open()} onOpenChange={openHandler} modal={!!dialog?.inDialog} placement="bottom-start">
          <PopoverTrigger
            as="button"
            type="button"
            role="combobox"
            aria-expanded={open() ? "true" : "false"}
            aria-label={`Select ${props.data.label}`}
            class={buttonClass()}
            onMouseEnter={() => setActive(true)}
            onMouseLeave={() => setActive(false)}
          >
            {buttonContent()}
          </PopoverTrigger>
          <PopoverContent class="w-full min-w-[var(--kb-popper-anchor-width)] p-0">
            <div class="flex items-center border-b px-3">
              <Search class="mr-2 h-4 w-4 shrink-0 opacity-50" />
              <input
                class="flex h-9 w-full rounded-md bg-transparent py-3 text-sm outline-none placeholder:text-muted-foreground"
                placeholder={`Search ${props.data.label || props.model || ""}...`}
                autofocus
                onInput={searchHandler}
                onKeyDown={onKeyDown}
              />
            </div>

            <Show when={props.error}>
              <div class="p-4 text-sm text-destructive">{__("Error:")} {props.error}</div>
            </Show>

            <Show when={props.isLoading && visibleRows().length === 0}>
              <div class="flex items-center justify-center p-8">
                <Loader2 class="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            </Show>

            <Show when={!props.isLoading && !props.error && visibleRows().length === 0}>
              <div class="py-6 text-center text-sm">{__("No results found.")}</div>
            </Show>

            <Show when={!props.error && visibleRows().length > 0}>
              <div class="max-h-[250px] overflow-auto p-1" ref={list} role="listbox">
                <For each={groupOptions(visibleRows())}>
                  {(group) => (
                    <div role="group">
                      <Show when={group.group}>
                        <div class="px-2 py-1.5 text-xs font-medium text-muted-foreground">{group.group}</div>
                      </Show>
                      <For each={group.options}>
                        {(option) => {
                          const index = () => visibleRows().indexOf(option);
                          const isSelected = () => option.value === current()?.value;
                          return (
                            <div
                              role="option"
                              aria-selected={isSelected() ? "true" : "false"}
                              data-index={index()}
                              class={cn(
                                "relative flex cursor-pointer select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none",
                                highlight() === index() && "bg-accent text-accent-foreground",
                                isSelected() && "bg-accent",
                              )}
                              onMouseMove={() => setHighlight(index())}
                              onClick={() => pick(option.value)}
                            >
                              <span class="flex-1 truncate">{props.renderOption ? props.renderOption(option) : label(option)}</span>
                              <CheckIcon class={cn("ml-auto h-4 w-4 shrink-0", isSelected() ? "opacity-100" : "opacity-0")} />
                            </div>
                          );
                        }}
                      </For>
                    </div>
                  )}
                </For>

                <Show when={hasMore()}>
                  <div ref={sentinel} class="w-full py-2 flex items-center justify-center" style={{ "min-height": "40px" }}>
                    <Show
                      when={props.isLoading}
                      fallback={
                        <span class="text-xs text-muted-foreground">
                          {__("Page {0} of {1}", isLocal() ? [page(), totalLocalPages()] : [props.pagination?.page || 1, props.pagination?.pages || 1])}
                        </span>
                      }
                    >
                      <Loader2 class="h-4 w-4 animate-spin text-muted-foreground" />
                      <span class="ml-2 text-xs text-muted-foreground">{__("Loading more...")}</span>
                    </Show>
                  </div>
                </Show>
              </div>
            </Show>

            <Show when={actionItems().length > 0}>
              <div class="-mx-1 h-px bg-border" />
              <div class="p-1">
                <For each={actionItems()}>
                  {(action, i) => {
                    const index = () => visibleRows().length + i();
                    return (
                      <div
                        role="option"
                        data-index={index()}
                        class={cn(
                          "flex items-center gap-2 cursor-pointer rounded-sm px-2 py-1.5 text-sm text-muted-foreground",
                          highlight() === index() && "bg-accent text-accent-foreground",
                        )}
                        onMouseMove={() => setHighlight(index())}
                        onClick={() => { openHandler(false); action.onSelect(query()); }}
                      >
                        {action.icon}
                        <span class="truncate">{action.label}</span>
                      </div>
                    );
                  }}
                </For>
              </div>
            </Show>
          </PopoverContent>
        </Popover>
      </Show>
      {renderLink()}
    </div>
  );
}

