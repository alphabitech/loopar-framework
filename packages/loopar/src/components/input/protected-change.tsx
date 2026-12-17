import { createSignal, For, onCleanup, onSettled, Show } from "solid-js";
import loopar from "loopar";
import { __ } from "@global/i18n";
import { Button } from "@cn/components/ui/button";
import { Input } from "@cn/components/ui/input";
import { useWorkspace } from "@workspace/workspace-context";

/**
 * Verified change of a `protected` field (write_policy, see
 * core/global/field-policy.ts). The regular form shows the field read-only —
 * its save would drop the value anyway — and this dialog is the only way to
 * change it:
 *
 *   1. new value (twice for passwords) + the user's current password
 *      → POST Auth/reauthenticate        (+ 2FA code when the user has it on)
 *      or a fresh sign-in with the linked OAuth provider (popup, step-up
 *      mode: /auth/oauth?stepup=1) — accounts created with Google/GitHub
 *   2. → POST <Entity>/changeProtected  { field, value, confirm }
 *
 * The server checks everything again (permission, write_roles, a fresh
 * re-authentication); this is only the UI.
 */
function ProtectedChangeForm(props: Record<string, any>) {
  const { dialogId, entity, name, field, label, element, onDone } = props;
  const isPassword = element === "password";
  const [value, setValue] = createSignal<any>("");
  const [confirm, setConfirm] = createSignal<any>("");
  const [password, setPassword] = createSignal<any>("");
  const [code, setCode] = createSignal<any>("");
  const [needCode, setNeedCode] = createSignal<any>(false);
  // "password" | "oauth": how the first factor was given.
  const [via, setVia] = createSignal<any>("password");
  const [options, setOptions] = createSignal<{ password: boolean; oauth: any[] }>({ password: true, oauth: [] });
  const [busy, setBusy] = createSignal<any>(false);
  const [error, setError] = createSignal<string | null>(null);
  const popupWatch: { current: any } = { current: null };
  const messageHandler: { current: any } = { current: null };
  // The password asked is always the signed-in user's (a step-up of whoever
  // makes the change), also when an admin changes another person's account:
  // say so, or it reads as that person's password.
  const { user }: Record<string, any> = useWorkspace() || {};
  // Dialogs may render outside the workspace: the session's user name then.
  const me = user?.name ?? (typeof window !== "undefined" ? window.__user__ : null);
  const ownAccount = entity === "Profile" || !name || name === me;

  // Password always; the linked OAuth provider too (accounts created with
  // Google/GitHub never had a password of their own).
  onSettled(() => {
    let alive = true;
    loopar.call("Auth", "stepUpOptions", { freeze: false })
      .then((o) => { if (alive && o) setOptions({ password: o.password !== false, oauth: o.oauth || [] }); })
      .catch(() => {});
    return () => { alive = false; };
  });
  onCleanup(() => {
    clearInterval(popupWatch.current);
    if (messageHandler.current) window.removeEventListener("message", messageHandler.current);
  });

  const validateValue = () => {
    if (!String(value()).trim()) return __("Enter the new value().");
    if (isPassword && value() !== confirm()) return __("The new values do not match.");
    return null;
  };

  const applyChange = async () => {
    const result = await loopar.call(entity, "changeProtected", {
      query: name ? { name } : {},
      body: { field, value: value(), ...(isPassword ? { confirm: confirm() } : {}) },
    });
    loopar.closeDialog(dialogId);
    onDone?.(result);
  };

  const factor = () => (code().includes("-") ? { recovery_code: code().trim() } : { code: code().trim() });

  const submit = async (e?) => {
    e.preventDefault();
    if (busy()) return;
    setError(null);

    const invalid = validateValue();
    if (invalid) return setError(invalid);
    if (via() === "password" && !password()) return setError(__("Enter your current password()."));
    if (needCode() && !code().trim()) return setError(__("Enter the code() from your authenticator app."));

    setBusy(true);
    try {
      const body = via() === "oauth"
        ? { via: "oauth", ...factor() }
        : { password: password(), ...(needCode() ? factor() : {}) };
      const auth = await loopar.call("Auth", "reauthenticate", { body });
      if (auth?.mfa_required) {
        setNeedCode(true);
        return;
      }
      await applyChange();
    } catch (err) {
      // The transport already toasted it; keep it visible in the dialog too.
      setError(err?.message || __("The change could not be verified."));
    } finally {
      setBusy(false);
    }
  };

  /** Re-sign in with the provider in a popup (step-up mode: no new session). */
  const viaProvider = (provider?) => {
    setError(null);
    const invalid = validateValue();
    if (invalid) return setError(invalid);

    const w = 500, h = 650;
    const left = Math.max(0, (window.screen.width - w) / 2 + (window.screenLeft || 0));
    const top = Math.max(0, (window.screen.height - h) / 2 + (window.screenTop || 0));
    const popup = window.open(
      `/auth/oauth?provider=${encodeURIComponent(provider)}&popup=1&stepup=1`,
      "loopar_oauth_stepup",
      `width=${w},height=${h},left=${left},top=${top}`
    );
    if (!popup) return setError(__("Allow pop-ups for this site to verify with your provider."));

    setBusy(true);
    const onMessage = async (event?) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data;
      if (!data || data.type !== "loopar:oauth" || !data.stepup) return;
      window.removeEventListener("message", onMessage);
      clearInterval(popupWatch.current);

      if (!data.ok) {
        setBusy(false);
        return setError(data.reason === "identity_mismatch"
          ? __("That account is not the one linked to this user.")
          : __("The verification with your provider failed."));
      }
      setVia("oauth");
      if (data.mfa_required) {
        setNeedCode(true);
        setBusy(false);
        return;
      }
      try {
        await applyChange();
      } catch (err) {
        setError(err?.message || __("The change could not be verified."));
      } finally {
        setBusy(false);
      }
    };
    if (messageHandler.current) window.removeEventListener("message", messageHandler.current);
    messageHandler.current = onMessage;
    window.addEventListener("message", onMessage);

    // Closed by hand: no message will come.
    clearInterval(popupWatch.current);
    popupWatch.current = setInterval(() => {
      if (popup.closed) {
        clearInterval(popupWatch.current);
        setTimeout(() => {
          window.removeEventListener("message", onMessage);
          setBusy(false);
        }, 800);
      }
    }, 500);
  };

  return (
    <form onSubmit={submit} class="flex flex-col gap-3 pt-2" autocomplete="off">
      <label class="flex flex-col gap-1 text-sm">
        <span class="font-medium">{__("New")} {label}</span>
        <Input
          type={isPassword ? "password" : (field === "email" ? "email" : "text")}
          value={value()}
          onInput={(e) => setValue(e.currentTarget.value)}
          autocomplete={isPassword ? "new-password" : "off"}
          autofocus
          disabled={needCode()}
        />
      </label>

      {isPassword && (
        <label class="flex flex-col gap-1 text-sm">
          <span class="font-medium">{__("Confirm")} {label}</span>
          <Input type="password" value={confirm()} onInput={(e) => setConfirm(e.currentTarget.value)} autocomplete="new-password" disabled={needCode()} />
        </label>
      )}

      <Show when={via() === "password" && !needCode()}>
        <label class="flex flex-col gap-1 text-sm">
          <span class="font-medium">{ownAccount ? __("Your current password") : __("Your own password (the one you sign in with)")}</span>
          <Input type="password" value={password()} onInput={(e) => setPassword(e.currentTarget.value)} autocomplete="current-password" />
        </label>
      </Show>

      <Show when={needCode()}>
        <label class="flex flex-col gap-1 text-sm">
          <span class="font-medium">{__("Authenticator code (or a recovery code)")}</span>
          <Input
            value={code()}
            onInput={(e) => setCode(e.currentTarget.value)}
            inputmode="numeric"
            autocomplete="one-time-code"
            class="font-mono"
            autofocus
          />
        </label>
      </Show>

      <Show when={!needCode() && options().oauth.length > 0}>
        <div class="flex flex-col gap-2">
          <div class="flex items-center gap-3 text-xs text-muted-foreground">
            <span class="h-px flex-1 bg-border" />{__("or")}<span class="h-px flex-1 bg-border" />
          </div>
          <For each={options().oauth}>
            {(p) => (
              <Button type="button" variant="outline" disabled={busy()} onClick={() => viaProvider(p.provider)}>
                {__("Verify with")} {p.label}
              </Button>
            )}
          </For>
        </div>
      </Show>

      <Show when={error()}><p role="alert" class="text-sm text-red-500">{error()}</p></Show>

      <p class="text-xs text-muted-foreground">
        {field === "email"
          ? (ownAccount
            ? __("A confirmation link is sent to the new address; the email changes when you open it.")
            : __("You are changing another person's account: confirm it is you with your own password. The email changes right away; if the account is still invited, the invitation goes to the new address and the previous link stops working."))
          : (ownAccount
            ? __("For your security we ask you to confirm your identity before changing this field.")
            : __("You are changing another person's account: confirm it is you with your own password."))}
      </p>

      <div class="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={() => loopar.closeDialog(dialogId)} disabled={busy()}>
          {__("Cancel")}
        </Button>
        <Button type="submit" disabled={busy()}>
          {busy() ? __("Verifying…") : __("Change")}
        </Button>
      </div>
    </form>
  );
}

export function openProtectedChange({ entity, name, field, label, element, onDone }: Record<string, any>) {
  const id = `protected-change-${entity}-${name || ""}-${field}`;
  loopar.dialog({
    id,
    title: `${__("Change")} ${label || field}`,
    hasFooter: false,
    size: "md",
    // A fresh key per opening: no state left from a previous attempt.
    content: () => (
      <ProtectedChangeForm
        dialogId={id}
        entity={entity}
        name={name}
        field={field}
        label={label || field}
        element={element}
        onDone={onDone ?? (() => loopar.refresh())}
      />
    ),
  });
}

/** The field (rendered read-only) with its "Change" button. */
export function ProtectedField(props: Record<string, any>) {
  return (
    <div class="flex items-end gap-2">
      <div class="min-w-0 flex-1">{props.children}</div>
      <Button
        type="button"
        variant="outline"
        class="h-10 shrink-0"
        onClick={() => openProtectedChange({ entity: props.entity, name: props.name, field: props.field, label: props.label, element: props.element })}
      >
        {__("Change")}
      </Button>
    </div>
  );
}
