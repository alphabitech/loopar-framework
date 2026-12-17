import { withRoot } from "./base/with-root.tsx";
import { createEffect, createSignal, For, Match, onSettled, Show, Switch } from "solid-js";
import { Button } from '@cn/components/ui/button';
import { cn } from '@cn/lib/utils';
import loopar from "loopar";
import { useCaptcha, CaptchaSlot } from './captcha-widget';
import { Entity } from "../loader.tsx";
import { useDocument } from "@loopar/document";
import { useDesigner } from "@context/designer-context";
import { SendHorizonalIcon } from "@@tools/icons";
import { __ } from "@global/i18n";

export const SendButton = (props: Record<string, any>) => {
  const document = useDocument();
  const designer = useDesigner();
  const [sending, setSending] = createSignal(false, { ownedWrite: true });
  const docRef = () => document?.docRef;

  const send = async (e?) => {
    e.preventDefault();
    if (sending() || !props.captcha.ready) return;

    const valid = await docRef().Form.trigger();
    if (!valid) return;

    setSending(true);
    props.onError?.(null);

    const done = () => {
      setSending(false);
      props.captcha.reset();
    };

    try {
      const request = docRef().save({
        extra: props.getBotFields(),
        success: (r?) => {
          done();
          props.onSent?.(r?.message);
        },
        error: (err?) => {
          done();
          props.onError?.(err?.message || "Something went wrong. Please try again.");
        }
      });

      if (request === undefined) done();
    } catch {
      done();
    }
  };

  return (
    <Show when={docRef()?.Form && docRef()?.save && !designer.designerMode}>
      <Button
        variant="secondary"
        tabindex={0}
        onClick={send}
        disabled={sending() || !props.captcha.ready}
        class="allign-items-right flex"
      >
        <SendHorizonalIcon class="pr-1" />
        {sending() ? "Sending..." : props.children}
      </Button>
    </Show>
  );
};

const DEFAULTS = {
  success_message: "Message sent successfully!",
  button_text: "Send Message",
  show_reset_button: 1,
  reset_button_text: "Send another message",
  closed_message: "We are not accepting submissions right now. Please check back soon.",
};

function ContactForm(props?) {
  const data = (): Record<string, any> => ({ ...DEFAULTS, ...Object.fromEntries(Object.entries(props.data || {}).filter(([, v]) => v !== undefined)) });

  const [sent, setSent] = createSignal(false, { ownedWrite: true });
  const [sentMessage, setSentMessage] = createSignal<string | null>(null, { ownedWrite: true });
  const [errorMessage, setErrorMessage] = createSignal<string | null>(null, { ownedWrite: true });
  const [formKey, setFormKey] = createSignal(0, { ownedWrite: true });

  const designer = useDesigner();
  // The form's public state (open/closed) comes with its meta; getMeta caches
  // it, so the Entity below reuses this same request.
  const [publicForm, setPublicForm] = createSignal<any>(null, { ownedWrite: true });
  createEffect(
    () => (designer.designerMode ? null : data().entity),
    (entity) => {
      if (!entity) return;
      let alive = true;
      loopar.getMeta(entity, "create").then((meta) => {
        alive && setPublicForm(meta?.publicForm || { open: true });
      });
      return () => { alive = false; };
    },
  );

  const captcha = useCaptcha();
  let hp = "";
  let mountedAt = 0;
  onSettled(() => { mountedAt = Date.now(); });

  const getBotFields = () => ({
    captcha_token: captcha.token,
    _hp: hp,
    _elapsed: Date.now() - (mountedAt || Date.now()),
    source_page: typeof window !== "undefined" ? window.location.pathname : ""
  });

  const handleSent = (message?) => {
    setSentMessage(message || data().success_message);
    setSent(true);
  };

  const handleWriteAnother = () => {
    setSent(false);
    setSentMessage(null);
    setErrorMessage(null);
    hp = "";
    mountedAt = Date.now();
    setFormKey((k) => k + 1); // fresh, clean form
    captcha.reset();
  };

  return (
    <Switch>
      <Match when={!data().entity}><h1>{__("No Contact Form set")}</h1></Match>
      {/* Closed (e.g. no vacancies): the editable message replaces the form. */}
      <Match when={!designer.designerMode && publicForm()?.open === false}>
        <div class="rounded-xl border border-dashed p-8 text-center">
          <p class="whitespace-pre-line text-muted-foreground">{String(data().closed_message)}</p>
        </div>
      </Match>
      <Match when={!designer.designerMode && !publicForm()}>{null}</Match>
      <Match when={sent()}>
        <div class="p-8 text-center">
          <div class="mb-4 text-4xl">✉️</div>
          <h3 class="mb-6 text-2xl font-bold">{String(sentMessage() || data().success_message)}</h3>
          <Show when={[1, "1", true, "true"].includes(data().show_reset_button)}>
            <Button variant="outline" onClick={handleWriteAnother}>{data().reset_button_text}</Button>
          </Show>
        </div>
      </Match>
      <Match when={true}>
        <div class="relative">
          {/* A new key mounts a fresh, clean form. */}
          <For each={[formKey()]}>{(key) => (
            <Entity name={data().entity} action="create" hasSubmiting>
              {/* Honeypot — invisible to humans, bait for bots */}
              <div aria-hidden="true" style={{ position: "absolute", left: "-9999px", top: "auto", width: "1px", height: "1px", overflow: "hidden" }}>
                <label for={`cf_hp_${key}`}>{__("Website")}</label>
                <input
                  id={`cf_hp_${key}`}
                  type="text"
                  name="website"
                  tabindex={-1}
                  autocomplete="off"
                  onInput={(e) => { hp = e.currentTarget.value; }}
                />
              </div>

              <CaptchaSlot captcha={captcha} />

              <Show when={errorMessage()}>
                <p class="py-2 text-sm text-destructive">{String(errorMessage())}</p>
              </Show>

              <SendButton captcha={captcha} getBotFields={getBotFields} onSent={handleSent} onError={setErrorMessage}>
                {data().button_text}
              </SendButton>
            </Entity>
          )}</For>
        </div>
      </Match>
    </Switch>
  );
}

ContactForm.metaFields = () => {
  return [[
    {
      group: "General",
      elements: {
        entity: {
          element: CONNECTION,
          data: {
            label: "Entity",
            description: "Entity to use",
            options: "Contact Form Builder"
          }
        }
      }
    },
    {
      group: "content",
      elements: {
        label: {
          element: INPUT,
          data: {
            label: "Title",
            description: "Form title displayed above the fields",
            default: "Contact Us"
          }
        },
        success_message: {
          element: INPUT,
          data: {
            label: "Success Message",
            description: "Message shown after successful submission",
            default: "Message sent successfully!"
          }
        },
        button_text: {
          element: INPUT,
          data: {
            label: "Button Text",
            default: "Send Message"
          }
        },
        show_reset_button: {
          element: SWITCH,
          data: {
            label: "Show Reset Button",
            description: "Show button to send another message after success",
            default: 1
          }
        },
        reset_button_text: {
          element: INPUT,
          data: {
            label: "Reset Button Text",
            default: "Send another message"
          }
        },
        closed_message: {
          element: TEXTAREA,
          data: {
            label: "Closed Message",
            description: "Shown instead of the form while it doesn't accept submissions (e.g. no open vacancies)",
            default: "We are not accepting submissions right now. Please check back soon."
          }
        }
      }
    }
  ]];
};

export default withRoot(ContactForm);
