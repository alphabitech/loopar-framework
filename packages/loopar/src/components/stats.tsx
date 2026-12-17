import { createEffect, createSignal, For, Show } from "solid-js";
import { useDesigner } from "@context/designer-context";
import { cn } from "@cn/lib/utils";
import { parseLines, rootProps } from "./base/content-lines.ts";

const SAMPLE = "15+ | Years of experience\n300+ | Projects completed\n100% | Satisfaction guaranteed";
const NUMBER = /^(\D*?)(\d[\d,]*(?:\.\d+)?)(.*)$/;

/**
 * Counts a value like "300+" or "$1,200" up from zero when it scrolls into
 * view. The server (and anyone with reduced motion) gets the final value;
 * a stat already on screen at load is not animated, so nothing flickers.
 */
function CountUp(props: { value: string; animate: boolean }) {
  // The server and the first client render show the final value.
  const [shown, setShown] = createSignal(props.value, { ownedWrite: true });
  let el!: HTMLSpanElement;

  createEffect(
    () => [props.value, props.animate] as const,
    ([value, animate]) => {
      setShown(value);
      const match = String(value).match(NUMBER);
      if (!animate || !match || !el || typeof IntersectionObserver === "undefined") return;
      if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
      if (el.getBoundingClientRect().top < window.innerHeight) return;

      const [, prefix, raw, suffix] = match;
      const target = parseFloat(raw.replace(/,/g, ""));
      const decimals = (raw.split(".")[1] || "").length;
      const grouped = raw.includes(",");
      const format = (n: number) => prefix + (grouped
        ? n.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
        : n.toFixed(decimals)) + suffix;

      setShown(format(0));
      let frame: number;
      const observer = new IntersectionObserver(([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        const start = performance.now();
        const duration = 1500;
        const tick = (now: number) => {
          const t = Math.min(1, (now - start) / duration);
          const eased = 1 - Math.pow(1 - t, 3);
          setShown(t < 1 ? format(target * eased) : value);
          if (t < 1) frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
      }, { threshold: 0.4 });
      observer.observe(el);

      return () => { observer.disconnect(); cancelAnimationFrame(frame); };
    },
  );

  return <span ref={el} class="tabular-nums">{shown()}</span>;
}

const COLUMNS = { 2: "sm:grid-cols-2", 3: "sm:grid-cols-3", 4: "sm:grid-cols-2 lg:grid-cols-4" };

/** Key figures ("300+ projects"): one per line, `Value | Label`. */
export default function Stats(props?) {
  const designer = useDesigner();
  const data = (): Record<string, any> => props.data || {};
  const stats = () => parseLines(data().items || (designer.designing ? SAMPLE : ""), 2);
  const animate = () => !designer.designing && data().count_up !== 0 && data().count_up !== "0" && data().count_up !== false;
  const columns = () => COLUMNS[data().columns] || COLUMNS[Math.min(4, Math.max(2, stats().length))] || COLUMNS[3];

  return (
    <Show when={stats().length}>
      <div {...rootProps(props)}>
        <dl class={cn("grid gap-8 text-center", columns())}>
          <For each={stats()} keyed={false}>{(stat) => (
            <div class="flex flex-col-reverse gap-1">
              <dt class="text-sm text-muted-foreground md:text-base">{stat()[1]}</dt>
              <dd class="text-4xl font-bold tracking-tight text-primary md:text-5xl">
                <CountUp value={stat()[0]} animate={animate()} />
              </dd>
            </div>
          )}</For>
        </dl>
      </div>
    </Show>
  );
}

Stats.dontHaveMetaElements = ["text"];

Stats.metaFields = () => [
  {
    group: "custom",
    elements: {
      items: {
        element: TEXTAREA,
        data: { label: "Figures", description: "One per line: Value | Label (e.g. 300+ | Projects completed)", rows: 5 },
      },
      columns: {
        element: SELECT,
        data: { label: "Columns", options: [{ value: "", label: "Auto" }, { value: "2", label: "2" }, { value: "3", label: "3" }, { value: "4", label: "4" }] },
      },
      count_up: { element: SWITCH, data: { label: "Count Up Animation", default_value: 1 } },
    },
  },
];
