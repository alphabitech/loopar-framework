import { createSignal, Match, onSettled, Switch } from "solid-js";
import { BareLayout } from '@loopar/form';
import { loopar } from 'loopar';
import { ArrowRight, ArrowLeft } from "@@tools/icons";
import { SystemHeader } from "@workspace/system/system-shell";
import { Link } from "@link";
import { __ } from "loopar";

const TokenError = (props: { type: "expired" | "invalid" }) => {
  const isExpired = () => props.type === "expired";

  return (
    <div class="flex flex-col gap-4">
      <SystemHeader
        title={isExpired() ? __("This link has expired") : __("We couldn't verify this link")}
        description={isExpired()
          ? __("Password reset links expire after 30 minutes, invitations after 72 hours. Request a new link, or ask whoever invited you to send the invitation again.")
          : __("It may have been used already or be incomplete. Request a new one to recover your account.")}
      />
      <Link variant="primary" class="w-full justify-center gap-1" to="/auth/recoveryPasswordRequest" notControlled>
        {__("Request a new link")} <ArrowRight size={14} />
      </Link>
      <Link class="w-full justify-center gap-1 text-muted-foreground" variant="ghost" to="/auth/login" notControlled>
        <ArrowLeft size={14} /> {__("Back to login")}
      </Link>
    </div>
  );
};

/**
 * The reset token travels in the URL; expose it as form data so the hidden
 * `token` field is submitted with the new password.
 */
export const config = {
  mapDocument: (Document?) => {
    const token = new URLSearchParams(globalThis?.location?.search).get("token");
    return { ...Document, data: { ...Document?.data, token } };
  },
};

/** Checks the link's token first (expired, already used…), then asks for the new password. */
export default function ResetPasswordForm() {
  const [status, setStatus] = createSignal("loading", { ownedWrite: true }); // loading | valid | expired | invalid
  const [purpose, setPurpose] = createSignal<string | null>(null, { ownedWrite: true }); // password-reset | invitation

  onSettled(() => {
    const token = new URLSearchParams(window.location.search).get("token");
    if (!token) {
      window.location.href = "/auth/recoveryPasswordRequest";
      return;
    }
    loopar.call("Auth", "validateResetToken", { query: { token } }).then((res) => {
      setPurpose(res.purpose || null);
      setStatus(res.valid ? "valid" : res.reason);
    });
  });

  return (
    <Switch>
      <Match when={status() === "expired"}><TokenError type="expired" /></Match>
      <Match when={status() === "invalid"}><TokenError type="invalid" /></Match>
      <Match when={status() === "valid"}>
        {/* An invitation: a new account choosing its first password. */}
        <SystemHeader
          title={purpose() === "invitation" ? __("Welcome! Choose your password") : __("Choose a new password")}
          description={purpose() === "invitation"
            ? __("Your account is ready. Enter a password twice; you'll use it with your user name to sign in.")
            : __("Enter it twice to confirm. You'll use it to sign in from now on.")}
        />
        <BareLayout />
      </Match>
    </Switch>
  );
}
