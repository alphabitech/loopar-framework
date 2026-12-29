import { useEffect, useId, useMemo, useRef } from "react";
import { MailIcon, UserIcon, XIcon } from "lucide-react";
import { Droppable } from "@droppable";
import fileManager from "@@file/file-manager";
import { useDesigner } from "@context/designer-context";
import { cn } from "@cn/lib/utils";
import { __ } from "@global/i18n";
import { rootProps } from "./base/root-props.ts";
import { dialogMotion, dialogMotionFields } from "./base/dialog-motion";

const SIZE = { sm: "max-w-40", md: "max-w-56", lg: "max-w-72", xl: "max-w-96" };

const LinkedInIcon = ({ className }: Record<string, any>) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <path d="M4.98 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5ZM3 9.75h4V21H3V9.75Zm6.5 0h3.83v1.54h.05c.53-.96 1.84-1.97 3.79-1.97 4.05 0 4.8 2.56 4.8 5.9V21h-4v-5.12c0-1.22-.02-2.8-1.75-2.8-1.75 0-2.02 1.33-2.02 2.7V21h-4V9.75Z" />
  </svg>
);

function Photo({ src, alt, position, className }: Record<string, any>) {
  return (
    <div className={cn("aspect-square overflow-hidden rounded-full bg-muted", className)}>
      {src
        ? <img src={src} alt={alt} loading="lazy" decoding="async" className="h-full w-full object-cover" style={{ objectPosition: position || "center" }} />
        : <UserIcon aria-hidden="true" className="h-full w-full p-[20%] opacity-20" />}
    </div>
  );
}

function Links({ email, linkedin, name, className }: Record<string, any>) {
  if (!email && !linkedin) return null;
  const link = "rounded-md p-1.5 text-primary transition-colors hover:bg-primary/10";
  return (
    <div className={cn("flex items-center gap-2", className)}>
      {linkedin && (
        <a href={linkedin} target="_blank" rel="noopener noreferrer" aria-label={`LinkedIn: ${name}`} className={link}>
          <LinkedInIcon className="size-5" />
        </a>
      )}
      {email && <a href={`mailto:${email}`} aria-label={`${__("Email")}: ${name}`} className={link}><MailIcon className="size-5" /></a>}
    </div>
  );
}

/**
 * A person of the team: a round photo with the name (`title`) and position
 * (`subtitle`). With a biography (`text`, or any content dropped inside) the
 * whole card opens it in a dialog; without one it is only the card. A native
 * <dialog>, so the biography is in the page's HTML (indexable) while closed.
 * While designing, it is shown inline below the card so it can be edited.
 */
export default function ProfileCard(props?) {
  const { designerMode } = useDesigner();
  const data: Record<string, any> = props.data || {};
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  const src = useMemo(() => fileManager.getMappedFiles(data.photo)[0]?.src || null, [data.photo]);
  const name = data.title || "";
  const linkedin = /^https?:\/\//i.test(String(data.linkedin || "").trim()) ? String(data.linkedin).trim() : null;
  const links = { email: String(data.email || "").trim(), linkedin, name };
  const hasBio = !!data.text || (props.elements || []).length > 0;
  const photo = { src, position: data.photo_position };
  const motion = dialogMotion(data).dialog;

  // The page behind doesn't scroll while the dialog is open, nor shifts when its scrollbar goes.
  const lockScroll = (on: boolean) => {
    const root = document.documentElement;
    const scrollbar = window.innerWidth - root.clientWidth;
    root.style.overflow = on ? "hidden" : "";
    root.style.paddingRight = on && scrollbar > 0 ? `${scrollbar}px` : "";
  };
  useEffect(() => () => { if (dialog.current?.open) lockScroll(false); }, []);
  const open = () => { dialog.current?.showModal(); lockScroll(true); };
  const close = () => dialog.current?.close();

  const heading = "text-xl font-bold leading-tight md:text-2xl";
  const position = data.subtitle && <p className="text-sm font-semibold uppercase tracking-wide text-primary">{data.subtitle}</p>;
  const text = data.text && <p className="whitespace-pre-line text-pretty text-muted-foreground">{data.text}</p>;

  return (
    <div {...rootProps(props)}>
      <div className="group relative mx-auto flex w-full flex-col items-center gap-2 text-center">
        <Photo
          {...photo}
          alt={name}
          className={cn(
            "mb-3 w-full ring-4 ring-primary/20 transition duration-300 motion-reduce:transition-none",
            SIZE[data.photo_size] || SIZE.lg,
            hasBio && "group-hover:ring-primary/50 group-hover:shadow-xl",
          )}
        />
        <h3 className={heading}>
          {hasBio && !designerMode ? (
            // The button's ::after covers the card: a click anywhere on it opens the biography.
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={open}
              className="cursor-pointer rounded-sm outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-ring"
            >
              {name}
            </button>
          ) : name}
        </h3>
        {position}
        {hasBio && <span aria-hidden="true" className="text-sm text-muted-foreground underline-offset-4 group-hover:text-foreground group-hover:underline">{__("View profile")}</span>}
        <Links {...links} className="relative z-10" />
      </div>

      {designerMode ? (
        <div className="mt-4 rounded-lg border border-dashed p-4">
          {text}
          <Droppable {...props} className="min-h-16" />
        </div>
      ) : hasBio && (
        <dialog
          ref={dialog}
          aria-labelledby={titleId}
          onClose={() => lockScroll(false)}
          onClick={(e) => { if (e.target === dialog.current) close(); }}
          style={motion.style}
          className={cn("m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto overscroll-contain rounded-2xl border bg-background p-0 text-left text-foreground shadow-2xl backdrop:bg-black/75", motion.className)}
        >
          <div className="relative flex flex-col gap-6 p-6 sm:p-8">
            <button type="button" onClick={close} aria-label={__("Close")} className="absolute right-4 top-4 cursor-pointer rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground">
              <XIcon className="size-5" />
            </button>
            <div className="flex flex-col items-center gap-4 text-center sm:flex-row sm:gap-6 sm:pr-8 sm:text-left">
              <Photo {...photo} alt="" className="w-32 shrink-0 ring-4 ring-primary/20" />
              <div className="flex flex-col items-center gap-1 sm:items-start">
                <h3 id={titleId} className={heading}>{name}</h3>
                {position}
                <Links {...links} className="mt-1 sm:-ml-1.5" />
              </div>
            </div>
            <div className="flex flex-col gap-4">
              {text}
              <Droppable {...props} className="space-y-4" />
            </div>
          </div>
        </dialog>
      )}
    </div>
  );
}

ProfileCard.dontHaveMetaElements = ["background_image"];

ProfileCard.metaFields = () => [
  {
    group: "custom",
    elements: {
      title: { element: INPUT, data: { label: "Name" } },
      subtitle: { element: INPUT, data: { label: "Position" } },
      photo: { element: IMAGE_INPUT, data: { label: "Photo", accept: "image/*" } },
      photo_size: {
        element: SELECT,
        data: { label: "Photo Size", options: [{ value: "sm", label: "Small" }, { value: "md", label: "Medium" }, { value: "lg", label: "Large" }, { value: "xl", label: "Extra large" }], default_value: "lg" },
      },
      photo_position: { element: INPUT, data: { label: "Photo Position", placeholder: "center", description: "What stays in view when the photo is cropped to a circle: center, top, 'center 20%'…" } },
      email: { element: INPUT, data: { label: "Email", placeholder: "name@company.com" } },
      linkedin: { element: INPUT, data: { label: "LinkedIn", placeholder: "https://www.linkedin.com/in/…" } },
    },
  },
  dialogMotionFields(),
];
