import { Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import fileManager from "@@file/file-manager";
import { useLetterhead } from "./record";

export function LetterheadBlock(props: { letterhead?: any; aside?: JSX.Element }) {
  const current = useLetterhead();
  const lh = () => (props.letterhead !== undefined ? props.letterhead : current());
  const logo = () => (fileManager.getMappedFiles(lh()?.logo) || []).find((f) => f?.src);
  const contact = () => [lh()?.phone, lh()?.email, lh()?.website].filter(Boolean);

  return (
    <Show when={lh()}>
      <header class="lp-letterhead">
        <div class="lp-letterhead-brand">
          <Show when={logo()}><img class="lp-letterhead-logo" src={logo().src} alt={lh().company_name || ""} /></Show>
          <div>
            <div class="lp-letterhead-name">{lh().company_name}</div>
            <Show when={lh().legal_name && lh().legal_name !== lh().company_name}><div class="lp-letterhead-muted">{lh().legal_name}</div></Show>
            <Show when={lh().tagline}><div class="lp-letterhead-muted">{lh().tagline}</div></Show>
          </div>
        </div>
        <div class="lp-letterhead-contact">
          {props.aside}
          <Show when={lh().address}><div class="lp-multiline">{lh().address}</div></Show>
          <Show when={contact().length > 0}><div>{contact().join(" · ")}</div></Show>
          <Show when={lh().tax_id}><div>{lh().tax_id_label || "Tax ID"}: {lh().tax_id}</div></Show>
        </div>
      </header>
    </Show>
  );
}

export function LetterheadFooter(props: { letterhead?: any }) {
  const current = useLetterhead();
  const lh = () => (props.letterhead !== undefined ? props.letterhead : current());
  return (
    <Show when={lh()?.footer}>
      <footer class="lp-letterhead-footer lp-multiline">{lh().footer}</footer>
    </Show>
  );
}
