import { createEffect, createSignal, For, Match, Show, Switch } from "solid-js";
import { Button } from "@cn/components/ui/button";
import { Modal } from "@dialog";
import { Scaner } from "./src/Scaner.tsx";
import loopar from "loopar";
import { GeminiSend, GeminiStatus, GeminiContextProvider } from "../AI/local/Gemini.tsx";
import { AIPrompt, sanitizeAIStructure } from "loopar";
import { useDocument } from "@loopar/document";
import { __ } from "@global/i18n";

const BADGE = "font-semibold border rounded-sm bg-primary/70 p-1 text-secondary";

/**
 * "Design AI": a request in words turned into a structure, through the
 * remote provider (AI integration), Gemini Nano in the browser, or copy/paste
 * into any chat AI.
 */
export function Prompt(props: {
  open: boolean;
  defaultPrompt?: string;
  onClose?: () => void;
  onComplete?: (meta: any) => void;
  getCurrentDesign?: () => any[];
}) {
  const [currentPrompt, setCurrentPrompt] = createSignal(props.defaultPrompt || "", { ownedWrite: true });
  const [sending, setSending] = createSignal(false, { ownedWrite: true });
  const [AI, setAi] = createSignal("Remote", { ownedWrite: true });
  const [copiedStatus, setCopiedStatus] = createSignal("waiting", { ownedWrite: true });
  const [editCurrent, setEditCurrent] = createSignal(false, { ownedWrite: true });
  const document = useDocument();

  createEffect(() => props.defaultPrompt, (p) => { setCurrentPrompt(p || ""); });

  // Resolved at send time so the AI always sees the latest structure
  const currentDesign = () => {
    if (!editCurrent() || !props.getCurrentDesign) return null;
    const current = props.getCurrentDesign();
    return Array.isArray(current) && current.length ? current : null;
  };

  const complete = (response: any) => {
    setSending(false);
    if (response == null) return;
    props.onComplete?.(response);
  };

  const sendPrompt = (prompt: string) => {
    const current = currentDesign();
    loopar.call("AI", "prompt", {
      body: { prompt, document_type: document.entity, current: current ? JSON.stringify(current) : null },
      success: (message: string) => {
        if (!loopar.utils.isJSON(message) || !(JSON.parse(message) || []).length) {
          loopar.notify("The AI returned an empty design, your current design was kept. Try rephrasing the request.", "warning");
          return;
        }
        props.onComplete?.(message);
        props.onClose?.();
      },
      always: () => setSending(false),
      freeze: false,
    });
  };

  const browserStep = async () => {
    if (copiedStatus() === "waiting") {
      const p = AIPrompt(currentPrompt(), document.entity, currentDesign());
      navigator.clipboard.writeText(p.system.content + "\n" + p.user.content + "\n" + "Respond in a plain JSON code block (```json ...```)");
      setCopiedStatus("copied");
      loopar.notify("Prompt copied to clipboard", "success");
      return;
    }
    const r = sanitizeAIStructure(loopar.utils.evaluateAIResponse(await navigator.clipboard.readText(), "[", "]"));
    if (!r.length) {
      loopar.notify("Could not read a design from the clipboard, your current design was kept.", "warning");
      return;
    }
    props.onComplete?.(r);
    setSending(false);
    props.onClose?.();
    setCopiedStatus("waiting");
  };

  return (
    <Modal
      open={props.open}
      single={true}
      size="lg"
      title={sending() ? "Waiting for AI response..." : "Design your model with AI"}
      buttons={[]}
      onClose={() => {
        setSending(false);
        props.onClose?.();
      }}
    >
      <GeminiContextProvider>
        <div class="flex-grow space-y-4">
          <div class="rounded-xl border border-gray-200 p-3 shadow-sm dark:border-gray-700">
            <div class="mb-3 flex items-center gap-3">
              <label class="text-sm font-semibold">{__("AI:")}</label>
              <div class="flex space-x-2 rounded-lg border border-transparent bg-transparent p-1">
                <For each={["Remote", "Local", "Browser"]}>{(option) => (
                  <button
                    onClick={() => setAi(option)}
                    disabled={sending()}
                    aria-pressed={AI() === option ? "true" : "false"}
                    class={`rounded-md px-4 py-1 text-sm font-medium transition-colors focus:outline-none focus:ring-1 focus:ring-offset-1 ${
                      AI() === option ? "bg-destructive text-secondary shadow-md dark:text-primary" : "hover:bg-gray-100 dark:hover:bg-gray-800"
                    }`}
                  >
                    {option}
                  </button>
                )}</For>
              </div>
              <span class="ml-auto text-xs text-muted-foreground">{sending() ? "Sending…" : "Ready"}</span>
            </div>

            <Show when={!sending()}>
              <div class="rounded-md border border-gray-100 bg-white/60 p-3 transition-all dark:border-gray-800 dark:bg-black/20">
                <Switch>
                  <Match when={AI() === "Remote"}>
                    <p class="text-sm text-muted-foreground">
                      {__("Works with any OpenAI-compatible provider (OpenAI, Anthropic, Google, Ollama...)")}
                    </p>
                    <p class="mt-2 text-sm text-muted-foreground">
                      {__("Navigate to")} <a class="text-blue-500" target="_blank" href="/desk/integrations">{__("Integrations")}</a>
                    </p>
                    <ul class="ml-4 mt-2 list-disc text-sm text-muted-foreground">
                      <li>{__("Set your API key and Base URL in AI Provider")}</li>
                      <li>{__("Create your Models in AI Model")}</li>
                      <li>{__("Select the default Model in AI")}</li>
                    </ul>
                  </Match>
                  <Match when={AI() === "Local"}><GeminiStatus /></Match>
                  <Match when={AI() === "Browser"}>
                    <p class="text-sm text-muted-foreground">
                      {__("In this mode, you can copy prompt text and paste into your preferred AI service in the browser.")}
                    </p>
                    <ul class="ml-4 mt-2 list-disc space-y-1 text-sm text-muted-foreground">
                      <li>{__("Click")} <span class={BADGE}>{__("&Copy Prompt")}</span> {__("to prepare your custom prompt.")}</li>
                      <li>
                        {__("Then, paste it into your chosen Chat AI service in the browser:")}
                        <a class="pl-2 pr-2 text-blue-500" href="https://chatgpt.com/?model=auto">{__("GPT,")}</a>
                        <a class="pr-2 text-blue-500" href="https://gemini.google.com/">{__("Gemini,")}</a>
                        <a class="text-blue-500" href="https://grok.com/">{__("Grok")}</a> ...
                      </li>
                      <li>{__("Click")} <span class={BADGE}>{__("&Eval")}</span> {__("to process the response")}</li>
                    </ul>
                  </Match>
                </Switch>
              </div>
            </Show>
          </div>

          <Show
            when={!sending()}
            fallback={<Scaner text={currentPrompt()} />}
          >
            <Show when={props.getCurrentDesign}>
              <label class="flex cursor-pointer select-none items-center gap-2 text-sm text-muted-foreground">
                <input type="checkbox" checked={editCurrent()} onChange={(e) => setEditCurrent(e.currentTarget.checked)} />
                {__("Edit current design (the AI receives the current structure and applies your request to it)")}
              </label>
            </Show>
            <textarea
              class="field-sizing-content flex min-h-40 w-full rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30 md:text-lg"
              placeholder={__("Enter your prompt here...")}
              value={currentPrompt()}
              onInput={(e) => setCurrentPrompt(e.currentTarget.value)}
            />
          </Show>
          <div class="flex flex-row justify-end pt-4">
            <div class="mt-4 space-x-2 text-right">
              <Show
                when={!sending()}
                fallback={<Button variant="outline" onClick={() => setSending(false)}>{__("Rewrite")}</Button>}
              >
                <Switch>
                  <Match when={AI() === "Remote"}>
                    <Button variant="primary" onClick={() => { setSending(true); sendPrompt(currentPrompt()); }}>{__("Send")}</Button>
                  </Match>
                  <Match when={AI() === "Local"}>
                    <GeminiSend
                      inputText={currentPrompt()}
                      getCurrentDesign={currentDesign}
                      isUserActivated={true}
                      onStart={() => setSending(true)}
                      onComplete={complete}
                      onError={() => setSending(false)}
                    />
                  </Match>
                  <Match when={AI() === "Browser"}>
                    <Button variant="primary" onClick={browserStep}>
                      {copiedStatus() === "waiting" ? "&Copy Prompt" : "&Eval"}
                    </Button>
                  </Match>
                </Switch>
              </Show>
            </div>
          </div>
        </div>
      </GeminiContextProvider>
    </Modal>
  );
}
