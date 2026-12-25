import React, { useRef, useId , useEffect, useState} from "react";
import { EntryModal } from "@loopar/entry-modal-host";
import loopar from "loopar";
import {Button} from "@cn/components/ui/button";
import { AlertCircle, AlertTriangle, CheckCircle2, InfoIcon, HelpCircle } from "lucide-react";
import { cn } from "@cn/lib/utils"
import { SlideButton } from "./button";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@cn/components/ui/dialog"

import { Label } from "@cn/components/ui/label";
import { Textarea } from "@cn/components/ui/textarea";
import { __ } from "@global/i18n";

import { DialogContext } from "./dialog-context";

export { SlideButton };

const DialogContextProvider = ({children}: Record<string, any>) => {
  return (
    <DialogContext.Provider value={{
      inDialog: true
    }}>
      {children}
    </DialogContext.Provider>
  )
}


const Icon = ({type, size, ...props}: Record<string, any>) => {
  const icons = {
    // "alert" is the plain one-button dialog: informative, not an error.
    alert: [InfoIcon, "text-blue-500"],
    info: [InfoIcon, "text-blue-500"],
    success: [CheckCircle2, "text-green-500"],
    warning: [AlertTriangle, "text-amber-500"],
    confirm: [HelpCircle, "text-yellow-500"],
    error: [AlertCircle, "text-red-500"],
  }

  const icon = icons[type] || icons.info;
  const [Icon, color] = icon

  return <Icon size={size || 24} className={cn(color, props.className)} />;
}


const MetaDialog = (props?) => {
  const [open, setOpen] = useState(props.open || false);
  const [entryPath, setEntryPath] = useState(null);

  useEffect(() => {
    setOpen(props.open)
  }, [props.open])

  const handleSetOpenClose = (open?) => {
    loopar.handleOpenCloseDialog(props.id, open);
    if(open) props.onOpen && props.onOpen();
    if(!open) props.onClose && props.onClose();
  };

  const setDialogOpen = (open?, validate=true) => {
    if(!open && validate && props.validate && !props.validate(props.value)) return;
    handleSetOpenClose(open);
  };

  const okButton = useRef(null);

  const sizes = {
    sm: "md:min-w-[45%] lg:min-w-[40%] xl:min-w-[35%]",
    md: "md:min-w-[60%] lg:min-w-[50%] xl:min-w-[45%]",
    lg: "md:min-w-[75%] lg:min-w-[70%] xl:min-w-[60%]",
    // A desk document hosted in a modal (ModalWorkspace): nearly the whole
    // screen, so a form keeps the layout it has on its own page.
    xl: "md:min-w-[90%] lg:min-w-[85%] xl:min-w-[80%]",
    // The whole screen, with a definite height: its body fills what the title leaves.
    full: "min-w-[100%] max-w-[100%] h-[100dvh] max-h-[100dvh]",
  };

  const content = props.children || props.content || props.message;
  const contentType = typeof content === "string" ? "text" : "react";

  /**
   * String content: split multi-message strings into one line each.
   * Sources join errors with '\n' (client validate()) or '<br/>' (server
   * core-document / submitForm); rendered inside a single <p> both collapsed
   * into one run-on paragraph. Multiple lines render as a disc list; a single
   * line keeps the plain paragraph. Inline HTML per line (e.g. the <a> links
   * of the delete-connected message) still works as before.
   */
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

  const renderTextContent = (raw?) => {
    const lines = String(raw)
      .split(/\n|<br\s*\/?>/gi)
      .map((line) => line.trim())
      .filter(Boolean);

    if (lines.length <= 1) {
      return (
        <div
          className="h-full"
          onClick={handleContentClick}
          dangerouslySetInnerHTML={{ __html: `<p>${lines[0] || ""}</p>` }}
        />
      );
    }

    return (
      <div
        className="h-full"
        onClick={handleContentClick}
        dangerouslySetInnerHTML={{
          __html: `<ul class="list-disc pl-5 space-y-1 text-left">${lines
            .map((line) => `<li>${line}</li>`)
            .join("")}</ul>`,
        }}
      />
    );
  };

  const getButtons = () => {
    if(Array.isArray(props.buttons) && props.buttons.length === 0) return [];

    const buttons = props.buttons || [];
    if (buttons.length === 0) {
      buttons.push({
        name: "ok",
        text: "OK",
        variant: "secondary",
        onClick: () => {
          props.ok && props.ok(props.value);
          setDialogOpen(false);
        },
        dismiss: true,
      });

      props.type === "confirm" &&
        buttons.push({
          name: "cancel",
          text: "Cancel",
          variant: "secondary",
          onClick: () => {
            props.cancel && props.cancel();
            setDialogOpen(false);
          },
          dismiss: true,
        });
    } else {
      const okButton = buttons.find((b) => b.name === "ok");

      if (okButton) {
        const okFunc = okButton.onClick;
        okButton.onClick = () => {
          okFunc && okFunc();
          props.ok && props.ok();
          setDialogOpen(false);
        };
      }

      const cancelButton = buttons.find((b) => b.name === "cancel");

      if (cancelButton) {
        const cancelFunc = cancelButton.onClick;
        cancelButton.onClick = () => {
          cancelFunc && cancelFunc();
          props.cancel && props.cancel();
          setDialogOpen(false, false);
        };
      }
    }

    return buttons;
  }

  return (
    <DialogContextProvider>
      <Dialog open={open} onOpenChange={handleSetOpenClose} key={props.id}>
        {/* bare: the content brings its own heading (a meeting room, a viewer) — no padding,
            no visible title (kept for screen readers), no footer; the close button stays. */}
        <DialogContent className={`sm:max-w-md ${sizes[props.size || "sm"]} flex flex-col ${props.bare ? "gap-0 p-0" : ""}`}>
          <DialogHeader className={props.bare ? "sr-only" : undefined}>
            {/* titleActions: controls next to the heading, not part of its text. */}
            <div className="flex items-center gap-2">
              <DialogTitle className="flex space-x-2">
                {props.icon ? props.icon : (props.type && <Icon type={props.type} size={36} className=" opacity-50"/>)}
                {/* DialogTitle is the heading (an <h2>): the text goes in a span. */}
                <span className="text-2xl">{props.title}</span>
              </DialogTitle>
              {props.titleActions}
            </div>
          </DialogHeader>
          {/* asChild: a <div>, not Radix's <p> — the content holds blocks (paragraphs, lists, forms). */}
          <DialogDescription asChild className={`overflow-auto ${props.size == 'full' ? 'flex min-h-0 flex-1 flex-col' : props.size == 'xl' ? 'max-h-[85vh]' : 'max-h-[80vh]'}`}>
            <div>
            {
              contentType === "text" ? (
                renderTextContent(content)
              ) : (
                <div className={props.size == 'full' ? "flex min-h-0 flex-1 flex-col" : "h-full"}>{content}</div>
              )
            }
            {/* Only dialogs with a type carry its sign; untyped ones (progress, forms) stay plain. */}
            {props.type && <div className="fixed bottom-5 right-5 z-0 opacity-5" style={{zIndex:"-1"}}><Icon type={props.type} size={130}/></div>}
            </div>
          </DialogDescription>
          {props.hasFooter !== false && !props.bare && (
            <DialogFooter>
              {(getButtons() || []).map((b) => {
                if (props.slide && b.name === "ok") {
                  return (
                    <SlideButton
                      key={b.name}
                      text={__(props.slideText || b.text || "Slide to confirm")}
                      confirmedText={props.slideConfirmedText || "Confirmed"}
                      threshold={typeof props.slideThreshold === "number" ? props.slideThreshold : 0.95}
                      onConfirm={() => {
                        b.dismiss && setDialogOpen(false);
                        b.onClick();
                      }}
                    />
                  );
                }

                return (
                  <Button
                    key={b.name}
                    variant={b.variant || "primary"}
                    onClick={(e) => {
                      e.preventDefault();

                      b.dismiss && setDialogOpen(false);
                      b.onClick();
                    }}
                    ref={b.name === "ok" ? okButton : null}
                  >
                    {b.content || __(b.text || b.label)}
                  </Button>
                );
              })}
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>
      {entryPath && (
        <React.Suspense fallback={null}>
          <EntryModal initialPath={entryPath} onClose={() => setEntryPath(null)} />
        </React.Suspense>
      )}
    </DialogContextProvider>
  );
};

export default MetaDialog;

const fieldInputClass = "w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm";
const fieldDefault = (f?) => f.value ?? f.default ?? (f.type === "checkbox" ? false : "");

/** One input of a prompt form: text (default), textarea, number, date, email, select, checkbox. */
function PromptField({ field, value, onChange, id }: Record<string, any>) {
  const common = { id, value: value ?? "", placeholder: field.placeholder || "", className: fieldInputClass, onChange: (e?) => onChange(e.target.value) };
  let input;
  if (field.type === "select") {
    const options = (Array.isArray(field.options) ? field.options : String(field.options || "").split("\n"))
      .filter((o) => o !== undefined && o !== null && o !== "")
      .map((o) => (typeof o === "object" ? o : { value: String(o).split(":")[0], label: String(o).split(":").slice(1).join(":") || String(o) }));
    input = (
      <select {...common}>
        {!field.required && <option value="" />}
        {options.map((o) => <option key={o.value} value={o.value}>{__(o.label)}</option>)}
      </select>
    );
  } else if (field.type === "textarea") {
    input = <Textarea {...common} rows={field.rows || 4} />;
  } else if (field.type === "checkbox") {
    input = <input id={id} type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} className="size-4" />;
  } else {
    input = <input {...common} type={field.type || "text"} step={field.type === "number" ? (field.step || "any") : undefined} />;
  }
  return (
    <div className={cn("grid gap-1.5", field.full || field.type === "textarea" ? "col-span-2" : "col-span-2 sm:col-span-1")}>
      <Label htmlFor={id}>{__(field.label || field.name)}{field.required ? " *" : ""}</Label>
      {input}
      {field.description && <span className="text-xs text-muted-foreground">{__(field.description)}</span>}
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
export function Prompt (props?) {
  const id = useId();
  const fields = Array.isArray(props.fields) && props.fields.length ? props.fields : null;
  const [value, setValue] = useState(() => (fields
    ? Object.fromEntries(fields.map((f) => [f.name, fieldDefault(f)]))
    : props.initialValue || ""));

  const getRows = () => {
    return {"sm": 5, "md": 10, "lg": 15, "full": 20}[props.size || "md"]
  }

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
      value={value}
      validate={validate}
      type="prompt"
      ok={() => props.ok(value)}
      size={props.size || "md"}
    >
      {fields ? (
        <div className="grid w-full grid-cols-2 gap-3 text-left">
          {props.label && <p className="col-span-2 text-sm text-muted-foreground">{__(props.label)}</p>}
          {fields.map((f) => (
            <PromptField key={f.name} id={`prompt-${id}-${f.name}`} field={f} value={value[f.name]}
              onChange={(v) => setValue((prev) => ({ ...prev, [f.name]: v }))} />
          ))}
        </div>
      ) : (
        <div className="grid w-full items-center gap-1.5">
          <Label htmlFor="form-control">{props.label || ""}</Label>
          <Textarea
            id={`prompt-input-${id}`}
            placeholder={props.placeholder || ""}
            className="border border-input rounded-md bg-transparent p-2 mt-2"
            onChange={(e) => setValue(e.target.value)}
            rows={getRows()}
            value={value}
          />
        </div>
      )}
    </MetaDialog>
  )
}

export function Confirm (props?) {
  return (
    <MetaDialog
      {...props}
      type="confirm"
    >
      {props.children}
    </MetaDialog>
  )
}

export function Alert (props?) {
  return (
    <MetaDialog
      {...props}
      type="alert"
    >
      {props.children}
    </MetaDialog>
  )
}

export const Modal = (props?) => {
  return <MetaDialog {...props} >{props.children}</MetaDialog>;
};