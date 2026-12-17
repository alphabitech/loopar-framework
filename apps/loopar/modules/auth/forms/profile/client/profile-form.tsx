import { createSignal, For, Match, onSettled, Show, Switch } from "solid-js";
import { useDocument } from "@loopar/document";
import { useNamedFormValues } from "@form-context";
import { FormLayout } from "@loopar/form";
import { loopar } from "loopar";
import fileManager from "@global/file-manager";
import { Button } from "@cn/components/ui/button";
import { Input } from "@cn/components/ui/input";
import { __ } from "loopar";

const UserInfo = (props: { user: Record<string, any> }) => {
  // The picture as it is in the form right now: a new one shows here as soon
  // as it is chosen, and stays after saving (the record snapshot is not reloaded).
  const document = useDocument();
  // The picture lives in the "updateInfo" form (its own provider, beside this card).
  const live = useNamedFormValues(document.ctrl, "updateInfo");
  const picture = () => {
    const values = typeof live === "function" ? live() : live;
    return values && "profile_picture" in values ? values.profile_picture : props.user.profile_picture;
  };
  const image = () => fileManager.getImage({ image: picture() }, "image");

  return (
    <div class="mb-4 flex flex-col items-center gap-3 border-b border-border/40 p-4 pb-5">
      <div class="relative flex size-[150px] items-center justify-center rounded-full bg-purple-200 text-2xl font-medium text-purple-800">
        {loopar.utils.avatarLetter(props.user.name)}
        <Show when={image()}><img src={image()} class="absolute h-full w-full" /></Show>
      </div>
      <div class="text-center">
        <div class="text-sm font-medium">{props.user.name || "User"}</div>
        <div class="mt-0.5 text-xs text-muted-foreground">{props.user.user_type || "Web"}</div>
      </div>
      <div class="flex items-center gap-1.5">
        <div class="h-2 w-2 rounded-full bg-teal-500" />
        <span class="text-xs text-teal-700">{__("Active")}</span>
      </div>
    </div>
  );
};

/** Profile actions answer data payloads: keep the whole response, no toast on success. */
const profileCall = (action: string, body: Record<string, any> = {}) =>
  loopar.call("Profile", action, { body, followRedirect: false });

const RecoveryCodes = (props: { codes: string[]; onDone: () => void }) => {
  const text = () => props.codes.join("\n");

  const download = () => {
    const blob = new Blob([`${text()}\n`], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "recovery-codes.txt";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div class="flex flex-col gap-3">
      <p class="text-sm">
        {__("Save these recovery codes somewhere safe. Each one works")} <strong>{__("once")}</strong> {__("if you lose access to your authenticator app. They won't be shown again.")}
      </p>
      <div class="grid grid-cols-2 gap-2 rounded-md border p-3 font-mono text-sm">
        <For each={props.codes}>{(c) => <span>{c}</span>}</For>
      </div>
      <div class="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={() => navigator.clipboard?.writeText(text())}>{__("Copy")}</Button>
        <Button type="button" variant="outline" onClick={download}>{__("Download")}</Button>
        <Button type="button" onClick={props.onDone}>{__("I saved them")}</Button>
      </div>
    </div>
  );
};

/** Asks for a current code (or a recovery code) before a sensitive change. */
const FactorPrompt = (props: { title: string; actionLabel: string; destructive?: boolean; onSubmit: (factor: Record<string, string>) => Promise<any>; onCancel: () => void }) => {
  const [useRecovery, setUseRecovery] = createSignal(false, { ownedWrite: true });
  const [value, setValue] = createSignal("", { ownedWrite: true });
  const [busy, setBusy] = createSignal(false, { ownedWrite: true });
  let input!: HTMLInputElement;
  onSettled(() => { input?.focus(); });

  const submit = async (e: SubmitEvent) => {
    e.preventDefault();
    if (!value().trim() || busy()) return;
    setBusy(true);
    try {
      await props.onSubmit(useRecovery() ? { recovery_code: value().trim() } : { code: value().trim() });
    } catch {
      setValue("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} class="flex flex-col gap-3 rounded-md border p-4">
      <p class="text-sm font-medium">{props.title}</p>
      <Input
        ref={input}
        value={value()}
        onInput={(e) => setValue(useRecovery() ? e.currentTarget.value : e.currentTarget.value.replace(/\D/g, "").slice(0, 6))}
        inputmode={useRecovery() ? "text" : "numeric"}
        autocomplete="one-time-code"
        placeholder={useRecovery() ? "xxxxx-xxxxx" : "6-digit code"}
        class="max-w-xs font-mono"
      />
      <button
        type="button"
        class="self-start text-sm text-muted-foreground underline-offset-4 hover:underline"
        onClick={() => { setUseRecovery(!useRecovery()); setValue(""); }}
      >
        {useRecovery() ? "Use the authenticator app" : "Use a recovery code"}
      </button>
      <div class="flex gap-2">
        <Button type="submit" variant={props.destructive ? "destructive" : "default"} disabled={busy() || !value().trim()}>{props.actionLabel}</Button>
        <Button type="button" variant="ghost" onClick={props.onCancel}>{__("Cancel")}</Button>
      </div>
    </form>
  );
};

/**
 * Two-factor authentication (authenticator app / TOTP).
 * idle → setup (QR + first code) → recovery codes → enabled.
 */
const MfaSettings = () => {
  const [status, setStatus] = createSignal<any>(null, { ownedWrite: true }); // { enabled, recovery_codes_left }
  const [setup, setSetup] = createSignal<any>(null, { ownedWrite: true }); // { qr, secret }
  const [code, setCode] = createSignal("", { ownedWrite: true });
  const [codes, setCodes] = createSignal<string[] | null>(null, { ownedWrite: true }); // freshly generated recovery codes
  const [prompt, setPrompt] = createSignal<"disable" | "regenerate" | null>(null, { ownedWrite: true });
  const [busy, setBusy] = createSignal(false, { ownedWrite: true });

  const load = () => profileCall("mfaStatus").then(setStatus).catch(() => {});
  onSettled(() => { load(); });

  const start = async () => {
    setBusy(true);
    try {
      setSetup(await profileCall("mfaSetup"));
      setCode("");
    } catch { /* toast already shown */ } finally {
      setBusy(false);
    }
  };

  const enable = async (e: SubmitEvent) => {
    e.preventDefault();
    if (code().length !== 6 || busy()) return;
    setBusy(true);
    try {
      const r = await profileCall("mfaEnable", { code: code() });
      setSetup(null);
      setCodes(r.recovery_codes || []);
    } catch {
      setCode("");
    } finally {
      setBusy(false);
    }
  };

  const disable = async (factor: Record<string, string>) => {
    await profileCall("mfaDisable", factor);
    setPrompt(null);
    load();
  };

  const regenerate = async (factor: Record<string, string>) => {
    const r = await profileCall("mfaRegenerateCodes", factor);
    setPrompt(null);
    setCodes(r.recovery_codes || []);
  };

  const done = () => { setCodes(null); load(); };

  return (
    <Show when={status()}>
      <div class="mt-4 flex flex-col gap-4 border-t border-border/40 p-4">
        <div class="flex flex-col gap-1">
          <div class="flex items-center gap-2">
            <h3 class="text-base font-semibold">{__("Two-factor authentication")}</h3>
            <Show when={status().enabled && !codes()}>
              <span class="rounded bg-teal-100 px-2 py-0.5 text-xs font-medium text-teal-800">{__("Enabled")}</span>
            </Show>
          </div>
          <p class="text-sm text-muted-foreground">
            {__("Protect your account with a code from an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password, Authy…) on top of your password.")}
          </p>
        </div>

        <Switch>
          <Match when={codes()}><RecoveryCodes codes={codes()} onDone={done} /></Match>
          <Match when={setup()}>
            <form onSubmit={enable} class="flex flex-col gap-3">
              <p class="text-sm">{__("1. Scan this QR code with your authenticator app.")}</p>
              <img src={setup().qr} alt={__("QR code for the authenticator app")} width={220} height={220} class="rounded-md border bg-white p-2" />
              <p class="text-xs text-muted-foreground">
                {__("Can't scan it? Enter this key manually:")}{" "}
                <code class="select-all break-all font-mono">{setup().secret.replace(/(.{4})/g, "$1 ").trim()}</code>
              </p>
              <p class="text-sm">{__("2. Enter the 6-digit code the app shows.")}</p>
              <Input
                value={code()}
                onInput={(e) => setCode(e.currentTarget.value.replace(/\D/g, "").slice(0, 6))}
                inputmode="numeric"
                autocomplete="one-time-code"
                placeholder="123456"
                class="max-w-xs font-mono"
              />
              <div class="flex gap-2">
                <Button type="submit" disabled={busy() || code().length !== 6}>{__("Verify and enable")}</Button>
                <Button type="button" variant="ghost" onClick={() => setSetup(null)}>{__("Cancel")}</Button>
              </div>
            </form>
          </Match>
          <Match when={status().enabled && prompt()}>
            <FactorPrompt
              title={prompt() === "disable"
                ? "Enter a current code to turn off two-factor authentication."
                : "Enter a current code to generate new recovery codes. The old ones stop working."}
              actionLabel={prompt() === "disable" ? "Turn off" : "Generate new codes"}
              destructive={prompt() === "disable"}
              onSubmit={prompt() === "disable" ? disable : regenerate}
              onCancel={() => setPrompt(null)}
            />
          </Match>
          <Match when={status().enabled}>
            <div class="flex flex-col gap-3">
              <p class="text-sm">{__("Recovery codes left:")} <strong>{status().recovery_codes_left}</strong></p>
              <div class="flex flex-wrap gap-2">
                <Button type="button" variant="outline" onClick={() => setPrompt("regenerate")}>{__("New recovery codes")}</Button>
                <Button type="button" variant="destructive" onClick={() => setPrompt("disable")}>{__("Turn off")}</Button>
              </div>
            </div>
          </Match>
          <Match when={true}>
            <div><Button type="button" onClick={start} disabled={busy()}>{__("Turn on two-factor authentication")}</Button></div>
          </Match>
        </Switch>
      </div>
    </Show>
  );
};

export const config = { canUpdate: false, hasHeader: false };

/** Outcome of the email-change confirmation link (/auth/confirmEmailChange). */
const EMAIL_CHANGE_MESSAGES = {
  invalid: "That confirmation link is not valid.",
  expired_or_used: "That confirmation link expired or was already used. Request the change again.",
  in_use: "That email address is already in use.",
};

export default function ProfileForm() {
  const document = useDocument();
  const user = (): Record<string, any> => document.Document?.data || {};

  onSettled(() => {
    const params = new URLSearchParams(window.location.search);
    const changed = params.get("email_changed") === "1";
    const failed = params.get("email_change");
    if (!changed && !failed) return;
    // After the toaster mounts (it listens from the workspace shell).
    const t = setTimeout(() => {
      loopar.notify(changed
        ? { type: "success", message: __("Your email address was updated.") }
        : { type: "error", message: __(EMAIL_CHANGE_MESSAGES[failed] || EMAIL_CHANGE_MESSAGES.invalid) });
    }, 400);
    return () => clearTimeout(t);
  });

  return (
    <FormLayout
      slots={{
        user_info: () => <UserInfo user={user()} />,
        mfa: () => <MfaSettings />,
      }}
    />
  );
}
