import { createMemo, createSignal, For, onSettled, Show } from "solid-js";
import { Dynamic } from "@solidjs/web";
import { loopar } from "loopar";
import { useWorkspace } from "@workspace/workspace-context";
import { award } from "@context/permissions";
import { useCaptcha, CaptchaSlot } from "./captcha-widget";
import {
  Plus, Pencil, Trash2, RotateCcw, MessageSquare,
  Check, X, Clock, Send, Loader2, ChevronDown, ChevronUp,
  LogIn, CornerDownRight,
} from "@@tools/icons";
import { __ } from "@global/i18n";
import { formatDateTime } from "@global/format";

const HISTORY_DOC = "Document History";
const STATUS = Object.freeze({ ACTIVE: 1, PENDING: 4, APPROVED: 5, REJECTED: 6 });
// Feed items (audit events + root comments) fetched per page.
const PAGE_SIZE = 20;
// A feed item, as opposed to a row of its thread (a reply or a comment on an event).
const isFeedItem = (r?) => r.action !== "Commented" || (!r.parent && r.document !== HISTORY_DOC);

const ICON_BY_ACTION = {
  Created: Plus, Updated: Pencil, Deleted: Trash2, Restored: RotateCcw, Commented: MessageSquare,
};

function formatDate(value?) {
  return value ? formatDateTime(value, "medium") : "";
}

function initials(name = "") {
  return String(name).split(/\s+/).map(w => w[0]).filter(Boolean).join("").slice(0, 2).toUpperCase() || "?";
}

function parseDiff(raw?) {
  if (!raw) return null;
  try {
    const obj = typeof raw === "string" ? JSON.parse(raw) : raw;
    return obj && typeof obj === "object" ? Object.entries(obj) : null;
  } catch { return null; }
}

function preview(v?) {
  if (v === null || v === undefined || v === "") return "∅";
  const s = typeof v === "object" ? JSON.stringify(v) : String(v);
  return s.length > 50 ? `${s.slice(0, 50)}…` : s;
}

function Spinner() {
  return (
    <div class="flex items-center justify-center py-8 text-muted-foreground" aria-busy="true">
      <Loader2 class="h-5 w-5 animate-spin opacity-70" />
    </div>
  );
}

function Avatar(props: { name?: string; class?: string }) {
  return (
    <span class={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-500/80 text-xs font-medium text-white ${props.class || ""}`}>
      {initials(props.name)}
    </span>
  );
}

function SignInPrompt() {
  return (
    <div class="flex flex-col items-center gap-2 rounded-md border border-border bg-secondary/40 p-4 text-center">
      <p class="text-sm text-muted-foreground">{__("Sign in to join the conversation.")}</p>
      <a href="/auth/login" class="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-sm text-primary-foreground transition-opacity hover:opacity-90">
        <LogIn class="h-4 w-4" /> {__("Sign in")}
      </a>
    </div>
  );
}

type ComposerProps = {
  onSubmit: (text: string, identity: Record<string, any> | null) => Promise<boolean>;
  submitting: boolean;
  guestIdentity?: boolean;
  loggedInName?: string | null;
  compact?: boolean;
  autoFocus?: boolean;
  placeholder?: string;
  onCancel?: () => void;
};

function Composer(props: ComposerProps) {
  const [text, setText] = createSignal("", { ownedWrite: true });
  const [name, setName] = createSignal("", { ownedWrite: true });
  const [email, setEmail] = createSignal("", { ownedWrite: true });
  // Anti-bot check applies to guests only; logged-in users proved themselves
  // at login. With no captcha integration enabled, this is all a no-op.
  const ts = useCaptcha();
  const verificationMissing = () => props.guestIdentity && ts.required && !ts.token;
  const identityMissing = () => props.guestIdentity && (!name().trim() || !email().trim());

  const send = async () => {
    const value = text().trim();
    if (!value || props.submitting || identityMissing() || verificationMissing()) return;
    const identity = props.guestIdentity
      ? { guest_name: name().trim(), guest_email: email().trim(), captcha_token: ts.token }
      : null;
    const ok = await props.onSubmit(value, identity);
    if (ok) setText("");
    if (props.guestIdentity) ts.reset();
  };

  let area!: HTMLTextAreaElement;
  onSettled(() => { if (props.autoFocus) area?.focus(); });

  const inputCls = "w-full h-9 rounded-md border border-border bg-background px-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary";

  return (
    <div class="flex flex-col gap-2">
      <Show when={props.loggedInName && !props.compact}>
        <p class="text-xs text-muted-foreground">{__("Commenting as")} <span class="font-medium text-foreground">{props.loggedInName}</span></p>
      </Show>
      <Show when={props.guestIdentity}>
        <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <input class={inputCls} placeholder={__("Your name")} value={name()} onInput={(e) => setName(e.currentTarget.value)} disabled={props.submitting} />
          <input type="email" class={inputCls} placeholder={__("Your email")} value={email()} onInput={(e) => setEmail(e.currentTarget.value)} disabled={props.submitting} />
        </div>
      </Show>
      <textarea
        ref={area}
        class={`w-full resize-y rounded-md border border-border bg-background p-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary ${props.compact ? "min-h-14" : "min-h-20"}`}
        placeholder={props.placeholder ?? __("Write a comment…")}
        value={text()}
        onInput={(e) => setText(e.currentTarget.value)}
        disabled={props.submitting}
        onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) send(); }}
      />
      <Show when={props.guestIdentity}><CaptchaSlot captcha={ts} /></Show>
      <div class="flex justify-end gap-2">
        <Show when={props.onCancel}>
          <button type="button" onClick={() => props.onCancel()} disabled={props.submitting} class="h-8 rounded-md px-3 text-sm text-muted-foreground hover:text-foreground">{__("Cancel")}</button>
        </Show>
        <button
          type="button" onClick={send} disabled={props.submitting || !text().trim() || identityMissing() || verificationMissing()}
          class="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-sm text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Show when={props.submitting} fallback={<Send class="h-4 w-4" />}><Loader2 class="h-4 w-4 animate-spin" /></Show>
          {props.compact ? __("Reply") : __("Comment")}
        </button>
      </div>
    </div>
  );
}

function StatusBadge(props: { status: any }) {
  const s = () => Number(props.status);
  return (
    <>
      <Show when={s() === STATUS.PENDING}>
        <span class="inline-flex h-5 items-center gap-1 rounded-full bg-amber-500/15 px-1.5 text-[10px] text-amber-600 dark:text-amber-400"><Clock class="h-2.5 w-2.5" /> {__("Pending")}</span>
      </Show>
      <Show when={s() === STATUS.REJECTED}>
        <span class="inline-flex h-5 items-center gap-1 rounded-full bg-red-500/15 px-1.5 text-[10px] text-red-600">{__("Rejected")}</span>
      </Show>
    </>
  );
}

type FeedCtx = {
  childrenOf: (name: string) => any[];
  eventCommentsOf: (name: string) => any[];
  canComment: boolean;
  canModerate: boolean;
  activeKey: () => string | null;
  setActiveKey: (key: string | null) => void;
  onModerate: (node: any, status: number) => void;
  moderatingName: () => string | null;
  composer: () => { submit: (text: string, identity: any, opts?: Record<string, any>) => Promise<boolean>; submitting: boolean; guestIdentity: boolean; loggedInName: string | null };
};

function ReplyComposer(props: { ctx: FeedCtx; placeholder: string; opts: Record<string, any> }) {
  const c = () => props.ctx.composer();
  return (
    <div class="mt-2" style={{ "margin-left": "20px" }}>
      <Composer
        submitting={c().submitting}
        guestIdentity={c().guestIdentity}
        loggedInName={c().loggedInName}
        compact
        autoFocus
        placeholder={props.placeholder}
        onCancel={() => props.ctx.setActiveKey(null)}
        onSubmit={(text, identity) => c().submit(text, identity, props.opts)}
      />
    </div>
  );
}

/** A comment card + its (recursive) reply tree. */
function CommentNode(props: { node: any; ctx: FeedCtx; depth?: number }) {
  const node = props.node;
  const ctx = props.ctx;
  const depth = props.depth ?? 0;
  const key = `c:${node.name}`;
  const isPending = Number(node.status) === STATUS.PENDING;
  const indent = Math.min(depth, 5);

  return (
    <li class="mt-3" style={indent ? { "margin-left": `${indent * 20}px` } : undefined}>
      <div class="rounded-lg border border-border bg-card p-3">
        <div class="flex items-start gap-2">
          <Avatar name={node.user} />
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-sm font-medium">{node.user || "Guest"}</span>
              <span class="text-xs text-muted-foreground">{__("commented ·")} {formatDate(node.event_at)}</span>
              <StatusBadge status={node.status} />
            </div>
            <p class="mt-1 whitespace-pre-wrap break-words text-sm">{node.comment}</p>
            <div class="mt-2 flex items-center gap-3">
              <Show when={ctx.canComment}>
                <button type="button" onClick={() => ctx.setActiveKey(ctx.activeKey() === key ? null : key)} class="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
                  <CornerDownRight class="h-3 w-3" /> {__("Reply")}
                </button>
              </Show>
              <Show when={ctx.canModerate && isPending}>
                <button type="button" onClick={() => ctx.onModerate(node, STATUS.APPROVED)} disabled={ctx.moderatingName() === node.name} class="inline-flex items-center gap-1 text-xs text-emerald-600 hover:text-emerald-500 disabled:opacity-40">
                  <Show when={ctx.moderatingName() === node.name} fallback={<Check class="h-3 w-3" />}><Loader2 class="h-3 w-3 animate-spin" /></Show> {__("Approve")}
                </button>
                <button type="button" onClick={() => ctx.onModerate(node, STATUS.REJECTED)} disabled={ctx.moderatingName() === node.name} class="inline-flex items-center gap-1 text-xs text-red-600 hover:text-red-500 disabled:opacity-40">
                  <X class="h-3 w-3" /> {__("Reject")}
                </button>
              </Show>
            </div>
          </div>
        </div>
      </div>

      <Show when={ctx.activeKey() === key}>
        <ReplyComposer
          ctx={ctx}
          placeholder={`${__("Reply to")} ${node.user || __("comment")}…`}
          opts={{ parent: node.name, targetDocument: node.document, targetDocumentName: node.document_name }}
        />
      </Show>

      <ul>
        <For each={ctx.childrenOf(node.name)}>{(child) => <CommentNode node={child} ctx={ctx} depth={depth + 1} />}</For>
      </ul>
    </li>
  );
}

function AuditNode(props: { node: any; ctx: FeedCtx }) {
  const node = props.node;
  const ctx = props.ctx;
  const diff = parseDiff(node.diff);
  const key = `e:${node.name}`;
  const eventComments = () => ctx.eventCommentsOf(node.name);

  return (
    <li class="mt-3">
      <div class="flex items-start gap-2">
        <span class="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-secondary text-muted-foreground">
          <Dynamic component={ICON_BY_ACTION[node.action] || MessageSquare} class="h-3 w-3" />
        </span>
        <div class="min-w-0 flex-1">
          <p class="text-sm text-muted-foreground">
            <span class="font-medium text-foreground">{node.user || "System"}</span> {(node.action || "").toLowerCase()} · {formatDate(node.event_at)}
          </p>
          <Show when={diff && diff.length > 0}>
            <ul class="mt-0.5 space-y-0.5">
              <For each={diff}>{([field, change]: [string, any]) => (
                <li class="text-xs text-muted-foreground">
                  <span class="font-medium text-foreground">{field}</span>: <span class="line-through opacity-70">{preview(change?.before)}</span> → <span class="text-foreground">{preview(change?.after)}</span>
                </li>
              )}</For>
            </ul>
          </Show>
          <Show when={ctx.canComment}>
            <button type="button" onClick={() => ctx.setActiveKey(ctx.activeKey() === key ? null : key)} class="mt-1 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
              <MessageSquare class="h-3 w-3" /> {__("Comment")}
            </button>
          </Show>
        </div>
      </div>

      <Show when={ctx.activeKey() === key}>
        <ReplyComposer ctx={ctx} placeholder={__("Comment on this change…")} opts={{ parent: null, targetDocument: HISTORY_DOC, targetDocumentName: node.name }} />
      </Show>

      <Show when={eventComments().length > 0}>
        <ul style={{ "margin-left": "20px" }}>
          <For each={eventComments()}>{(c) => <CommentNode node={c} ctx={ctx} depth={1} />}</For>
        </ul>
      </Show>
    </li>
  );
}

type DocumentHistoryProps = {
  document: string;
  documentName: string;
  enableHistory?: boolean;
  enableComments?: boolean;
  requireLogin?: boolean;
  canModerate?: boolean;
  guestIdentity?: boolean;
  historyApi?: { action?: string };
  commentApi?: { action?: string };
  title?: string;
  collapsible?: boolean;
  defaultCollapsed?: boolean;
  emptyMessage?: string;
  class?: string;
};

/**
 * A record's feed: its audit events and comments (with replies and
 * moderation), newest first, paged. Loaded after mount; the server renders
 * its frame only.
 */
export default function DocumentHistory(props: DocumentHistoryProps) {
  const workspace = useWorkspace();
  const user = () => workspace.user;
  const loggedIn = () => !!user()?.name;
  const isWeb = () => workspace.workspace === "web";

  const enableHistory = () => !!props.enableHistory;
  const enableComments = () => !!props.enableComments;
  const commentsOnly = () => enableComments() && !enableHistory();
  // The desk feed is read with the record (`history` is granted with `view`,
  // auth/permission-aliases.ts); writing and moderating need their own grants.
  // Websites serve the public comments to anyone.
  const deskFeed = () => !isWeb() && !props.historyApi && !props.commentApi;
  const canRead = () => !deskFeed() || award(props.document, "view");
  const canComment = () => enableComments() && (!deskFeed() || award(props.document, "addComment"));
  const canModerate = () => (props.canModerate ?? enableHistory()) && !isWeb() && (!deskFeed() || award(props.document, "moderate"));
  const showSignIn = () => enableComments() && !loggedIn() && props.requireLogin;
  const guestIdentity = () => props.guestIdentity ?? (enableComments() && !loggedIn() && !props.requireLogin);
  // Desk: the whole feed (audit events + every comment; permission-gated).
  // Websites and comment-only records: the public, approved comments.
  const readAction = () => props.historyApi?.action ?? (enableHistory() && !isWeb() ? "history" : "comments");
  const writeAction = () => props.commentApi?.action ?? "addComment";
  const heading = () => props.title ?? (commentsOnly() ? __("Comments") : __("History"));

  const [rows, setRows] = createSignal<any[]>([], { ownedWrite: true });
  const [loading, setLoading] = createSignal(true, { ownedWrite: true });
  const [pagination, setPagination] = createSignal<Record<string, any>>({}, { ownedWrite: true });
  const [loadingMore, setLoadingMore] = createSignal(false, { ownedWrite: true });
  const [error, setError] = createSignal("", { ownedWrite: true });
  const [submitting, setSubmitting] = createSignal(false, { ownedWrite: true });
  const [notice, setNotice] = createSignal("", { ownedWrite: true });
  const [moderatingName, setModeratingName] = createSignal<string | null>(null, { ownedWrite: true });
  const [collapsed, setCollapsed] = createSignal(!!props.defaultCollapsed, { ownedWrite: true });
  const [activeKey, setActiveKey] = createSignal<string | null>(null, { ownedWrite: true });
  // The server refused the feed (the record isn't the user's): no panel.
  const [forbidden, setForbidden] = createSignal(false, { ownedWrite: true });
  // Feed items on screen, so a refresh after a write keeps the older pages.
  let loadedCount = 0;
  let current: any[] = [];
  const putRows = (next: any[]) => {
    current = next;
    loadedCount = next.filter(isFeedItem).length;
    setRows(next);
  };

  // RPC straight to the entity's controller (actionHistory /
  // publicActionComments on BaseController). `query` carries the page.
  const fetchPage = (query: Record<string, any> = {}) => loopar.call(props.document, readAction(), {
    query: { documentType: props.document, documentName: props.documentName, limit: PAGE_SIZE, ...query },
    freeze: false,
  });

  const failed = (e: any, fallback: string) => {
    if (Number(e?.code || e?.status) === 403) { setForbidden(true); return true; }
    console.error("DocumentHistory load error:", e);
    setError(e?.message || fallback);
    return false;
  };

  // (Re)load from the newest item. `keep` refetches as many items as are on
  // screen (after a comment or a moderation) instead of the first page only.
  const load = async ({ keep = false }: Record<string, any> = {}) => {
    if (!props.document || !props.documentName) return;
    if (!keep) setLoading(true);
    setError("");
    try {
      const res = await fetchPage(keep ? { limit: Math.max(PAGE_SIZE, loadedCount) } : {});
      putRows(Array.isArray(res?.rows) ? res.rows : []);
      setPagination(res?.pagination || {});
    } catch (e) {
      if (!failed(e, __("Could not load."))) {
        putRows([]);
        setPagination({});
      }
    } finally {
      setLoading(false);
    }
  };

  const loadMore = async () => {
    if (loadingMore() || !pagination()?.hasMore) return;
    setLoadingMore(true);
    setError("");
    try {
      const res = await fetchPage(pagination().next || {});
      const older = Array.isArray(res?.rows) ? res.rows : [];
      const seen = new Set(current.map((r) => r.name));
      putRows([...current, ...older.filter((r) => !seen.has(r.name))]);
      setPagination(res?.pagination || {});
    } catch (e) {
      failed(e, __("Could not load."));
    } finally {
      setLoadingMore(false);
    }
  };

  onSettled(() => { load(); });

  // Post a comment. `opts` targets a reply (parent) or an event (targetDocument).
  const submit = async (text: string, identity: Record<string, any> | null, opts: Record<string, any> = {}) => {
    setSubmitting(true);
    setNotice("");
    setError("");
    try {
      await loopar.call(props.document, writeAction(), {
        body: {
          documentType: props.document,
          documentName: opts.targetDocumentName || props.documentName,
          comment: text,
          ...(opts.parent ? { parent: opts.parent } : {}),
          ...(opts.targetDocument ? { document: opts.targetDocument } : {}),
          ...(identity || {}),
        },
        freeze: false,
      });
      setNotice(guestIdentity() ? __("Comment submitted — it will appear once approved.") : __("Comment submitted."));
      setActiveKey(null);
      await load({ keep: true });
      return true;
    } catch (e) {
      console.error("DocumentHistory comment error:", e);
      setError(e?.message || __("Could not post comment."));
      return false;
    } finally {
      setSubmitting(false);
    }
  };

  const onModerate = async (node: any, status: number) => {
    setModeratingName(node.name);
    try {
      await loopar.call(props.document, "moderate", { body: { name: node.name, status }, freeze: false });
      await load({ keep: true });
    } catch (e) {
      console.error("DocumentHistory moderate error:", e);
      setError(e?.message || __("Could not moderate."));
    } finally {
      setModeratingName(null);
    }
  };

  const tree = createMemo(() => {
    const all = rows();
    const audit = all.filter((r) => r.action !== "Commented");
    const comments = all.filter((r) => r.action === "Commented");
    const byTime = (a, b) => new Date(a.event_at || 0).getTime() - new Date(b.event_at || 0).getTime();
    const rootRecordComments = comments.filter((c) => !c.parent && c.document !== HISTORY_DOC);
    return {
      feed: [...audit, ...rootRecordComments].sort((a, b) => byTime(b, a)),
      childrenOf: (name: string) => comments.filter((c) => c.parent === name).sort(byTime),
      eventCommentsOf: (eventName: string) => comments
        .filter((c) => !c.parent && c.document === HISTORY_DOC && c.document_name === eventName)
        .sort(byTime),
    };
  });

  const composer = () => ({
    submit,
    submitting: submitting(),
    guestIdentity: guestIdentity(),
    loggedInName: loggedIn() ? user().name : null,
  });

  const ctx: FeedCtx = {
    childrenOf: (name) => tree().childrenOf(name),
    eventCommentsOf: (name) => tree().eventCommentsOf(name),
    get canComment() { return canComment(); },
    get canModerate() { return canModerate(); },
    activeKey,
    setActiveKey,
    onModerate,
    moderatingName,
    composer,
  };

  return (
    <Show when={enableHistory() || enableComments()}>
      <Show
        when={props.document && props.documentName}
        fallback={<div class="p-3 text-xs text-muted-foreground">{__("DocumentHistory needs")} <code>document</code> {__("and")} <code>documentName</code>.</div>}
      >
        {/* Nothing to show to whoever may not read the record's history. */}
        <Show when={canRead() && !forbidden()}>
          <div class={`rounded-lg border border-border bg-card ${props.class || ""}`}>
            <div class="flex items-center justify-between border-b border-border px-4 py-3">
              <h5 class="text-sm font-semibold">{heading()}</h5>
              <Show when={props.collapsible}>
                <button type="button" onClick={() => setCollapsed((c) => !c)} class="text-muted-foreground hover:text-foreground" aria-label={collapsed() ? __("Expand") : __("Collapse")}>
                  <Show when={collapsed()} fallback={<ChevronUp class="h-4 w-4" />}><ChevronDown class="h-4 w-4" /></Show>
                </button>
              </Show>
            </div>

            <Show when={!collapsed()}>
              <div class="p-4">
                <Show when={canComment()}>
                  <div class="mb-4">
                    <Show
                      when={!showSignIn()}
                      fallback={<SignInPrompt />}
                    >
                      <Composer
                        onSubmit={(text, identity) => submit(text, identity, {})}
                        submitting={submitting()}
                        guestIdentity={guestIdentity()}
                        loggedInName={loggedIn() ? user().name : null}
                      />
                    </Show>
                  </div>
                </Show>
                <Show when={notice()}><p class="mb-3 text-xs text-emerald-600 dark:text-emerald-400">{notice()}</p></Show>
                <Show when={error()}><p class="mb-3 text-xs text-destructive">{error()}</p></Show>

                <Show when={!loading()} fallback={<Spinner />}>
                  <Show
                    when={tree().feed.length > 0}
                    fallback={<p class="py-6 text-center text-sm text-muted-foreground">{props.emptyMessage ?? __("Nothing here yet.")}</p>}
                  >
                    <ul>
                      <For each={tree().feed}>{(node) => (
                        <Show when={node.action === "Commented"} fallback={<AuditNode node={node} ctx={ctx} />}>
                          <CommentNode node={node} ctx={ctx} depth={0} />
                        </Show>
                      )}</For>
                    </ul>
                  </Show>
                </Show>

                <Show when={!loading() && pagination()?.hasMore}>
                  <div class="mt-4 flex justify-center">
                    <button
                      type="button" onClick={loadMore} disabled={loadingMore()}
                      class="inline-flex h-8 items-center gap-1.5 rounded-md border border-border px-3 text-sm text-muted-foreground transition-colors hover:bg-secondary/60 hover:text-foreground disabled:opacity-50"
                    >
                      <Show when={loadingMore()} fallback={<ChevronDown class="h-4 w-4" />}><Loader2 class="h-4 w-4 animate-spin" /></Show>
                      {commentsOnly() ? __("Show older comments") : __("Show older activity")}
                    </button>
                  </div>
                </Show>
              </div>
            </Show>
          </div>
        </Show>
      </Show>
    </Show>
  );
}
