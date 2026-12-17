import { createEffect, createMemo, createSignal, For, Match, Show, Switch } from "solid-js";
import type { JSX } from "@solidjs/web";
import loopar from "loopar";
import { CalendarCheckIcon, CalendarOffIcon, ChevronLeftIcon, ChevronRightIcon, Loader2 } from "@@tools/icons";
import { Button } from "@cn/components/ui/button";
import { cn } from "@cn/lib/utils";
import { useDesigner } from "@context/designer-context";
import { useCaptcha, CaptchaSlot } from "./captcha-widget";
import { rootProps } from "./base/content-lines.ts";
import { addDays } from "@global/calendar";
import { __ } from "@global/i18n";

/**
 * Public booking: a visitor picks a duration, a day and a free time of a
 * Calendar's business hours and leaves their contact; the booking becomes an
 * Event of that calendar (`Calendar/booking`, `slots`, `book`). Times are the
 * business's own clock.
 */

const PAGE = 7;
const utc = (day?) => new Date(`${day}T00:00:00Z`);
const dayLabel = (day?, options?) => new Intl.DateTimeFormat(loopar.language || undefined, { timeZone: "UTC", ...options }).format(utc(day));
/** `HH:mm` in the visitor's own format (12 or 24 hours). */
const timeLabel = (time?) => new Intl.DateTimeFormat(loopar.language || undefined, { timeZone: "UTC", hour: "numeric", minute: "2-digit" }).format(new Date(`2000-01-01T${time}:00Z`));
const durationLabel = (minutes?) => (minutes % 60 === 0 ? __("{0} h", [minutes / 60]) : __("{0} min", [minutes]));

const field = "w-full rounded-md border bg-background px-3 py-2 text-sm";
const chip = (active: boolean) => cn(
  "rounded-md border px-3 py-1.5 text-sm transition-colors",
  active ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-muted"
);

function Step(props: { title: string; children?: JSX.Element }) {
  return (
    <div class="space-y-2">
      <p class="text-xs font-medium uppercase tracking-wide text-muted-foreground">{props.title}</p>
      {props.children}
    </div>
  );
}

type Config = { durations: number[]; today: string; last_day: string; days: number[]; time_zone: string };

export default function Booking(props?) {
  const data = (): Record<string, any> => props.data || {};
  const designer = useDesigner();
  const calendar = () => String(data().calendar || "").trim();

  const [config, setConfig] = createSignal<Config | null>(null, { ownedWrite: true });
  const [unavailable, setUnavailable] = createSignal(false, { ownedWrite: true });
  const [duration, setDuration] = createSignal<number | null>(null, { ownedWrite: true });
  const [offset, setOffset] = createSignal(0, { ownedWrite: true });
  const [day, setDay] = createSignal<string | null>(null, { ownedWrite: true });
  const [slots, setSlots] = createSignal<string[] | null>(null, { ownedWrite: true });
  const [time, setTime] = createSignal<string | null>(null, { ownedWrite: true });
  const [contact, setContact] = createSignal({ name: "", email: "", phone: "", notes: "" }, { ownedWrite: true });
  const [hp, setHp] = createSignal("", { ownedWrite: true });
  const [sending, setSending] = createSignal(false, { ownedWrite: true });
  const [error, setError] = createSignal<string | null>(null, { ownedWrite: true });
  const [booked, setBooked] = createSignal<{ day: string; time: string; duration: number } | null>(null, { ownedWrite: true });
  const captcha = useCaptcha();
  let request = 0;

  createEffect(
    () => [calendar(), !!designer.designing] as const,
    ([cal, designing]) => {
      if (designing || !cal) return;
      let alive = true;
      loopar.call("Calendar", "booking", { query: { calendar: cal }, freeze: false, notifyError: false })
        .then((r) => {
          if (!alive) return;
          if (!r?.booking) return setUnavailable(true);
          setConfig(r.booking);
          setDuration(r.booking.durations[0]);
        })
        .catch(() => alive && setUnavailable(true));
      return () => { alive = false; };
    },
  );

  // The days shown: a week at a time, from today to the last bookable day.
  const days = createMemo(() => {
    const c = config();
    if (!c) return [];
    return Array.from({ length: PAGE }, (_, i) => addDays(c.today, offset() + i)).filter((d) => d <= c.last_day);
  });
  const isOpen = (d: string) => config().days.includes(utc(d).getUTCDay());

  const loadSlots = (d: string, minutes: number) => {
    const id = ++request;
    loopar.call("Calendar", "slots", { query: { calendar: calendar(), date: d, duration: minutes }, freeze: false, notifyError: false })
      .then((r) => { if (id === request) setSlots(Array.isArray(r?.slots) ? r.slots : []); })
      .catch(() => { if (id === request) setSlots([]); });
  };

  createEffect(
    () => [config(), day(), duration()] as const,
    ([c, d, minutes]) => {
      if (!c || !d || !minutes) return;
      setSlots(null);
      setTime(null);
      loadSlots(d, minutes);
    },
  );

  const book = (e: SubmitEvent) => {
    e.preventDefault();
    if (sending() || !captcha.ready || !day() || !time()) return;
    setSending(true);
    setError(null);
    loopar.call("Calendar", "book", {
      body: { calendar: calendar(), date: day(), time: time(), duration: duration(), ...contact(), captcha_token: captcha.token, _hp: hp() },
      freeze: false,
      notifyError: false,
      success: () => { setSending(false); setBooked({ day: day(), time: time(), duration: duration() }); },
      error: (err?) => {
        setSending(false);
        captcha.reset();
        setError(err?.message || __("Something went wrong. Please try again."));
        // The time may be gone: show what is free now.
        setTime(null);
        loadSlots(day(), duration());
      },
    });
  };

  const setField = (key: string) => (e: Event) => { setContact({ ...contact(), [key]: (e.currentTarget as HTMLInputElement).value }); };

  const Shell = (p: { children?: JSX.Element }) => (
    <div {...rootProps(props)}>
      <div class="space-y-5 rounded-xl border bg-card p-6 text-card-foreground">
        <Show when={data().title || data().description}>
          <div>
            <Show when={data().title}>
              <h3 class="flex items-center gap-2 text-lg font-semibold">
                <CalendarCheckIcon class="size-5 text-primary" />
                {data().title}
              </h3>
            </Show>
            <Show when={data().description}><p class="mt-1 text-sm text-muted-foreground">{data().description}</p></Show>
          </div>
        </Show>
        {p.children}
      </div>
    </div>
  );

  return (
    <Switch>
      <Match when={designer.designing}>
        <Shell>
          <p class="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
            {calendar() ? __("Booking on the calendar {0}: visitors pick a free time here.", [calendar()]) : __("Choose the calendar visitors book on.")}
          </p>
        </Shell>
      </Match>
      <Match when={!calendar()}>{null}</Match>
      {/* The calendar doesn't take bookings (missing, booking off or disabled): say so instead of vanishing. */}
      <Match when={unavailable()}>
        <Shell>
          <div class="flex flex-col items-center gap-2 py-6 text-center text-sm text-muted-foreground">
            <CalendarOffIcon class="size-8 opacity-60" />
            <span class="font-medium text-foreground">{__("Online booking is not available right now.")}</span>
            <span>{__("Please contact us to schedule an appointment.")}</span>
          </div>
        </Shell>
      </Match>
      <Match when={!config()}>
        <Shell><div class="flex justify-center py-6"><Loader2 class="size-5 animate-spin text-muted-foreground" /></div></Shell>
      </Match>
      <Match when={booked()}>
        {(b) => (
          <Shell>
            <div class="py-4 text-center">
              <CalendarCheckIcon class="mx-auto mb-3 size-10 text-primary" />
              <p class="text-lg font-semibold">{data().success_message || __("Your booking is confirmed.")}</p>
              <p class="mt-1 text-sm text-muted-foreground">
                {dayLabel(b().day, { weekday: "long", month: "long", day: "numeric" })} · {timeLabel(b().time)} · {durationLabel(b().duration)}
              </p>
            </div>
          </Shell>
        )}
      </Match>
      <Match when={true}>
        <Shell>
          <form onSubmit={book} class="space-y-5">
            <Show when={config().durations.length > 1}>
              <Step title={__("Duration")}>
                <div class="flex flex-wrap gap-2">
                  <For each={config().durations}>{(d) => (
                    <button type="button" class={chip(d === duration())} onClick={() => setDuration(d)}>{durationLabel(d)}</button>
                  )}</For>
                </div>
              </Step>
            </Show>

            <Step title={__("Day")}>
              <div class="flex items-center gap-1">
                <Button type="button" variant="ghost" size="icon" class="size-8 shrink-0" disabled={offset() === 0} onClick={() => setOffset((o) => Math.max(0, o - PAGE))} title={__("Previous")}>
                  <ChevronLeftIcon class="size-4" />
                </Button>
                <div class="grid flex-1 grid-cols-7 gap-1">
                  <For each={days()}>{(d) => (
                    <button
                      type="button"
                      disabled={!isOpen(d)}
                      onClick={() => setDay(d)}
                      class={cn(chip(d === day()), "flex flex-col items-center px-1 py-1.5 disabled:cursor-not-allowed disabled:opacity-40")}
                    >
                      <span class="text-[11px] uppercase">{dayLabel(d, { weekday: "short" })}</span>
                      <span class="text-base font-semibold leading-tight">{Number(d.slice(8))}</span>
                      <span class="text-[11px]">{dayLabel(d, { month: "short" })}</span>
                    </button>
                  )}</For>
                </div>
                <Button type="button" variant="ghost" size="icon" class="size-8 shrink-0" disabled={addDays(config().today, offset() + PAGE) > config().last_day} onClick={() => setOffset((o) => o + PAGE)} title={__("Next")}>
                  <ChevronRightIcon class="size-4" />
                </Button>
              </div>
            </Step>

            <Show when={day()}>
              <Step title={__("Time")}>
                <Switch>
                  <Match when={slots() === null}><Loader2 class="size-5 animate-spin text-muted-foreground" /></Match>
                  <Match when={slots().length === 0}><p class="text-sm text-muted-foreground">{__("No free times that day. Try another one.")}</p></Match>
                  <Match when={true}>
                    <div class="flex flex-wrap gap-2">
                      <For each={slots()}>{(s) => <button type="button" class={chip(s === time())} onClick={() => setTime(s)}>{timeLabel(s)}</button>}</For>
                    </div>
                  </Match>
                </Switch>
                <p class="text-xs text-muted-foreground">{__("Times are in {0}.", [String(config().time_zone).replace(/_/g, " ")])}</p>
              </Step>
            </Show>

            <Show when={time()}>
              <Step title={__("Your details")}>
                <div class="grid gap-2 sm:grid-cols-2">
                  <input class={field} required maxlength={120} placeholder={__("Name")} value={contact().name} onInput={setField("name")} />
                  <input class={field} required type="email" maxlength={190} placeholder={__("Email")} value={contact().email} onInput={setField("email")} />
                  <input class={field} type="tel" maxlength={40} placeholder={__("Phone")} value={contact().phone} onInput={setField("phone")} />
                  <textarea class={cn(field, "sm:col-span-2")} rows={3} maxlength={2000} placeholder={__("Anything we should know?")} value={contact().notes} onInput={setField("notes")} />
                </div>
                {/* Honeypot — invisible to people, bait for bots */}
                <div aria-hidden="true" style={{ position: "absolute", left: "-9999px", width: "1px", height: "1px", overflow: "hidden" }}>
                  <input type="text" name="website" tabindex={-1} autocomplete="off" value={hp()} onInput={(e) => setHp(e.currentTarget.value)} />
                </div>
                <CaptchaSlot captcha={captcha} />
                <Show when={error()}><p class="text-sm text-destructive">{String(error())}</p></Show>
                <Button type="submit" disabled={sending() || !captcha.ready}>
                  {sending() ? __("Booking…") : (data().button_text || __("Book"))}
                </Button>
              </Step>
            </Show>
          </form>
        </Shell>
      </Match>
    </Switch>
  );
}

Booking.metaFields = () => [
  {
    group: "General",
    elements: {
      calendar: {
        element: CONNECTION,
        data: { label: "Calendar", description: "Calendar visitors book on. Turn on \"Public booking\" in it and set its hours.", options: "Calendar" },
      },
    },
  },
  {
    group: "content",
    elements: {
      title: { element: INPUT, data: { label: "Title", default: "Book a time" } },
      description: { element: TEXTAREA, data: { label: "Description" } },
      button_text: { element: INPUT, data: { label: "Button text", default: "Book" } },
      success_message: { element: INPUT, data: { label: "Success message", default: "Your booking is confirmed." } },
    },
  },
];
