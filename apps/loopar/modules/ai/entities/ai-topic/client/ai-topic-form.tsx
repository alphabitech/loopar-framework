import { useEffect, useState } from "react";
import loopar from "loopar";
import { useForm, FormLayout } from "@loopar/form";
import { useFormValues } from "@form-context";
import { __ } from "@global/i18n";
import type definition from "../ai-topic.def.ts";

interface TopicOption { name: string; title: string; when: string; kind: "help" | "build" }

/** By itself, or what this site adds to one of an app. */
function Completes() {
  const { setValue } = useForm<typeof definition>();
  // What is chosen here has no field of its own on the form.
  const values = (useFormValues() || {}) as Record<string, any>;
  const [topics, setTopics] = useState<TopicOption[] | null>(null);
  useEffect(() => { loopar.call("AI Topic", "options", { freeze: false }).then((r) => setTopics(r.topics)).catch(() => {}); }, []);
  const to = String(values.adds_to || "");
  const topic = topics?.find((t) => t.name === to);
  const choose = (name: string) => {
    setValue("adds_to", name || null);
    const next = topics?.find((t) => t.name === name);
    if (next) { setValue("used_in", next.kind); setValue("only_named", 0); }
  };
  return (
    <label className="block space-y-1.5 pb-3 text-sm">
      <span className="font-medium">{__("Completes")}</span>
      <select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={to} onChange={(e) => choose(e.target.value)}>
        <option value="">{__("Nothing: it is a topic by itself")}</option>
        {to && !topic && topics && <option value={to}>{to}</option>}
        {topics?.map((t) => <option key={`${t.kind}/${t.name}`} value={t.name}>{t.title}</option>)}
      </select>
      <span className="block text-xs text-muted-foreground">{topic ? __("It is told together with that one, as how this site does it.") : __("Or how this site does something an app already explains.")}</span>
    </label>
  );
}

const SLOTS = { completes: Completes };

export default function AITopicForm() {
  return <FormLayout slots={SLOTS} />;
}
