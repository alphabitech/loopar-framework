import { Show, untrack } from "solid-js";
import { cn } from "@cn/lib/utils";
import { useDeskElement } from "@loopar/components/desk/use-desk-element";
import { __, currentLanguage } from "@global/i18n";

const greetingFor = (hour?) =>
  hour < 5 ? "Good evening" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

/**
 * Desk page element: "Good evening, Alfredo" + company and today's date. The
 * time of day is the viewer's own clock; name and company come from the
 * server (core/document/desk-home.ts).
 */
export default function DeskGreeting(props?) {
  const data = () => props.data || {};
  const el = useDeskElement(untrack(() => props.node));

  const now = new Date();
  const name = () => (el.designing ? "Alfredo" : el.data?.name);
  const company = () => (el.designing ? "My Company" : el.data?.company);
  let today = "";
  try {
    today = now.toLocaleDateString(currentLanguage() || undefined, { weekday: "long", month: "long", day: "numeric" });
  } catch {
    today = now.toDateString();
  }

  return (
    <Show when={!el.data?.denied}>
      <header class={cn("w-full", props.class, "space-y-1")}>
        <h1 class={cn("text-2xl font-semibold tracking-tight", el.loading && !el.designing && "opacity-0")}>
          {__(data().label || greetingFor(now.getHours()))}{name() ? `, ${name()}` : ""}
        </h1>
        <p class="text-sm text-muted-foreground">{[company(), today].filter(Boolean).join(" · ")}</p>
      </header>
    </Show>
  );
}

DeskGreeting.dontHaveMetaElements = ["name", "text"];

DeskGreeting.metaFields = () => [
  {
    group: "content",
    elements: {
      label: { element: INPUT, data: { label: "Greeting", description: "Empty = by time of day (Good morning…)." } },
    },
  },
];
