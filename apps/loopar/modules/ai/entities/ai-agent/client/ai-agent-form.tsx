import { useEffect, useState } from "react";
import loopar from "loopar";
import { MessageSquareIcon } from "lucide-react";
import { useForm, FormLayout } from "@loopar/form";
import { useFormValues } from "@form-context";
import { askAgent } from "@loopar/components/assistant/assistant-store";
import { Checkbox } from "@cn/components/ui/checkbox";
import { cn } from "@cn/lib/utils";
import { __ } from "@global/i18n";
import type definition from "../ai-agent.def.ts";

/** What ai/agent-options.ts gives. */
interface TopicOption { name: string; title: string; when: string; from: string | null; own: boolean; named: boolean; size: number; parts: { name: string; title: string }[] }
interface AgentOption { key: string; title: string; description: string; kind: Kind; instructions: string; skills: string[] | null; always: boolean }
type Kind = "help" | "build";
interface Options { topics: Record<Kind, TopicOption[]>; agents: AgentOption[]; roles: string[] }

const SITE = "site:*";
const listOf = (json: unknown): string[] => { try { const v = JSON.parse(String(json || "[]")); return Array.isArray(v) ? v.map(String) : []; } catch { return []; } };
const isOn = (v: unknown) => [1, "1", true, "true"].includes(v as any);

let asked: Promise<Options> | null = null;
function useOptions() {
  const [options, setOptions] = useState<Options | null>(null);
  useEffect(() => {
    let alive = true;
    asked ??= loopar.call("AI Agent", "options", { freeze: false }).finally(() => { setTimeout(() => { asked = null; }, 2000); });
    asked!.then((o) => { if (alive) setOptions(o); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  return options;
}

/** The form's values, drawn again as they change: the ones chosen here have no field of their own on the form. */
function useValues() {
  const { setValue } = useForm<typeof definition>();
  const values = (useFormValues() || {}) as Record<string, any>;
  return { getValue: (name: string) => values[name], setValue };
}

const box = "rounded-lg border border-border p-3";
const Row = ({ checked, onChange, title, hint, aside, inset }: { checked: boolean; onChange: (on: boolean) => void; title: string; hint?: string; aside?: string; inset?: boolean }) => (
  <label className={cn("flex cursor-pointer items-start gap-2.5 py-1 text-sm", inset && "ml-6")}>
    <Checkbox className="mt-0.5" checked={checked} onCheckedChange={(v) => onChange(v === true)} />
    <span className="min-w-0 flex-1"><span className={cn(!inset && "font-medium")}>{title}</span>{hint && <span className="block text-xs text-muted-foreground">{hint}</span>}</span>
    {aside && <span className="shrink-0 text-xs text-muted-foreground">{aside}</span>}
  </label>
);

/** Another agent, or one of an app as this site wants it. */
function Base() {
  const { getValue, setValue } = useValues();
  const options = useOptions();
  const based = String(getValue("based_on") || "");
  const kind = (getValue("kind") || "help") as Kind;
  const base = options?.agents.find((a) => a.key === based);
  const field = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm";
  const choose = (key: string) => {
    const next = options?.agents.find((a) => a.key === key);
    setValue("based_on", key || null);
    setValue("skills", "[]");
    if (!next) return;
    setValue("kind", next.kind);
    setValue("all_skills", 1);
    if (next.always) { setValue("roles", "[]"); setValue("disabled", 0); }
    if (!getValue("name")) setValue("name", next.title);
  };
  return (
    <div className="grid gap-4 py-2 md:grid-cols-2">
      <label className="space-y-1.5 text-sm">
        <span className="font-medium">{__("Based on")}</span>
        <select className={field} value={based} onChange={(e) => choose(e.target.value)}>
          <option value="">{__("None: a new agent")}</option>
          {based && !base && options && <option value={based}>{based}</option>}
          {options?.agents.map((a) => <option key={a.key} value={a.key}>{`${a.title} (${a.kind === "build" ? __("Build") : __("Reports and help")})`}</option>)}
        </select>
        <span className="block text-xs text-muted-foreground">{base ? __("It takes its place, with what the app says of it and what you add here.") : __("Or adjust one that comes with an app: it keeps improving with it.")}</span>
      </label>
      {!based && (
        <label className="space-y-1.5 text-sm">
          <span className="font-medium">{__("Where")}</span>
          <select className={field} value={kind} onChange={(e) => { setValue("kind", e.target.value as Kind); setValue("skills", "[]"); setValue("all_skills", 1); }}>
            <option value="help">{__("Reports and help")}</option>
            <option value="build">{__("Build")}</option>
          </select>
          <span className="block text-xs text-muted-foreground">{kind === "build" ? __("It changes the application: only who may write its code has it.") : __("For the people who use the application.")}</span>
        </label>
      )}
      {base?.instructions && (
        <details className="text-sm md:col-span-2">
          <summary className="cursor-pointer text-muted-foreground">{__("What the app already tells it")}</summary>
          <p className="mt-2 whitespace-pre-wrap rounded-md bg-muted p-3 text-xs">{base.instructions}</p>
        </details>
      )}
    </div>
  );
}

/** What it may use, and who may use it. */
function Abilities() {
  const { getValue, setValue } = useValues();
  const options = useOptions();
  if (!options) return <p className="py-4 text-sm text-muted-foreground">{__("Loading…")}</p>;
  const kind = (getValue("kind") || "help") as Kind;
  const base = options.agents.find((a) => a.key === getValue("based_on"));
  const all = getValue("all_skills") == null || isOn(getValue("all_skills"));
  const skills = listOf(getValue("skills"));
  const roles = listOf(getValue("roles"));
  const topics = options.topics[kind] || [];
  const has = (t: TopicOption) => skills.includes(t.name) || (t.own && !t.named && skills.includes(SITE));
  const does = (t: TopicOption, part: string) => skills.includes(`${t.name}/*`) || skills.includes(`${t.name}/${part}`);
  const save = (next: Iterable<string>) => setValue("skills", JSON.stringify([...new Set(next)]));

  /** What it has now, written one by one: `/*` can't lose only one. */
  const spelled = (from: string[]) => from.flatMap((s) => { const t = topics.find((x) => s === `${x.name}/*`); return t ? t.parts.map((p) => `${t.name}/${p.name}`) : [s]; });
  const setTopic = (t: TopicOption, on: boolean) => {
    const rest = spelled(skills).filter((s) => s !== t.name && !t.parts.some((p) => s === `${t.name}/${p.name}`));
    save(on ? [...rest, t.name, ...t.parts.map((p) => `${t.name}/${p.name}`)] : rest);
  };
  const setPart = (t: TopicOption, part: string, on: boolean) => {
    const rest = spelled(skills).filter((s) => s !== `${t.name}/${part}`);
    save(on ? [...rest, t.name, `${t.name}/${part}`] : rest);
  };
  const setAll = (on: boolean) => {
    setValue("all_skills", on ? 1 : 0);
    // From what it had, to take from there.
    if (!on && !skills.length) save(spelled(base?.skills ?? [...topics.filter((t) => !t.named && !t.own).flatMap((t) => [t.name, `${t.name}/*`]), SITE]));
  };
  const about = (n: number) => __("~{0} tokens when needed", [Math.max(10, Math.round(n / 40) * 10)]);
  const [ours, theirs] = [topics.filter((t) => t.own), topics.filter((t) => !t.own)];
  return (
    <div className="space-y-4 py-2">
      <section className={box}>
        <h3 className="pb-1 text-sm font-semibold">{__("What it knows and can prepare")}</h3>
        <Row checked={all} onChange={setAll} title={base?.skills ? __("What the app gives it") : __("Everything, also what is added later")} hint={__("Never more than the person who asks: their permissions are always looked at, and what is prepared needs their button.")} />
        {!all && (
          <div className="mt-1 divide-y divide-border border-t border-border">
            {theirs.map((t) => (
              <div key={t.name} className="py-1.5">
                <Row checked={has(t)} onChange={(on) => setTopic(t, on)} title={t.title} hint={t.when} aside={t.size ? about(t.size) : undefined} />
                {(t.parts.length > 1 || (t.parts.length === 1 && t.parts[0].title !== t.title)) && t.parts.map((p) => <Row key={p.name} inset checked={has(t) && does(t, p.name)} onChange={(on) => setPart(t, p.name, on)} title={p.title} />)}
              </div>
            ))}
            <div className="py-1.5">
              <Row checked={skills.includes(SITE)} onChange={(on) => save(on ? [...skills, SITE] : skills.filter((s) => s !== SITE))} title={__("What this site writes in AI Topic, also later")} />
              {ours.filter((t) => t.named || !skills.includes(SITE)).map((t) => <Row key={t.name} inset checked={has(t)} onChange={(on) => setTopic(t, on)} title={t.title} hint={t.when} />)}
            </div>
          </div>
        )}
      </section>
      {base?.always ? <p className="text-xs text-muted-foreground">{__("This one answers when nobody chooses, so it is always offered and to everybody.")}</p> : (
        <section className={box}>
          <h3 className="pb-1 text-sm font-semibold">{__("Who can choose it")}</h3>
          <p className="pb-1 text-xs text-muted-foreground">{roles.length ? __("Only who has one of these roles, or one that includes it.") : __("Everybody who uses the assistant. Choose roles to keep it for them.")}</p>
          <div className="grid gap-x-4 sm:grid-cols-2 lg:grid-cols-3">
            {[...new Set([...options.roles, ...roles])].map((r) => <Row key={r} inset={false} checked={roles.includes(r)} onChange={(on) => setValue("roles", JSON.stringify(on ? [...roles, r] : roles.filter((x) => x !== r)))} title={__(r)} />)}
          </div>
        </section>
      )}
    </div>
  );
}

const SLOTS = { base: Base, abilities: Abilities };

export default function AIAgentForm() {
  const { getValue } = useValues();
  const name = getValue("name");
  const saved = !!name && /\/update\/?$/i.test(typeof window === "undefined" ? "" : window.location.pathname);
  const actions: Record<string, any> = {};
  if (saved && !isOn(getValue("disabled"))) {
    actions.ask = { label: __("Try it"), icon: MessageSquareIcon, onClick: (e?) => { e?.preventDefault?.(); askAgent((getValue("kind") || "help") as Kind, String(getValue("based_on") || `site:${name}`)); } };
  }
  return <FormLayout actions={actions} slots={SLOTS} />;
}
