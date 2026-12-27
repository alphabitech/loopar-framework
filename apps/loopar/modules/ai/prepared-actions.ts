/**
 * What the assistant prepares for a person to do with a button: the actions of
 * the installed apps (core/document/assistant-actions.ts), like a quote to
 * send. The model says what was asked, in the person's words, and is told
 * nothing back: the records those words name, the prices and what the person
 * corrects in the card stay between Loopar and them.
 */
import { createHash } from "node:crypto";
import { loopar, __ } from "loopar";
import { assistantActions } from "loopar/core/document/assistant-actions";
import type { ActionButton, ActionCard, AssistantAction, Choices, Done, OpenRecord } from "loopar/core/document/assistant-actions";
import { cut, plain, tool } from "./chat-loop.ts";
import type { Attached } from "./attachments.ts";

export interface Prepared {
  /** The action's name. */
  action: string;
  summary: string;
  /** What the model said, as the action shaped it. */
  data: any;
  /** What the person chose in the card. */
  choices: Choices;
  /** The record saved before that this one changes. */
  over?: Done;
  done?: Done;
}
interface Said { prepared?: Prepared; discarded?: boolean; attached?: Attached[] }

const PREFIX = "propose_";
const lastOf = <M extends Said>(messages: M[], action: string) => [...messages].reverse().find((m) => m.prepared?.action === action);

/** The tools of what this person can have prepared, and how to use them. */
export function preparing(actions: AssistantAction[], messages: Said[], open: OpenRecord | null = null) {
  const files = [...messages].reverse().flatMap((m) => m.attached ?? []);
  return {
    definitions: actions.map((a) => tool(`${PREFIX}${a.name}`, a.description, {
      summary: { type: "string", description: "One sentence for the user: what you prepared and what you assumed. Not that it is saved or sent: it isn't." },
      ...a.properties,
    }, ["summary", ...a.required])),
    proposals: actions.map((a) => ({
      name: `${PREFIX}${a.name}`,
      step: a.working,
      check: async (args: any) => {
        const from = lastOf(messages, a.name);
        const before = from && !from.discarded ? from.prepared! : null;
        const { data, problems, over, choices: from_screen = {} } = await a.check(args ?? {}, before, files as any[], open);
        const choices = { ...(before && a.carry ? a.carry({ data: before.data, choices: before.choices }, data) : {}), ...from_screen };
        return { proposed: { prepared: { action: a.name, summary: cut(String(args?.summary ?? "").trim(), 1000), data, choices, ...(over ? { over } : {}) } as Prepared }, problems };
      },
    })),
    guide: !actions.length ? "" : `

Preparing things for the user:
${actions.map((a) => a.guide.trim()).join("\n")}
- It is shown in a card. Loopar looks for the records the user named and puts the prices; there the user chooses, corrects and completes, and presses the button that saves or sends it. You aren't told what it found: don't guess it, and say that it is in the card.
- You never save nor send anything: never say it is done. To change what you prepared, call the tool again with all of it.`,
  };
}

/** What the model is reminded of about it. */
export const noteOf = ({ action, data, done }: Prepared, discarded?: boolean) =>
  `what you prepared there with ${PREFIX}${action}, ${done ? `which the user saved${done.steps.length ? ` and then did: ${done.steps.join(", ")}` : ""}` : discarded ? "which the user didn't want" : "not saved yet"}: ${cut(JSON.stringify(data), 20000)}`;

/* ---------------------------------------------------------------- the card */

const seenOf = ({ buttons: _buttons, ...card }: ActionCard) => createHash("sha256").update(JSON.stringify(card)).digest("hex").slice(0, 24);

async function actionOf(name: string) {
  return (await assistantActions()).find((a) => a.name === name)
    ?? loopar.throw({ code: 403, message: __("You can't do that here any more.") });
}

/** What this person may still do with it: only the last one prepared can be done. */
export async function cardOf({ action: name, data, choices, over, done }: Prepared): Promise<{ card?: ActionCard; seen?: string; buttons?: ActionButton[] }> {
  const action = await actionOf(name);
  if (done) return { buttons: (await action.after?.(done)) ?? [] };
  const card = await action.view(data, choices, over);
  return { card, seen: seenOf(card) };
}

/**
 * Does what a button of the card says. `seen`: the card the person was looking
 * at; if it would come out another one now, nothing is done. `keep` writes
 * down each part as it is done, so what is saved is never saved twice.
 */
export async function act(prepared: Prepared, { step, seen }: { step: string | null; seen?: string }, keep: (done: Done) => Promise<void>): Promise<{ done: Done; issue?: string }> {
  const action = await actionOf(prepared.action);
  const now = await cardOf(prepared);
  if (now.card && now.seen !== seen) return loopar.throw({ code: 409, message: __("Something changed since you looked at it: a price, or a record. Look at it again.") });
  const button = (now.card?.buttons ?? now.buttons ?? []).find((b) => b.step === step);
  if (!button || (step && !Object.hasOwn(action.steps ?? {}, step))) return loopar.throw({ code: 409, message: __("That can't be done now.") });
  if (now.card?.missing.length || button.disabled) return loopar.throw({ code: 400, message: button.disabled || now.card!.missing.join("\n") });

  let { done } = prepared;
  if (!done) {
    done = { ...await action.save(prepared.data, prepared.choices, prepared.over), steps: [...(prepared.over?.steps ?? [])] };
    await keep(done);
  }
  if (!step) return { done };
  try {
    await action.steps![step]!.run(done, prepared.data, prepared.choices);
  } catch (e) {
    // It is saved: only this is left.
    return { done, issue: plain(e) };
  }
  done = { ...done, steps: [...done.steps, step] };
  await keep(done);
  return { done };
}

/** What each step already done says. */
export async function saidOf({ action: name, done }: Prepared) {
  const action = (await assistantActions()).find((a) => a.name === name);
  return (done?.steps ?? []).map((s) => action?.steps?.[s]?.said() ?? s);
}
