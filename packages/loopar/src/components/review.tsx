import { createSignal, For, Show } from "solid-js";
import { withRoot } from "./base/with-root.tsx";
import { loopar, useRealtime } from "loopar";
import { useDocument } from "@loopar/document";
import { useDesigner } from "@context/designer-context";
import { useCaptcha, CaptchaSlot } from "./captcha-widget";
import { __ } from "@global/i18n";
import { formatDate } from "@global/format";

function getInitials(name = "") {
  return name.split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase();
}

function getStoredVote(reviewId?) {
  try { return localStorage.getItem(`review_vote_${reviewId}`); } catch { return null; }
}

function storeVote(reviewId?, type?) {
  try { localStorage.setItem(`review_vote_${reviewId}`, type); } catch {}
}

function Stars(props: { count?: number; interactive?: boolean; onChange?: (v: number) => void }) {
  const [hovered, setHovered] = createSignal(0, { ownedWrite: true });
  const lit = () => (props.interactive ? hovered() || props.count || 0 : props.count || 0);
  return (
    <div class="flex gap-0.5">
      <For each={[1, 2, 3, 4, 5]}>{(v) => (
        <span
          class={`select-none text-base leading-none transition-colors ${v <= lit() ? "text-amber-500" : "text-muted-foreground opacity-30"} ${props.interactive ? "cursor-pointer" : ""}`}
          onMouseEnter={() => props.interactive && setHovered(v)}
          onMouseLeave={() => props.interactive && setHovered(0)}
          onClick={() => props.interactive && props.onChange?.(v)}
        >★</span>
      )}</For>
    </div>
  );
}

function Avatar(props: { name?: string }) {
  return (
    <div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-medium text-secondary-foreground">
      {getInitials(props.name)}
    </div>
  );
}

function VoteButtons(props: { review: any; entity: string }) {
  // Read after mount (localStorage): the server and the hydration render agree.
  const [voted, setVoted] = createSignal<string | null>(null, { ownedWrite: true });
  const [helpful, setHelpful] = createSignal(Number(props.review.helpful) || 0, { ownedWrite: true });
  const [notHelpful, setNotHelpful] = createSignal(Number(props.review.not_helpful) || 0, { ownedWrite: true });
  const [loading, setLoading] = createSignal(false, { ownedWrite: true });
  if (typeof window !== "undefined") queueMicrotask(() => setVoted(getStoredVote(props.review.name)));

  const handleVote = async (type: string) => {
    if (voted() || loading()) return;
    setLoading(true);
    try {
      await loopar.call(props.entity, "voteReview", { body: { review_id: props.review.name, vote: type } });
      if (type === "helpful") setHelpful((n) => n + 1);
      else setNotHelpful((n) => n + 1);
      storeVote(props.review.name, type);
      setVoted(type);
    } catch (e) {
      console.error("Vote error:", e);
    } finally {
      setLoading(false);
    }
  };

  const btnClass = (type: string) =>
    `flex items-center gap-1 text-xs px-2 py-1 rounded-md transition-colors ${
      voted() === type
        ? "bg-primary text-primary-foreground"
        : voted() || loading()
        ? "opacity-40 cursor-not-allowed bg-secondary text-secondary-foreground"
        : "bg-secondary text-secondary-foreground hover:bg-primary hover:text-primary-foreground"
    }`;

  return (
    <div class="mt-2 flex items-center gap-3 border-t pt-2">
      <span class="text-xs text-muted-foreground">{__("Helpful?")}</span>
      <button class={btnClass("helpful")} onClick={() => handleVote("helpful")} disabled={!!voted() || loading()}>👍 {helpful()}</button>
      <button class={btnClass("not_helpful")} onClick={() => handleVote("not_helpful")} disabled={!!voted() || loading()}>👎 {notHelpful()}</button>
    </div>
  );
}

function ReviewCard(props: { review: any; entity: string }) {
  return (
    <div class="flex flex-col gap-2 rounded-xl border bg-card p-4 text-card-foreground">
      <div class="flex items-center gap-2">
        <Avatar name={props.review.author_name} />
        <div>
          <p class="text-sm font-medium leading-tight">{props.review.author_name}</p>
          <p class="text-xs text-muted-foreground">{props.review.city}</p>
        </div>
      </div>
      <Stars count={props.review.rating} />
      <p class="text-sm leading-relaxed text-muted-foreground">{props.review.comment}</p>
      <p class="text-xs text-muted-foreground opacity-60">{formatDate(props.review.creation, { month: "long", year: "numeric" })}</p>
      <VoteButtons review={props.review} entity={props.entity} />
    </div>
  );
}

function ReviewForm(props: { requireCity?: boolean; requireRating?: boolean; entity: string }) {
  const [name, setName] = createSignal("", { ownedWrite: true });
  const [rating, setRating] = createSignal(0, { ownedWrite: true });
  const [comment, setComment] = createSignal("", { ownedWrite: true });
  const [loading, setLoading] = createSignal(false, { ownedWrite: true });
  const [success, setSuccess] = createSignal(false, { ownedWrite: true });
  const [error, setError] = createSignal("", { ownedWrite: true });
  const document = useDocument();
  const ts = useCaptcha();

  const handleSubmit = async () => {
    if (!name().trim()) return setError("Please enter your name.");
    if (props.requireRating && rating() === 0) return setError("Please select a rating.");
    if (!comment().trim()) return setError("Please write your review.");
    if (!ts.ready) return setError("Please complete the verification.");

    setError("");
    setLoading(true);
    try {
      await loopar.call(document.Document.Entity.name, "addReview", {
        body: { author_name: name().trim(), rating: rating(), comment: comment().trim(), captcha_token: ts.token },
      });
      setSuccess(true);
    } catch (e) {
      setError(e?.message || "Something went wrong. Please try again.");
    } finally {
      setLoading(false);
      ts.reset();
    }
  };

  const field = "bg-secondary text-secondary-foreground rounded-lg px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-primary";

  return (
    <Show
      when={!success()}
      fallback={
        <div class="rounded-xl bg-secondary p-5 text-center text-sm leading-relaxed text-secondary-foreground">
          {__("Thank you,")} <strong>{name()}</strong>{__("! Your review has been submitted and will appear once approved.")}
        </div>
      }
    >
      <div class="flex flex-col gap-4 rounded-xl border bg-card p-5 text-card-foreground">
        <div>
          <p class="mb-2 text-sm font-medium">
            {__("Your rating")} <Show when={props.requireRating}><span class="text-destructive">*</span></Show>
          </p>
          <Stars count={rating()} interactive onChange={setRating} />
        </div>

        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div class="flex flex-col gap-1">
            <label class="text-xs text-muted-foreground">{__("Full name *")}</label>
            <input class={field} placeholder={__("Your name")} value={name()} onInput={(e) => setName(e.currentTarget.value)} />
          </div>
        </div>

        <div class="flex flex-col gap-1">
          <label class="text-xs text-muted-foreground">{__("Your review *")}</label>
          <textarea
            class={`${field} h-24 resize-none`}
            placeholder={__("Tell us about your experience...")}
            value={comment()}
            onInput={(e) => setComment(e.currentTarget.value)}
          />
        </div>

        <Show when={error()}><p class="text-xs text-destructive">{error()}</p></Show>

        <CaptchaSlot captcha={ts} />

        <button
          class="self-start rounded-lg bg-primary px-5 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
          onClick={handleSubmit}
          disabled={loading() || !ts.ready}
        >
          {loading() ? "Submitting..." : "Submit review"}
        </button>
      </div>
    </Show>
  );
}

/** Reviews of the page's entity (approved ones, live), their average, and a form to leave one. */
function MetaReview(props: { data?: Record<string, any> }) {
  const data = (): Record<string, any> => props.data || {};
  const pageSize = () => Number(data().page_size) || 6;
  const [reviews, setReviews] = createSignal<any[]>(data().reviews || [], { ownedWrite: true });
  const [visible, setVisible] = createSignal(pageSize(), { ownedWrite: true });
  const document = useDocument();
  const designer = useDesigner();
  const entity = () => document.entityMenu;

  const displayed = () => reviews().slice(0, visible());
  const hasMore = () => visible() < reviews().length;
  const avg = () => (reviews().length
    ? (reviews().reduce((s, r) => s + Number(r.rating), 0) / reviews().length).toFixed(1)
    : null);

  useRealtime(`Review.changed`, async () => {
    setReviews(await loopar.call(entity(), "getReviews"));
  });

  return (
    <section class="w-full px-4 py-12">
      <div class="mx-auto flex max-w-4xl flex-col gap-8">
        <div class="text-center">
          <h2 class="text-2xl font-medium">{data().title ?? "Review"}</h2>
          <p class="mt-1 text-sm text-muted-foreground">{data().description ?? "Review"}</p>
        </div>

        <Show when={data().show_avg && avg()}>
          <div class="flex items-center gap-5 rounded-xl bg-secondary px-6 py-4 text-secondary-foreground">
            <span class="text-4xl font-medium leading-none">{avg()}</span>
            <div class="flex flex-col gap-1">
              <Stars count={Math.round(parseFloat(avg()))} />
              <span class="text-xs text-muted-foreground">
                {reviews().length === 1 ? __("Based on 1 review") : __("Based on {0} reviews", [reviews().length])}
              </span>
            </div>
          </div>
        </Show>

        <Show
          when={reviews().length}
          fallback={<div class="py-8 text-center text-sm text-muted-foreground">{__("No reviews yet. Be the first to leave one!")}</div>}
        >
          <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <For each={displayed()}>{(r) => <ReviewCard review={r} entity={entity()} />}</For>
          </div>

          <Show when={hasMore()}>
            <div class="flex justify-center">
              <button
                onClick={() => setVisible((v) => v + pageSize())}
                class="rounded-lg bg-secondary px-6 py-2.5 text-sm font-medium text-secondary-foreground transition-opacity hover:opacity-80"
              >
                {__("Load more reviews")}
              </button>
            </div>
          </Show>

          <Show when={!hasMore() && reviews().length > pageSize()}>
            <p class="text-center text-xs text-muted-foreground">{__("All {0} reviews loaded", [reviews().length])}</p>
          </Show>
        </Show>

        <Show when={data().show_form}>
          <div class="border-t" />
          <div class="flex flex-col gap-3">
            <h3 class="text-lg font-medium">{__("Leave a review")}</h3>
            <p class="-mt-2 text-sm text-muted-foreground">{data().message}</p>
            <Show when={!designer.designerMode}>
              <ReviewForm entity={entity()} requireCity={data().require_city} requireRating={data().require_rating} />
            </Show>
          </div>
        </Show>
      </div>
    </section>
  );
}

MetaReview.metaFields = () => {
  return [
    {
      group: "custom",
      elements: {
        show_avg: { element: SWITCH },
        show_form: { element: SWITCH },
        require_city: { element: SWITCH },
        require_rating: { element: SWITCH },
        page_size: { element: INPUT, data: {format: "int"} },
        title: {element: TEXTAREA},
        description: {element: TEXTAREA},
        message: {element: TEXTAREA},
      }
    },
  ];
};

export default withRoot(MetaReview);
