import { createSignal, createUniqueId, For, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { EntryModal } from "@loopar/entry-modal-host";
import loopar from "loopar";
import { Button } from "@cn/components/ui/button";
import { AlertCircle, AlertTriangle, CheckCircle2, InfoIcon, HelpCircle } from "@@tools/icons";
import { cn } from "@cn/lib/utils";
import { SlideButton } from "./button";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@cn/components/ui/dialog";

import { Label } from "@cn/components/ui/label";
import { Textarea } from "@cn/components/ui/textarea";
import { __ } from "@global/i18n";

import { DialogContext } from "./dialog-context";

export { SlideButton };

const ICONS = {
  // "alert" is the plain one-button dialog: informative, not an error.
  alert: [InfoIcon, "text-blue-500"],
  info: [InfoIcon, "text-blue-500"],
  success: [CheckCircle2, "text-green-500"],
  warning: [AlertTriangle, "text-amber-500"],
  confirm: [HelpCircle, "text-yellow-500"],
  error: [AlertCircle, "text-red-500"],
} as const;

const Icon = (props: { type?: string; size?: number; class?: string }) => {
  const icon = () => ICONS[props.type] || ICONS.info;
  const Glyph = icon()[0];
  return <Glyph size={props.size || 24} class={cn(icon()[1], props.class)} />;
};

const SIZES = {
  sm: "md:min-w-[45%] lg:min-w-[40%] xl:min-w-[35%]",
  md: "md:min-w-[60%] lg:min-w-[50%] xl:min-w-[45%]",
  lg: "md:min-w-[75%] lg:min-w-[70%] xl:min-w-[60%]",
  // A desk document hosted in a modal (ModalWorkspace): nearly the whole
  // screen, so a form keeps the layout it has on its own page.
  xl: "md:min-w-[90%] lg:min-w-[85%] xl:min-w-[80%]",
  // The whole screen, with a definite height: its body fills what the title leaves.
  full: "min-w-[100%] max-w-[100%] h-[100dvh] max-h-[100dvh]",
};

type Button = {
  name: string;
  text?: string;
  label?: string;
  content?: JSX.Element;
  variant?: string;
  dismiss?: boolean;
  onClick?: () => void;
};

/**
 * A dialog of the page (loopar.dialog / confirm / alert / prompt). Its
 * `content` (or `message`, or children) is a string — one line per message,
 * internal links open in a modal — a rendered element, or a function that
 * renders it inside the dialog.
 */
const MetaDialog = (props?) => {
  const [entryPath, setEntryPath] = createSignal<string | null>(null);

  const handleSetOpenClose = (open?) => {
    loopar.handleOpenCloseDialog(props.id, open);
    if (open) props.onOpen?.();
    if (!open) props.onClose?.();
  };

  const setDialogOpen = (open?, validate = true) => {
    if (!open && validate && props.validate && !props.validate(props.value)) return;
    handleSetOpenClose(open);
  };

  const content = () => props.children || props.content || props.message;

  // Internal <a> inside raw-HTML content opens in an EntryModal (like Link
  // inModal) instead of navigating away; modified clicks keep the native <a>.
  const handleContentClick = (e?) => {
    const anchor = e.target.closest?.("a");
    if (!anchor || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const href = anchor.getAttribute("href") || "";
    if (!href.startsWith("/") || anchor.target === "_blank") return;
    e.preventDefault();
    setEntryPath(href);
  };

  /**
   * String content: split multi-message strings into one line each.
   * Sources join errors with '\n' (client validate()) or '<br/>' (server
   * core-document / submitForm). Multiple lines render as a disc list; a
   * single line keeps the plain paragraph. Inline HTML per line (the <a>
   * links of the delete-connected message) still works.
   */
  const textHtml = (raw?) => {
    const lines = String(raw)
      .split(/\n|<br\s*\/?>/gi)
      .map((line) => line.trim())
      .filter(Boolean);
    if (lines.length <= 1) return `<p>${lines[0] || ""}</p>`;
    return `<ul class="list-disc pl-5 space-y-1 text-left">${lines.map((line) => `<li>${line}</li>`).join("")}</ul>`;
  };

  const buttons = (): Button[] => {
    if (Array.isArray(props.buttons) && props.buttons.length === 0) return [];
    const given: Button[] = (props.buttons || []).map((b) => ({ ...b }));

    if (given.length === 0) {
      given.push({
        name: "ok",
        text: "OK",
        variant: "secondary",
        onClick: () => {
          props.ok?.(props.value);
          setDialogOpen(false);
        },
        dismiss: true,
      });
      if (props.type === "confirm") {
        given.push({
          name: "cancel",
          text: "Cancel",
          variant: "secondary",
          onClick: () => {
            props.cancel?.();
            setDialogOpen(false);
          },
          dismiss: true,
        });
      }
      return given;
    }

    for (const b of given) {
      const own = b.onClick;
      if (b.name === "ok") {
        b.onClick = () => {
          own?.();
          props.ok?.();
          setDialogOpen(false);
        };
      } else if (b.name === "cancel") {
        b.onClick = () => {
          own?.();
          props.cancel?.();
          setDialogOpen(false, false);
        };
      }
    }
    return given;
  };

  const body = () => {
    const c = content();
    if (typeof c === "string") return <div class="h-full" onClick={handleContentClick} innerHTML={textHtml(c)} />;
    return (
      <div class={props.size == "full" ? "flex min-h-0 flex-1 flex-col" : "h-full"}>
        {typeof c === "function" ? c() : c}
      </div>
    );
  };

  return (
    <DialogContext value={{ inDialog: true }}>
      <Dialog open={!!props.open} onOpenChange={handleSetOpenClose}>
        {/* bare: the content brings its own heading (a meeting room, a viewer) — no padding,
            no visible title (kept for screen readers), no footer; the close button stays. */}
        <DialogContent class={`sm:max-w-md ${SIZES[props.size || "sm"]} flex flex-col ${props.bare ? "gap-0 p-0" : ""}`}>
          <DialogHeader class={props.bare ? "sr-only" : undefined}>
            <DialogTitle class="flex space-x-2">
              {props.icon ? props.icon : (props.type && <Icon type={props.type} size={36} class="opacity-50" />)}
              {/* DialogTitle is the heading (an <h2>): the text goes in a span. */}
              <span class="text-2xl">{props.title}</span>
            </DialogTitle>
          </DialogHeader>
          {/* A <div>, not a <p>: the content holds blocks (paragraphs, lists, forms). */}
          <DialogDescription
            as="div"
            class={`overflow-auto ${props.size == "full" ? "flex min-h-0 flex-1 flex-col" : props.size == "xl" ? "max-h-[85vh]" : "max-h-[80vh]"}`}
          >
            {body()}
            {/* Only dialogs with a type carry its sign; untyped ones (progress, forms) stay plain. */}
            <Show when={props.type}>
              <div class="fixed bottom-5 right-5 opacity-5" style={{ "z-index": "-1" }}><Icon type={props.type} size={130} /></div>
            </Show>
          </DialogDescription>
          <Show when={props.hasFooter !== false && !props.bare}>
            <DialogFooter>
              <For each={buttons()}>
                {(b) => (
                  <Show
                    when={!(props.slide && b.name === "ok")}
                    fallback={
                      <SlideButton
                        text={__(props.slideText || b.text || "Slide to confirm")}
                        confirmedText={props.slideConfirmedText || "Confirmed"}
                        threshold={typeof props.slideThreshold === "number" ? props.slideThreshold : 0.95}
                        onConfirm={() => {
                          if (b.dismiss) setDialogOpen(false);
                          b.onClick?.();
                        }}
                      />
                    }
                  >
                    <Button
                      variant={(b.variant || "primary") as any}
                      onClick={(e) => {
                        e.preventDefault();
                        if (b.dismiss) setDialogOpen(false);
                        b.onClick?.();
                      }}
                    >
                      {b.content || __(b.text || b.label)}
                    </Button>
                  </Show>
                )}
              </For>
            </DialogFooter>
          </Show>
        </DialogContent>
      </Dialog>
      <Show when={entryPath()}>
        {(path) => <EntryModal initialPath={path()} onClose={() => setEntryPath(null)} />}
      </Show>
    </DialogContext>
  );
};

export default MetaDialog;

const fieldInputClass = "w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm";
const fieldDefault = (f?) => f.value ?? f.default ?? (f.type === "checkbox" ? false : "");

/** One input of a prompt form: text (default), textarea, number, date, email, select, checkbox. */
function PromptField(props: { field: any; value: any; onChange: (v: any) => void; id: string }) {
  const field = props.field;
  const input = () => {
    if (field.type === "select") {
      const options = (Array.isArray(field.options) ? field.options : String(field.options || "").split("\n"))
        .filter((o) => o !== undefined && o !== null && o !== "")
        .map((o) => (typeof o === "object" ? o : { value: String(o).split(":")[0], label: String(o).split(":").slice(1).join(":") || String(o) }));
      return (
        <select id={props.id} value={props.value ?? ""} class={fieldInputClass} onChange={(e) => props.onChange(e.currentTarget.value)}>
          <Show when={!field.required}><option value="" /></Show>
          <For each={options}>{(o) => <option value={o.value}>{__(o.label)}</option>}</For>
        </select>
      );
    }
    if (field.type === "textarea") {
      return (
        <Textarea id={props.id} value={props.value ?? ""} placeholder={field.placeholder || ""} class={fieldInputClass}
          rows={field.rows || 4} onInput={(e) => props.onChange(e.currentTarget.value)} />
      );
    }
    if (field.type === "checkbox") {
      return <input id={props.id} type="checkbox" checked={!!props.value} onChange={(e) => props.onChange(e.currentTarget.checked)} class="size-4" />;
    }
    return (
      <input id={props.id} value={props.value ?? ""} placeholder={field.placeholder || ""} class={fieldInputClass}
        type={field.type || "text"} step={field.type === "number" ? (field.step || "any") : undefined}
        onInput={(e) => props.onChange(e.currentTarget.value)} />
    );
  };
  return (
    <div class={cn("grid gap-1.5", field.full || field.type === "textarea" ? "col-span-2" : "col-span-2 sm:col-span-1")}>
      <Label for={props.id}>{__(field.label || field.name)}{field.required ? " *" : ""}</Label>
      {input()}
      <Show when={field.description}><span class="text-xs text-muted-foreground">{__(field.description)}</span></Show>
    </div>
  );
}

/**
 * Prompt dialog. Two shapes:
 *   - one value: { label, placeholder, initialValue } → ok(text)
 *   - a small form: { fields: [{ name, label, type, options, value, required, placeholder, description, full }] }
 *     → ok({ name: value, … }); `validate(values)` (return false / loopar.throw) keeps it open.
 * Required fields are checked before `validate`.
 */
export function Prompt(props?) {
  const id = createUniqueId();
  const fields = Array.isArray(props.fields) && props.fields.length ? props.fields : null;
  const [value, setValue] = createSignal<any>(fields
    ? Object.fromEntries(fields.map((f) => [f.name, fieldDefault(f)]))
    : props.initialValue || "");

  const rows = () => ({ sm: 5, md: 10, lg: 15, full: 20 }[props.size || "md"]);

  const validate = (v?) => {
    if (fields) {
      const missing = fields.filter((f) => f.required && (v[f.name] === "" || v[f.name] === null || v[f.name] === undefined));
      if (missing.length) {
        loopar.notify(`${__("Required")}: ${missing.map((f) => __(f.label || f.name)).join(", ")}`, "warning");
        return false;
      }
    }
    return props.validate ? props.validate(v) !== false : true;
  };

  return (
    <MetaDialog
      {...props}
      value={value()}
      validate={validate}
      type="prompt"
      ok={() => props.ok(value())}
      size={props.size || "md"}
    >
      <Show
        when={fields}
        fallback={
          <div class="grid w-full items-center gap-1.5">
            <Label for={`prompt-input-${id}`}>{props.label || ""}</Label>
            <Textarea
              id={`prompt-input-${id}`}
              placeholder={props.placeholder || ""}
              class="border border-input rounded-md bg-transparent p-2 mt-2"
              onInput={(e) => setValue(e.currentTarget.value)}
              rows={rows()}
              value={value()}
            />
          </div>
        }
      >
        <div class="grid w-full grid-cols-2 gap-3 text-left">
          <Show when={props.label}><p class="col-span-2 text-sm text-muted-foreground">{__(props.label)}</p></Show>
          <For each={fields}>
            {(f) => (
              <PromptField id={`prompt-${id}-${f.name}`} field={f} value={value()[f.name]}
                onChange={(v) => setValue((prev) => ({ ...prev, [f.name]: v }))} />
            )}
          </For>
        </div>
      </Show>
    </MetaDialog>
  );
}

export function Confirm(props?) {
  return <MetaDialog {...props} type="confirm">{props.children}</MetaDialog>;
}

export function Alert(props?) {
  return <MetaDialog {...props} type="alert">{props.children}</MetaDialog>;
}

export const Modal = (props?) => <MetaDialog {...props}>{props.children}</MetaDialog>;
