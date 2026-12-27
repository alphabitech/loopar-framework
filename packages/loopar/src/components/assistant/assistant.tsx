import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router";
import loopar from "loopar";
import { AppWindowIcon, ArrowRightIcon, ArrowUpIcon, CheckIcon, ArrowLeftIcon, HistoryIcon, Maximize2Icon, PanelRightIcon, PinIcon, RotateCcwIcon, SquareIcon, SquarePenIcon, ServerIcon, SparklesIcon, Undo2Icon, XIcon } from "lucide-react";
import { Button } from "@cn/components/ui/button";
import { Textarea } from "@cn/components/ui/textarea";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@cn/components/ui/dropdown-menu";
import { cn } from "@cn/lib/utils";
import { award } from "@context/permissions";
import { Link } from "@link";
import { __ } from "@global/i18n";
import Emitter from "@services/emitter/emitter";
import { isActiveJob, useJob } from "../job-progress";
import { NEW, assistantNow, setAssistant, useAssistant } from "./assistant-store";
import { keyOf, labelOf, useSubject } from "./assistant-about";
import { asSent, inDesigner, useInDesigner } from "./design-context";
import { AssistantIncluded } from "./assistant-included";
import type { Included } from "./assistant-included";
import { AttachedFiles, AttachButton, useAttach } from "./assistant-attach";
import { CODE_DRAG, CodeFiles, droppedCode, useCodeOpen } from "./code-context";
import type { OpenCode } from "./code-context";
import { DockPanel } from "../dock/dock-panel";
import { useDockEntry } from "../dock/dock-store";
import type { Built, Kind, Message, Model, View } from "./assistant-store";
import { Worked, Working } from "./assistant-activity";
import { AssistantSource } from "./assistant-source";
import { PlanCard, fits } from "./assistant-plan";
import { ProposedReports } from "./assistant-reports";
import { PreparedCard } from "./assistant-prepared";
import type { Result } from "../data-report/report-result";
import { AssistantHistory, ConversationRow } from "./assistant-history";
import type { Conversation } from "./assistant-history";

/**
 * The AI assistant of the desk: a conversation that ends in a plan of what to
 * create or change (apps, modules, entities, pages, code). Nothing is written
 * until the user builds it; then the server does, and can take it back. The
 * server keeps the conversations (ai/conversations.ts); this shows one.
 *
 * The other kind, for who uses the site, makes reports of its records and
 * explains how things are done (ai/report-helper.ts).
 */

const CONVERSATION = "AI Conversation";
const allowed = (kind: Kind) => award(CONVERSATION, kind === "help" ? "ask" : "say");
const canUse = () => allowed("build") || allowed("help");
/** The kind asked for, or the one this person may use. */
const kindFor = (kind: Kind): Kind => (allowed(kind) ? kind : kind === "help" ? "build" : "help");
const requestAs = (kind: Kind) => (action: string, data: Record<string, any> | FormData, body = true) => (data instanceof FormData
  ? (kind === "help" && data.set("do", action), loopar.call(CONVERSATION, kind === "help" ? "ask" : action, { body: data, freeze: false, notifyError: false }))
  : kind === "help"
  ? loopar.call(CONVERSATION, "ask", { body: { do: action, ...data }, freeze: false, notifyError: false })
  : loopar.call(CONVERSATION, action, { ...(body ? { body: data } : { query: data }), freeze: false, notifyError: false }));
const DOCUMENTS: Record<Built["kind"], string> = { app: "App", module: "Module", entity: "Entity", page: "Page Builder", code: "Entity" };
const href = (b: Built) => `/desk/${DOCUMENTS[b.kind]}/update?name=${encodeURIComponent(b.name)}`;
const plain = (e: any) => String(e?.message || e || __("Something went wrong.")).replace(/<[^>]*>/g, "");

const AssistantText = lazy(() => import("./assistant-text"));
type OpenFile = (path: string, line: number) => void;
/** The assistant's words: plain until what draws them is here. */
const Words = ({ text, files, onOpen }: { text: string; files?: string[]; onOpen: OpenFile }) => (
  <Suspense fallback={<p className="whitespace-pre-wrap break-words">{text}</p>}><AssistantText text={text} files={files} onOpen={onOpen} /></Suspense>
);
const clock = (at?: string) => (at ? new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : null);

const VIEWS: { view: View; Icon: typeof XIcon; label: () => string }[] = [
  { view: "side", Icon: PanelRightIcon, label: () => __("Beside the page") },
  { view: "window", Icon: AppWindowIcon, label: () => __("In a window") },
  { view: "full", Icon: Maximize2Icon, label: () => __("Full screen") },
];
// In the dock, or over the page: the designer full screen too (z-45); under dialogs and menus (z-50).
const PLACE: Record<View, string | null> = {
  side: null,
  window: "inset-0 sm:inset-x-[max(1.5rem,calc(50vw-36rem))] sm:inset-y-[5vh] sm:rounded-xl sm:border",
  full: "inset-0",
};

/** The entity or page whose designer is open: what "this" means in the conversation. */
const useOpenEntity = () => {
  const { pathname, search } = useLocation();
  return /^\/desk\/(entity|page builder)\/update\/?$/i.test(decodeURIComponent(pathname)) ? new URLSearchParams(search).get("name") : null;
};

/** The kind chosen in the assistant itself, and the screen it was chosen on. */
let chosenOn: string | null = null;
const choseOn = (screen: string) => { chosenOn = screen; };

/**
 * Opens it. Where something is designed (an entity, a page), to build: unless
 * reports and help was chosen there, or it is busy with something.
 */
const useOpen = () => {
  const { pathname, search } = useLocation();
  const here = pathname + search;
  const designing = /^\/desk\/(entity|page builder)\/(update|create)\/?$/i.test(decodeURIComponent(pathname));
  return (more: { view?: View } = {}) => setAssistant((s) => ({
    ...(designing && allowed("build") && s.kind === "help" && !s.job && !s.draft.trim() && chosenOn !== here ? { ...NEW, kind: "build" as Kind } : {}),
    ...more, open: true,
  }));
};

/** Whatever is on the screen, for a question about "this". */
const useOpenScreen = () => {
  const { pathname, search } = useLocation();
  const [, document = null, action] = /^\/desk\/([^/]+)(?:\/([^/]+))?/i.exec(decodeURIComponent(pathname)) ?? [];
  const isReport = document?.toLowerCase() === "data report";
  return { screen: isReport ? null : document, record: !isReport && /^(update|view)$/i.test(action || "") ? new URLSearchParams(search).get("name") : null, report: isReport && /^(view|update)$/i.test(action || "") ? new URLSearchParams(search).get("name") : null };
};

interface BubbleProps {
  message: Message;
  busy: boolean;
  last: boolean;
  onBuild?: () => void;
  onDiscard: (message: Message) => void;
  onUndo: (message: Message) => void;
  onApply: () => void;
  onDesign: (message: Message) => void;
  onNext: (text: string) => void;
  onOpenFile: OpenFile;
  /** Its proposal of reports is the last one: its figures are read at once. */
  latest: boolean;
  onPreview: (message: Message, index: number) => Promise<Result>;
  onSave: (message: Message) => void;
  request: (action: string, data: Record<string, any>) => Promise<any>;
  /** Something prepared was done: the conversation says what. */
  onDone: () => Promise<unknown>;
}

/** It waits for the user to decide: another conversation doesn't take its place by itself. */
const undecided = (m?: Message) => !!m && ((m.plan && !m.closed && !m.designed) || (m.proposal && !m.saved && !m.discarded) || (m.prepared && !m.prepared.done && !m.discarded) || m.restart);

function Bubble({ message, busy, last, onBuild, onDiscard, onUndo, onApply, onDesign, onNext, onOpenFile, latest, onPreview, onSave, request, onDone }: BubbleProps) {
  const designing = useInDesigner();
  if (message.auto) return <p className="px-2 text-center text-xs text-muted-foreground">{__("The error went back to the AI to correct the plan.")}</p>;
  const mine = message.role === "user";
  return (
    <div className={cn("w-fit max-w-full rounded-lg px-3 py-2 text-sm", mine ? "ml-auto max-w-[85%] bg-primary text-primary-foreground" : "bg-muted", message.error && "border border-destructive/40 bg-destructive/10", (message.proposal || message.prepared) && "w-full")}>
      {message.activity && <Worked activity={message.activity} />}
      {!!message.attached?.length && <AttachedFiles files={message.attached} />}
      {!!message.code?.length && <CodeFiles paths={message.code} />}
      {mine || message.error ? !!message.content && <p className="whitespace-pre-wrap break-words">{message.content}</p> : <Words text={message.content} files={message.files} onOpen={onOpenFile} />}
      {message.built?.map((b) => (
        <Link key={`${b.kind}/${b.name}/${b.file}`} to={href(b)} variant="link" size="sm" className="flex h-auto w-fit items-center gap-1 whitespace-normal p-0 pt-1 text-left text-primary">
          <CheckIcon className="h-3.5 w-3.5 shrink-0" /> {b.file ? `${b.name}, ${b.file}` : b.name}
        </Link>
      ))}
      {message.plan && <PlanCard message={message} inDesigner={designing} onDesign={() => onDesign(message)} onBuild={onBuild} onDiscard={() => onDiscard(message)} onRenew={onNext} />}
      {message.proposal && <ProposedReports message={message} latest={latest} busy={busy} load={(i) => onPreview(message, i)} onSave={() => onSave(message)} onDiscard={() => onDiscard(message)} />}
      {message.prepared && <PreparedCard message={message} latest={latest} busy={busy} request={request} onDone={onDone} onDiscard={() => onDiscard(message)} />}
      {(message.undo || message.restart || message.next) && (
        <div className="flex flex-wrap gap-1.5 pt-2">
          {message.restart && award("Entity", "applyCode") && (
            <Button type="button" size="sm" className="h-7" disabled={busy} onClick={onApply}><ServerIcon className="mr-1.5 h-3.5 w-3.5" /> {__("Put the code to run")}</Button>
          )}
          {message.next && last && (
            <Button type="button" size="sm" className="h-auto min-h-7 whitespace-normal py-1 text-left" disabled={busy} onClick={() => onNext(message.next)}>{message.next} <ArrowRightIcon className="ml-1.5 h-3.5 w-3.5 shrink-0" /></Button>
          )}
          {message.undo && (
            <Button type="button" size="sm" variant="outline" className="h-7" disabled={busy} onClick={() => onUndo(message)}><Undo2Icon className="mr-1.5 h-3.5 w-3.5" /> {__("Undo")}</Button>
          )}
        </div>
      )}
      {message.restart && <p className="pt-1 text-xs text-muted-foreground">{__("The server code is saved. It runs once the server starts again, for every site.")}</p>}
      {message.at && <time dateTime={message.at} title={new Date(message.at).toLocaleString()} className={cn("block pt-1 text-right text-[10px] leading-none", mine ? "text-primary-foreground/70" : "text-muted-foreground")}>{clock(message.at)}</time>}
    </div>
  );
}

interface About { model: Model | null; models?: Model[]; needs_update?: boolean; conversations: Conversation[]; left?: { limit: number; left: number } | null; examples?: string[]; included?: Included | null }

function Panel() {
  const { name, title, about: subject, group, pinned, before, messages, job, open, view, draft: text, model: talking, report: asked, ...state } = useAssistant();
  const kind = kindFor(state.kind);
  const helping = kind === "help";
  const request = requestAs(kind);
  const designed = useOpenEntity();
  const entity = helping ? null : designed;
  const { screen, record, report: shown } = useOpenScreen();
  // What is on the screen: the conversations about it come with it.
  const here = useSubject();
  const at_key = here && `${kind}:${keyOf(here)}`;
  /** Its conversations wait: the one shown has something pending, or is pinned. */
  const [offer, setOffer] = useState<string | null>(null);
  const report = asked || shown;
  // The file in the editor goes with what is said, unless it is taken out; others can be dragged here.
  const inEditor = useCodeOpen();
  const [without, setWithout] = useState<string | null>(null);
  const [dragged, setDragged] = useState<OpenCode[]>([]);
  const [over, setOver] = useState(false);
  const current = inEditor && inEditor.file.path !== without ? inEditor.file : null;
  const code = [...(current ? [current] : []), ...dragged.filter((f) => f.path !== current?.path)];
  const dropCode = (path: string) => { setDragged((all) => all.filter((f) => f.path !== path)); if (path === inEditor?.file.path) setWithout(path); };
  const setText = (draft: string) => setAssistant({ draft });
  const [asking, setAsking] = useState(false);
  const [listing, setListing] = useState(false);
  const [about, setAbout] = useState<About | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  /** For the next new conversation; without one, the site's. */
  const [chosen, setChosen] = useState<string | null>(null);
  const [stopping, setStopping] = useState(false);
  const [stoppable, setStoppable] = useState(false);
  const [file, setFile] = useState<{ path: string; line: number } | null>(null);
  const openFile = useCallback<OpenFile>((path, line) => setFile({ path, line }), []);
  const busy = asking || !!job;
  const giving = useAttach({ request: requestAs(kind), busy, onError: (e) => fail(e) });
  const pending = useRef(false);
  pending.current = asking || !!giving.files.length || !!giving.reading;

  useEffect(() => { inputRef.current?.focus(); }, [listing, open]);
  const big = view !== "side";
  useEffect(() => {
    if (!big || !open) return;
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = overflow; };
  }, [big, open]);
  // A link of the conversation opens under it: it goes aside to let it be seen.
  const { pathname, search } = useLocation();
  const at = useRef(pathname + search);
  useEffect(() => {
    if (at.current === pathname + search) return;
    at.current = pathname + search;
    setAssistant({ view: "side" });
  }, [pathname, search]);
  useEffect(() => { endRef.current?.scrollIntoView({ block: "end" }); }, [messages.length, busy, listing, view, open]);

  const fail = (e: any) => setAssistant((s) => ({ messages: [...s.messages, { id: `local-${s.messages.length}`, role: "assistant", content: plain(e), error: true }] }));

  /** The conversation as the server has it, and the job it is waiting for. */
  const read = (which: string) => request("open", { name: which }, false)
    .then((r) => {
      if (r.included !== undefined) setAbout((a) => (a ? { ...a, included: r.included } : a));
      return r;
    })
    .then((r) => setAssistant((s) => (s.name === which ? { title: r.conversation.title, about: r.conversation.about, messages: r.conversation.messages, model: r.conversation.model, job: r.job } : {})));

  // A reload, or a page that was closed: it goes on where it was.
  useEffect(() => {
    if (name && !messages.length) read(name).catch(() => setAssistant(NEW));
  }, []);

  // Back from the editor, or another tab: what a waiting plan changes may not be as it was.
  useEffect(() => {
    const look = () => { const { name: which, job: now } = assistantNow(); if (which && !now) read(which).catch(() => {}); };
    Emitter.on("designer:settled", look);
    return () => { Emitter.off("designer:settled", look); };
  }, [kind]);
  const waiting = !busy && !!name && messages.some((m) => m.plan && !m.closed);
  useEffect(() => {
    if (!waiting) return;
    const look = () => { if (document.visibilityState === "visible") read(name).catch(() => {}); };
    window.addEventListener("focus", look);
    document.addEventListener("visibilitychange", look);
    return () => { window.removeEventListener("focus", look); document.removeEventListener("visibilitychange", look); };
  }, [waiting, name]);

  const switchTo = (next: Kind) => { choseOn(pathname + search); setListing(false); setAbout(null); setAssistant({ ...NEW, kind: next }); };

  const show = (which: string, more: Record<string, any> = {}) => {
    setListing(false);
    setOffer(null);
    setAssistant({ ...NEW, name: which, group: at_key, ...more });
    read(which).catch(fail);
  };
  const start = () => { setListing(false); setOffer(null); setAssistant({ ...NEW, group: at_key }); };

  const mine = () => request("mine", here ? { document: here.name, type: here.type } : {}, false) as Promise<About>;
  /** The last conversation about what is on the screen, or an empty one. */
  const follow = (found: About | null) => {
    const { name: shownNow, title: called } = assistantNow();
    const latest = found?.conversations.find((c) => c.about && keyOf(c.about) === keyOf(here));
    const left = shownNow && called ? { before: { name: shownNow, title: called } } : {};
    if (latest) show(latest.name, left);
    else { setOffer(null); setAssistant({ ...NEW, group: at_key, ...left }); }
  };
  // Another screen brings its conversations, unless that would interrupt: what is being
  // answered, written or waits for a decision stays, and the others are offered.
  const empty = !name && !messages.length;
  const settled = group === "*";
  useEffect(() => {
    if (!open) return;
    setOffer(null);
    if (settled) setAssistant({ group: at_key });
    let alive = true;
    mine().then((r) => {
      if (!alive) return;
      setAbout(r);
      const now = assistantNow();
      if (!at_key || now.group === at_key) return;
      if (now.about && keyOf(now.about) === keyOf(here)) {
        setAssistant({ group: at_key });
        // Saved from the designer, where it was being created.
        if (now.name && now.messages.at(-1)?.designed) read(now.name).catch(() => {});
        return;
      }
      if (now.pinned || pending.current || now.job || now.draft.trim() || undecided(now.messages.at(-1))) setOffer(at_key);
      else follow(r);
    }).catch(() => {});
    return () => { alive = false; };
  }, [at_key, empty, kind, open, settled]);

  const run = (action: string, data: Record<string, any>) => {
    setAsking(true);
    return request(action, data)
      .then((r) => setAssistant((s) => ({ ...(r.name ? { name: r.name } : {}), ...(r.name && !s.about ? { about: here } : {}), job: r.job })))
      // Not built because something changed: read again, the plan says what.
      .catch((e) => (action === "build" && Number(e?.code ?? e?.status) === 409 ? read(name).catch(fail) : fail(e)))
      .finally(() => setAsking(false));
  };

  const send = (content: string, more: Record<string, any> = {}) => {
    const { attached, ...rest } = more;
    if (content || attached?.length) setAssistant((s) => ({ messages: [...s.messages, { id: `local-${s.messages.length}`, role: "user", content, ...(attached?.length ? { attached } : {}), ...(code.length && !more.auto ? { code: code.map((f) => f.path) } : {}), at: new Date().toISOString(), ...(more.auto ? { auto: true } : {}) }] }));
    // Its name stays in the header while it answers.
    if (!name) setAssistant({ model, title: content.replace(/\s+/g, " ").slice(0, 80) || null });
    const canvas = helping ? null : inDesigner();
    const drawn = canvas && canvas.name === entity ? asSent(canvas) : null;
    asked_with.current = drawn && JSON.stringify(drawn.elements);
    setDragged([]);
    run("say", { name, content, ...(helping ? { open: screen, report, record } : { open: entity || screen, designing: !!entity, record }), ...(drawn ? { design: drawn } : {}), ...(code.length && !more.auto ? { code, beside: inEditor?.beside } : {}), ...(!name && model && !model.included ? { model: model.name } : {}), ...(attached?.length ? { files: attached.map((f) => f.id) } : {}), ...rest });
  };

  const stop = () => {
    setStopping(true);
    request("stop", { name }).catch(fail).finally(() => setStopping(false));
  };

  const submit = () => {
    const content = text.trim();
    if ((!content && !giving.files.length) || busy || giving.reading) return;
    setText("");
    send(content, { attached: giving.take() });
  };

  const build = (message: Message) => {
    const { plan } = message;
    // The plan changes the saved entity: a design open on the screen would be saved over it.
    if (document.querySelector("[data-unsaved-design]") && [...plan.entities, ...plan.pages].some((e) => e.name === entity)) {
      loopar.notify(__("{0} has unsaved changes in the designer: save or discard them first.", [entity]), "warning");
      return;
    }
    const go = () => run("build", { name, message: message.id });
    const losses = plan.entities.flatMap((e) => (e.losses || []).map((l) => `${e.name}: ${l.label} (${l.records ? __("{0} records have a value in it.", [l.records]) : __("No record has a value in it.")})`));
    if (losses.length) loopar.confirm(`${__("These fields will be removed:")} ${losses.join(", ")}. ${__("Continue?")}`, go);
    else go();
  };

  /** Puts the plan in the canvas, as it is there now. */
  const asked_with = useRef<string | null>(null);
  const design = (message: Message) => {
    const canvas = inDesigner();
    if (!canvas) return;
    setAsking(true);
    request("design", { name, message: message.id, elements: canvas.tree() })
      .then((r) => {
        if (r.same) return loopar.notify(__("It is in the designer already."), "info");
        if (r.stale) return setAssistant((s) => ({ messages: s.messages.map((m) => (m.id === message.id ? { ...m, stale: true, changed: [canvas.name || canvas.called()] } : m)) }));
        canvas.put(r.elements, r, r.fields);
        setAssistant({ view: "side" });
        return read(name);
      })
      .catch((e) => fail(e))
      .finally(() => setAsking(false));
  };

  // Read again whatever happens: another window may have built it.
  const discard = (message: Message) => request("discard", { name, message: message.id }).then(() => read(name)).catch((e) => read(name).catch(() => fail(e)));

  const save = (message: Message) => {
    setAsking(true);
    request("save", { name, message: message.id })
      .then(() => read(name))
      // The report on the screen may be the one that changed.
      .then(() => { if (shown || message.proposal?.dashboard) loopar.refresh({ freeze: false }); })
      .catch((e) => fail(e))
      .finally(() => setAsking(false));
  };

  /** Something was made with what was prepared: a list that shows it is read again. */
  const prepared = () => read(name).then(() => { if (/\/(list|dashboard|view)\/?$/i.test(pathname)) loopar.refresh({ freeze: false }); }).catch(fail);

  const undo = (message: Message) => loopar.confirm(__("Everything this plan built will be taken back. Continue?"), () => run("undo", { name, message: message.id }));

  /** The core starts again with the code that was saved, if every app loads with it. */
  const apply = async () => {
    setAsking(true);
    try {
      const r = await loopar.call("Entity", "applyCode", { freeze: false, notifyError: false });
      if (!r?.applied) {
        const [problem] = r?.problems || [];
        // It goes back to the model, whose answer is only another plan.
        return send(`The saved code can't run: ${problem ? `${problem.file}: ${problem.message}` : "unknown error"}\nPropose the correction.`, { auto: true });
      }
      const back = await waitForCore(r.run);
      loopar.notify(back ? __("Changes applied") : __("The server is taking long to start again. Check its log."), back ? "success" : "error");
      if (back && name) await read(name);
    } catch (e) {
      fail(e);
    } finally { setAsking(false); }
  };

  const finish = (ended: Record<string, any>) => {
    setAssistant({ job: null });
    setStoppable(false);
    const changed: { kind: Built["kind"]; name: string }[] = ended.result?.touched || [];
    if (helping) mine().then(setAbout).catch(() => {});
    read(name).catch(fail).then(() => {
      // Asked from the designer: it is seen there at once, if nobody touched it meanwhile and nothing with data goes.
      const answer = assistantNow().messages.at(-1);
      const canvas = inDesigner();
      if (answer?.plan && !answer.closed && !answer.designed && !answer.plan.entities.some((e) => e.losses?.some((l) => l.records)) && fits(answer.plan, canvas) && asked_with.current === JSON.stringify(canvas.tree())) design(answer);
      asked_with.current = null;
      // What is on the screen may be one of them, or a list or a menu that shows them.
      if (changed.some((b) => b.kind === "app" || b.kind === "module")) window.location.reload();
      else if (changed.some((b) => b.name === entity) || (changed.length && /\/list\/?$/i.test(window.location.pathname))) loopar.refresh({ freeze: false });
    });
  };

  const last = messages[messages.length - 1];
  const models = about?.models || [];
  const model = talking || models.find((m) => m.name === chosen) || about?.model || models[0] || null;
  // Nobody is answering what was said last: the server stopped in the middle.
  const proposals = messages.filter((m) => m.proposal || (m.prepared && !m.discarded));
  const left = about?.left;
  const created = about?.conversations.find((c) => c.use === "created" && c.name !== name && c.name !== before?.name);
  const unanswered = !busy && last?.role === "user" && !last.id.startsWith("local-");
  const PlaceIcon = VIEWS.find((v) => v.view === view)!.Icon;
  return (
    <>
    {open && view === "window" && <div className="fixed inset-0 z-[46] bg-black/60" aria-hidden onClick={() => setAssistant({ view: "side" })} />}
    <DockPanel
      id="assistant"
      data-assistant
      data-view={view}
      floating={PLACE[view]}
      hidden={!open}
      className={cn("group/assistant z-[46]", big && "shadow-xl", over && "ring-2 ring-inset ring-primary")}
      onDragOver={(e) => { if (![CODE_DRAG, "Files"].some((t) => e.dataTransfer.types.includes(t))) return; e.preventDefault(); setOver(true); }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); }}
      onDrop={(e) => {
        setOver(false);
        const given = droppedCode(e.dataTransfer);
        if (!given && !e.dataTransfer.files.length) return;
        e.preventDefault();
        if (!given) { if (!busy) giving.add([...e.dataTransfer.files]); return; }
        if (given.path === without) setWithout(null);
        setDragged((all) => [...all.filter((f) => f.path !== given.path), given].slice(-5));
        inputRef.current?.focus();
      }}
      onClose={big ? () => setAssistant({ open: false }) : undefined}
      title={<>
        {__("AI assistant")}
        {model && <span className="font-normal text-muted-foreground" title={helping ? toldOnly(model) : sent(model)}> · {model.included ? __("Of your plan") : model.name}</span>}
      </>}
      actions={<>
        <Button type="button" variant={listing ? "secondary" : "ghost"} size="icon" aria-pressed={listing} title={__("Conversations")} aria-label={__("Conversations")} onClick={() => setListing(!listing)}>
          <HistoryIcon className="h-4 w-4" />
        </Button>
        <Button type="button" variant="ghost" size="icon" title={__("New conversation")} aria-label={__("New conversation")} disabled={empty && !listing} onClick={start}>
          <SquarePenIcon className="h-4 w-4" />
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="ghost" size="icon" className="max-sm:hidden" title={__("View")} aria-label={__("View")}><PlaceIcon className="h-4 w-4" /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuRadioGroup value={view} onValueChange={(v) => setAssistant({ view: v as View })}>
              {VIEWS.map(({ view: v, Icon, label }) => <DropdownMenuRadioItem key={v} value={v}><Icon className="mr-2 h-4 w-4" /> {label()}</DropdownMenuRadioItem>)}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </>}
      onKeyDown={(e) => { if (e.key === "Escape" && !file) { e.preventDefault(); e.stopPropagation(); if (listing) setListing(false); else setAssistant(big ? { view: "side" } : { open: false }); } }}
    >
      {allowed("build") && allowed("help") && (
        <div className="flex gap-1 border-b border-border p-1.5" role="group" aria-label={__("What the assistant is for")}>
          {([["build", __("Build")], ["help", __("Reports and help")]] as [Kind, string][]).map(([value, label]) => (
            <button key={value} type="button" aria-pressed={kind === value} disabled={busy} onClick={() => { if (value !== kind) switchTo(value); }} className={cn("flex-1 rounded-md px-2.5 py-1 text-sm text-muted-foreground hover:text-foreground disabled:opacity-60", kind === value && "bg-muted font-medium text-foreground")}>{label}</button>
          ))}
        </div>
      )}

      {listing ? <AssistantHistory key={kind} request={request} subject={here} onOpen={(which) => show(which)} onRemoved={(gone) => { if (gone === name) setAssistant({ ...NEW, group: at_key }); else if (gone === before?.name) setAssistant({ before: null }); }} /> : (
        <>
          {(!!name || !!before) && (
            <div className="space-y-1 border-b border-border px-3 py-1.5 text-xs text-muted-foreground" data-conversation>
              {!!name && (
                <div className="flex items-center gap-1.5">
                  <p className="min-w-0 flex-1 truncate" title={title || undefined}>{subject && <span className="font-medium text-foreground">{labelOf(subject)}</span>}{subject && title && " · "}{title}</p>
                  <Button type="button" variant={pinned ? "secondary" : "ghost"} size="icon" className="h-6 w-6 shrink-0" aria-pressed={pinned} title={pinned ? __("Pinned: it stays on every screen") : __("Keep this conversation on every screen")} aria-label={__("Keep this conversation on every screen")} onClick={() => setAssistant({ pinned: !pinned })}>
                    <PinIcon className={cn("h-3.5 w-3.5", pinned && "fill-current text-primary")} />
                  </Button>
                </div>
              )}
              {offer && offer === at_key ? (
                <button type="button" className="flex max-w-full items-center gap-1 text-primary hover:underline" onClick={() => follow(about)}><span className="truncate">{__("See the conversation about {0}", [labelOf(here)])}</span> <ArrowRightIcon className="h-3 w-3 shrink-0" /></button>
              ) : before && before.name !== name && (
                <button type="button" className="flex max-w-full items-center gap-1 text-primary hover:underline" onClick={() => show(before.name)}><ArrowLeftIcon className="h-3 w-3 shrink-0" /> <span className="truncate">{__("Back to \"{0}\"", [before.title])}</span></button>
              )}
              {!!name && !offer && created && subject && keyOf(subject) === keyOf(here) && (
                <button type="button" className="flex max-w-full items-center gap-1 hover:underline" onClick={() => show(created.name)}><span className="truncate">{__("Created in \"{0}\"", [created.title])}</span></button>
              )}
            </div>
          )}
          <div className="flex-1 overflow-y-auto p-3" role="log" aria-live="polite">
            <div className="mx-auto max-w-5xl space-y-3">
            {empty && (
              <div className="space-y-2 pt-6 text-center text-sm text-muted-foreground">
                {helping ? (
                  <>
                    <p>{__("Ask me for a report or a dashboard of what you see here, in your own words, or how something is done.")}</p>
                    <p>{__("You see the figures first, and save it only if it serves you.")}</p>
                    {model && (
                      <div className="flex flex-wrap justify-center gap-1.5 pt-2">
                        {[...(about?.examples || []).slice(0, 5), __("What reports can you make for me?"), __("Make me a dashboard with what matters most"), ...(screen ? [__("How does this screen work?")] : [])].map((t) => (
                          <Button key={t} type="button" size="sm" variant="outline" className="h-auto min-h-7 whitespace-normal py-1" disabled={busy} onClick={() => send(t)}>{t}</Button>
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <p>{__("Tell me what you need: a whole app, a module, an entity, a page, or what a form should do. I propose it, and nothing is created until you approve it.")}</p>
                    <p>{__("I can also change what you have.")}</p>
                  </>
                )}
                {about?.needs_update && (
                  <p className="text-foreground">{__("Update the loopar app first: the assistant keeps its conversations in it.")} <Link to="/desk/App Manager/list" variant="link" size="sm" className="h-auto p-0">App Manager</Link></p>
                )}
                {about && !model && !about.needs_update && (award("AI", "update")
                  ? <p className="text-foreground">{__("Choose who answers first.")} <Link to="/desk/AI/update" variant="link" size="sm" className="h-auto p-0">{__("AI settings")}</Link></p>
                  : <p className="text-foreground">{__("It isn't set up yet: whoever manages the site has to choose the AI model.")}</p>
                )}
                {model && <p className="pt-2 text-xs">{helping ? toldOnly(model) : sent(model)}</p>}
                {here && !!about?.conversations?.length && (
                  <div className="pt-4 text-left">
                    <p className="pb-1.5 text-xs font-medium">{__("Conversations about {0}", [labelOf(here)])}</p>
                    <ul className="space-y-1.5">{about.conversations.slice(0, 4).map((c) => <ConversationRow key={c.name} conversation={c} onOpen={(which) => show(which)} />)}</ul>
                  </div>
                )}
              </div>
            )}
            {messages.map((m) => (
              <Bubble
                key={m.id} message={m} busy={busy} last={m === last} latest={m === proposals.findLast((p) => (m.prepared ? p.prepared?.action === m.prepared.action : p.proposal))} request={(action, data) => request(action, { name, message: m.id, ...data })} onDone={prepared} onSave={save} onPreview={(x, index) => request("preview", { name, message: x.id, index })} onUndo={undo} onApply={apply} onDesign={design} onNext={send} onOpenFile={openFile}
                onBuild={!m.closed && !busy && award(CONVERSATION, "build") ? () => build(m) : undefined}
                onDiscard={discard}
              />
            ))}
            {asking && !job && <Working />}
            {job && <Running key={job.id} job={job} onEnd={finish} onStoppable={setStoppable} onOpenFile={openFile} />}
            {(unanswered || (!busy && last?.stopped)) && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                {unanswered && __("It was left without an answer.")}
                <Button type="button" size="sm" variant="outline" className="h-7" onClick={() => send("", { retry: true })}><RotateCcwIcon className="mr-1.5 h-3.5 w-3.5" /> {__("Retry")}</Button>
              </div>
            )}
            {last?.error && !busy && award("AI", "update") && <Link to="/desk/AI/update" variant="link" size="sm" className="h-auto p-0 text-xs">{__("AI settings")}</Link>}
            <div ref={endRef} />
            </div>
          </div>

          <footer className="border-t border-border p-2">
            <div className="mx-auto max-w-5xl">
            {here && here.type !== "Data Report" && !(helping && record && screen) && <p className="truncate px-1 pb-1 text-xs text-muted-foreground">{__("About: {0}", [labelOf(here)])}</p>}
            {helping && (report || (left && left.left <= 10)) && (
              <p className="flex justify-between gap-2 px-1 pb-1 text-xs text-muted-foreground">
                <span>{report && __("About this report")}</span>
                {left && left.left <= 10 && <span>{__("{0} questions left today", [left.left])}</span>}
              </p>
            )}
            {helping && model?.included && about?.included && <AssistantIncluded included={about.included} />}
            {!name && (models.length > 1 || (about?.model?.included && !!models.length)) && (
              <label className="flex items-center gap-1.5 px-1 pb-1.5 text-xs text-muted-foreground">
                {__("Answered by")}
                <select className="min-w-0 flex-1 truncate rounded border border-border bg-background px-1.5 py-1 text-xs text-foreground" value={model?.name ?? ""} disabled={busy} title={__("For the whole conversation. Start another one to change it.")} onChange={(e) => setChosen(e.target.value)}>
                  {!model && <option value="" />}
                  {about?.model?.included && <option value="">{__("AI of your plan")}</option>}
                  {models.map((m) => <option key={m.name} value={m.name}>{m.provider && m.provider !== m.name ? `${m.name} (${m.provider})` : m.name}</option>)}
                </select>
              </label>
            )}
            {(!!giving.files.length || giving.reading) && (
              <div className="px-1 pb-1.5">
                <AttachedFiles files={giving.files} reading={giving.reading} onRemove={giving.remove} />
                {model && <p className="pt-1 text-xs text-muted-foreground">{giving.files.some((f) => f.kind !== "sheet") ? __("{0} will receive what is in the photos and PDFs.", [model.provider || model.name]) : __("{0} will only receive the names of its columns, never the rows.", [model.provider || model.name])}</p>}
              </div>
            )}
            {helping && record && screen && <p className="truncate px-1 pb-1 text-xs text-muted-foreground" title={__("The assistant is told that one is open, not which: Loopar finds it.")}>{__("About: {0}", [`${__(screen)} · ${record}`])}</p>}
            {!!code.length && <CodeFiles paths={code.map((f) => f.path)} onRemove={dropCode} />}
            <div className="flex items-end gap-1.5">
              <AttachButton disabled={busy || giving.reading} onPick={giving.add} />
              <Textarea
                ref={inputRef}
                value={text}
                rows={2}
                maxLength={10000}
                aria-label={__("Message")}
                placeholder={helping ? __("What do you want to know?") : __("What do you want to build?")}
                className="max-h-48 min-h-[3.5rem] resize-none [field-sizing:content]"
                onChange={(e) => setText(e.target.value)}
                onPaste={(e) => { if (e.clipboardData.files.length) { e.preventDefault(); giving.add([...e.clipboardData.files]); } }}
                onKeyDown={(e) => {
                  if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
                  e.preventDefault();
                  submit();
                }}
              />
              {busy && stoppable ? (
                <Button type="button" size="icon" variant="secondary" aria-label={__("Stop")} title={__("Stop")} disabled={stopping} onClick={stop}>
                  <SquareIcon className="h-3.5 w-3.5 fill-current" />
                </Button>
              ) : (
                <Button type="button" size="icon" aria-label={__("Send")} title={__("Send")} disabled={(!text.trim() && !giving.files.length) || busy || giving.reading} onClick={submit}>
                  <ArrowUpIcon className="h-4 w-4" />
                </Button>
              )}
            </div>
            </div>
          </footer>
        </>
      )}
      {file && <AssistantSource key={`${file.path}:${file.line}`} path={file.path} line={file.line} onClose={() => setFile(null)} />}
    </DockPanel>
    </>
  );
}

/** What leaves the site, and to whom. */
const sent = (model: Model) =>
  __("{0} receives what you write and the definitions and code it looks up to answer. Never your records.", [model.provider || model.name]);

/** The same, for reports and help. */
const toldOnly = (model: Model) =>
  __("{0} receives what you write and the names of the data it looks up. Never your records, nor the figures of the reports.", [model.provider || model.name]);

const coreRun = (): Promise<string> =>
  loopar.call("Entity", "code", { query: { name: "Entity" }, freeze: false, notifyError: false }).then((r) => r?.run);

/** Asks until another run of the core answers. */
async function waitForCore(run: string) {
  for (let left = 90; left > 0; left--) {
    await new Promise((resolve) => { setTimeout(resolve, 1000); });
    try {
      const now = await coreRun();
      if (now && now !== run) return true;
    } catch { /* not listening yet */ }
  }
  return false;
}

/** What the server is doing now, and its end (once). */
function Running({ job: started, onEnd, onStoppable, onOpenFile }: { job: Record<string, any>; onEnd: (job: Record<string, any>) => void; onStoppable: (value: boolean) => void; onOpenFile: OpenFile }) {
  const job: Record<string, any> = useJob(started, { entity: CONVERSATION }) || started;
  const ended = useRef(false);
  // The end by realtime may not bring the result: useJob's read does.
  const over = !isActiveJob(job) && (job.state === "failed" || job.result !== undefined);
  useEffect(() => {
    if (!over || ended.current) return;
    ended.current = true;
    onEnd(job);
  }, [over]);
  useEffect(() => { onStoppable(!!job.stoppable); }, [job.stoppable]);
  // It follows what is written, unless the user went up to read.
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = end.current?.closest("[role=log]");
    if (box && box.scrollHeight - box.scrollTop - box.clientHeight < 160) box.scrollTop = box.scrollHeight;
  }, [job.live, job.log?.length]);
  return (
    <>
      <Working job={job} />
      {job.live && <div className="w-fit max-w-full rounded-lg bg-muted px-3 py-2 text-sm"><Words text={job.live} onOpen={onOpenFile} /></div>}
      <div ref={end} />
    </>
  );
}

/** Mounted once, by the desk. */
export function Assistant() {
  const { open, job } = useAssistant();
  const usable = canUse();
  const bring = useOpen();
  useDockEntry("assistant", { available: usable, busy: !!job, show: () => bring({ view: "side" }), hide: () => setAssistant((s) => (s.view === "side" ? { open: false } : {})) });
  // While it works it stays, out of sight: its end is what refreshes the page.
  return usable && (open || job) ? <Panel /> : null;
}

/** The top bar's button. */
export function AssistantButton() {
  const { open, job } = useAssistant();
  const bring = useOpen();
  if (!canUse()) return null;
  return (
    <button
      type="button"
      title={__("AI assistant")}
      aria-label={__("AI assistant")}
      aria-expanded={open}
      onClick={() => (open ? setAssistant({ open: false }) : bring())}
      className={cn("relative inline-flex h-8 w-8 items-center justify-center rounded-md hover:bg-accent", open && "bg-accent")}
    >
      <SparklesIcon className="h-4 w-4" />
      {job && !open && <span className="absolute right-0.5 top-0.5 h-2 w-2 animate-pulse rounded-full bg-primary" />}
    </button>
  );
}
