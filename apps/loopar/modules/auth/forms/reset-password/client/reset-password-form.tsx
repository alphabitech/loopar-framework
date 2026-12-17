'use strict';

import { BareLayout } from '@loopar/form';
import { loopar } from 'loopar';
import { useEffect, useState } from "react";
import { ArrowRight, ArrowLeft } from "@@tools/icons";
import { SystemHeader } from "@workspace/system/system-shell";
import { useWorkspace } from '@workspace/workspace-context';
import {Link} from "@link"
import { __ } from "loopar";

const TokenError = ({ type }: Record<string, any>) => {
  const isExpired = type === "expired";

  return (
    <div className="flex flex-col gap-4">
      <SystemHeader
        title={isExpired ? __("This link has expired") : __("We couldn't verify this link")}
        description={isExpired
          ? __("Password reset links expire after 30 minutes, invitations after 72 hours. Request a new link, or ask whoever invited you to send the invitation again.")
          : __("It may have been used already or be incomplete. Request a new one to recover your account.")}
      />
      <Link
        variant="primary"
        className="w-full gap-1 justify-center"
        to="/auth/recoveryPasswordRequest"
        notControlled
      >
        {__("Request a new link")} <ArrowRight size={14} />
      </Link>
      <Link
        className="w-full gap-1 justify-center text-muted-foreground"
        variant="ghost"
        to="/auth/login"
        notControlled
      >
        <ArrowLeft size={14} /> {__("Back to login")}
      </Link>
    </div>
  );
};

const ResetPassword = ({ children }: Record<string, any>) => {
  const [status, setStatus] = useState("loading"); // loading | valid | expired | invalid
  const [purpose, setPurpose] = useState(null); // password-reset | invitation
  const {navigate} = useWorkspace()

  useEffect(() => {
    const checkToken = async () => {
      const token = new URLSearchParams(window.location.search).get("token");

      if (!token) {
        window.location.href = "/auth/recoveryPasswordRequest";
        return;
      }

      const res = await loopar.call("Auth", "validateResetToken", { query: { token } });

      setPurpose(res.purpose || null);
      setStatus(res.valid ? "valid" : res.reason);
    };

    checkToken();
  }, []);

  if (status === "loading") return null;
  if (status === "expired") return <TokenError type="expired" />;
  if (status === "invalid") return <TokenError type="invalid" />;

  return typeof children === "function" ? children({ purpose }) : children;
};

/**
 * The reset token travels in the URL; expose it as form data so the hidden
 * `token` field is submitted with the new password.
 */
export const config = {
  mapDocument: (Document?) => {
    const token = new URLSearchParams(global?.location?.search).get("token");
    return { ...Document, data: { ...Document?.data, token } };
  },
};

export default function ResetPasswordForm() {

  return (
    <ResetPassword>
      {({ purpose }: Record<string, any>) => (
        <>
          {/* An invitation: a new account choosing its first password. */}
          <SystemHeader
            title={purpose === "invitation" ? __("Welcome! Choose your password") : __("Choose a new password")}
            description={purpose === "invitation"
              ? __("Your account is ready. Enter a password twice; you'll use it with your user name to sign in.")
              : __("Enter it twice to confirm. You'll use it to sign in from now on.")}
          />
          <BareLayout />
        </>
      )}
    </ResetPassword>
  );
}
