import { createContext, createSignal, Match, onSettled, Show, Switch, useContext } from "solid-js";
import type { JSX } from "@solidjs/web";
import { Button } from "@cn/components/ui/button";
import { useDocument } from "@loopar/document";
import { AIPrompt, AIStructureSchema, sanitizeAIStructure, loopar } from "loopar";
import { __ } from "@global/i18n";

declare const LanguageModel: any;

type GeminiState = { status: string; install: () => Promise<void>; downloadprogress: number };

const GeminiContext = createContext<GeminiState | null>(null);

/** Gemini Nano in the browser (Prompt API): its availability and install. */
export function GeminiContextProvider(props: { children?: JSX.Element }) {
  const [status, setStatus] = createSignal("checking", { ownedWrite: true });
  const [downloadprogress, setDownloadprogress] = createSignal(0, { ownedWrite: true });

  onSettled(() => {
    let mounted = true;
    (async () => {
      try {
        const lm = (window as any).LanguageModel;
        if (!lm?.availability) return setStatus("unavailable");
        const a = await lm.availability();
        // "downloadable", "available", "downloading", "unavailable"
        if (mounted) setStatus(a);
      } catch (err) {
        console.error("availability error", err);
        setStatus("error");
      }
    })();
    return () => { mounted = false; };
  });

  const install = async () => {
    if (!navigator.userActivation.isActive) return;
    const lm = (window as any).LanguageModel;
    if (!lm?.create) {
      setStatus("unavailable");
      loopar.throw("Gemini Nano is not available in this browser");
      return;
    }
    await lm.create({
      monitor(m) {
        m.addEventListener("downloadprogress", (e) => {
          setDownloadprogress(e.loaded * 100);
          setStatus("downloading");
        });
      },
    });
    setStatus("available");
  };

  const value: GeminiState = {
    get status() { return status(); },
    install,
    get downloadprogress() { return downloadprogress(); },
  };

  return <GeminiContext value={value}>{props.children}</GeminiContext>;
}

export const useGeminiContext = () => useContext(GeminiContext) ?? { status: "checking", install: async () => {}, downloadprogress: 0 };

export function GeminiSend(props: {
  inputText: string;
  getCurrentDesign?: () => any;
  isUserActivated: boolean;
  onStart?: () => void;
  onComplete?: (elements: any[]) => void;
  onError?: (err?: any) => void;
}) {
  const [sending, setSending] = createSignal(false, { ownedWrite: true });
  const gemini = useGeminiContext();
  const document = useDocument();

  const doPrompt = async () => {
    props.onStart?.();
    try {
      if (!navigator.userActivation.isActive) {
        loopar.throw("Please interact with the page (click, tap, etc.) before using the AI features.");
        return;
      }
      setSending(true);
      const documentType = document.entity;
      const prompt = AIPrompt(props.inputText, documentType, props.getCurrentDesign ? props.getCurrentDesign() : null);
      const format = AIStructureSchema(documentType);

      const modelParams = LanguageModel.params ? await LanguageModel.params() : null;
      const session = await LanguageModel.create({
        temperature: modelParams?.defaultTemperature ?? 0.7,
        topK: modelParams?.defaultTopK ?? 3,
        initialPrompts: [{ role: "system", content: prompt.system.content }],
      });

      let r;
      try {
        r = await session.prompt(prompt.user.content, { responseConstraint: format.schema });
      } catch (err) {
        // responseConstraint unsupported on this Chrome/model -> unconstrained retry
        console.warn("responseConstraint failed, retrying unconstrained", err);
        r = await session.prompt(prompt.user.content);
      }

      let parsed;
      try {
        const obj = JSON.parse(r);
        parsed = sanitizeAIStructure(Array.isArray(obj) ? obj : obj.elements || []);
      } catch {
        parsed = sanitizeAIStructure(loopar.utils.evaluateAIResponse(r, "[", "]"));
      }

      // Empty result: NEVER hand it to onComplete — that would wipe the design
      if (parsed.length) {
        props.onComplete?.(parsed);
      } else {
        props.onError?.();
        loopar.notify("The AI returned an empty design, your current design was kept. Try rephrasing the request.", "warning");
      }
    } catch (err) {
      console.error("LLM error", err);
      props.onError?.(err);
      loopar.throw(err.message || err.toString());
    } finally {
      setSending(false);
    }
  };

  return (
    <Button onClick={doPrompt} disabled={gemini.status !== "available" || !props.isUserActivated || sending()}>
      <Show when={sending()}><div class="loader mr-2" /></Show>
      {__("Send")}
    </Button>
  );
}

export function GeminiStatus() {
  const gemini = useGeminiContext();

  return (
    <Show
      when={gemini.status !== "unavailable"}
      fallback={
        <div class="text-sm text-red-500">
          {__("Gemini Nano is not available in this browser")}
          <br />
          <a class="text-blue-500" href="https://developer.chrome.com/docs/ai/built-in-apis" target="_blank" rel="noopener noreferrer">
            {__("Please see documentation for supported browsers")}
          </a>
        </div>
      }
    >
      <div class="mb-4 flex flex-row items-center space-x-2">
        <Switch>
          <Match when={gemini.status === "checking"}><div class="loader mr-2" /></Match>
          <Match when={gemini.status === "available"}>
            <div class="text-sm text-success">
              <p>{__("Gemini Nano is available and ready to use.")}</p>
              <ul class="ml-4 mt-2 list-disc text-sm text-muted-foreground">
                <li>
                  <a href="https://developer.chrome.com/docs/ai/prompt-api" target="_blank" rel="noopener noreferrer" class="text-sm text-blue-500">
                    {__("Learn more about Gemini Nano")}
                  </a>
                </li>
                <li>{__("This model works offline and does not require an internet connection.")}</li>
              </ul>
            </div>
          </Match>
          <Match when={gemini.status === "downloadable"}>
            <Button onClick={gemini.install}>{__("Install Gemini Nano")}</Button>
          </Match>
          <Match when={gemini.status === "downloading"}>
            <div class="text-sm text-primary">{__("Downloading Gemini Nano...")} {gemini.downloadprogress.toFixed(2)}%</div>
          </Match>
          <Match when={gemini.status === "error"}>
            <div class="text-sm text-destructive">{__("Error checking Gemini Nano availability. Please try again later.")}</div>
          </Match>
        </Switch>
      </div>
    </Show>
  );
}
