import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Button } from "@cn/components/ui/button";
import { __ } from "@global/i18n";
import Input from "@input";
import BaseInput from "@base-input";

export default function Password(props?){
  const [visible, setVisible] = useState(false);
  const label = visible ? __("Hide password") : __("Show password");

  return (
    <Input
      {...props}
      type={visible ? "text" : "password"}
      endAdornment={
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="absolute right-1 top-1/2 h-8 w-8 -translate-y-1/2"
          aria-label={label}
          title={label}
          disabled={props.disabled || [1, "1", true, "true"].includes(props.data?.disabled)}
          onClick={() => setVisible((current) => !current)}
        >
          {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </Button>
      }
    />
  );
}

Password.metaFields = () => {
  return [
    ...BaseInput.metaFields(),
    {
      group: "form",
      elements: {
        secret: {
          element: SELECT,
          data: {
            label: "Storage",
            options: "encrypt\nhash",
            description:
              "encrypt (default): reversible, for credentials the system must send out (SMTP, API keys, tokens). " +
              "hash: one-way, for login passwords that are only verified.",
          },
        },
      },
    },
  ]
}