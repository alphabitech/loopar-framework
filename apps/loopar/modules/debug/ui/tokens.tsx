import { createSignal, For, Show } from "solid-js";
import { Button } from "@cn/components/ui/button";
import { KeyRoundIcon, Trash2Icon } from "@@tools/icons";
import { debugCall, useDebugData, fmtDateTime, Pill, Panel, Empty, Code, CopyButton, Select, fieldClass } from "./shared.tsx";
import { cn } from "@cn/lib/utils";
import { __ } from "loopar";

const origin = () => (typeof window !== "undefined" ? window.location.origin : "");

/** Bearer tokens for agents/scripts + how to call the API. */
export function ApiPanel() {
  const tokens = useDebugData("tokens", {});
  const [form, setForm] = createSignal({ label: "", scope: "read", days: "30" }, { ownedWrite: true });
  const [minted, setMinted] = createSignal<any>(null, { ownedWrite: true });
  const patch = (p: Record<string, string>) => setForm((f) => ({ ...f, ...p }));

  const create = async () => {
    try {
      const r = await debugCall("createToken", form());
      setMinted(r);
      setForm({ label: "", scope: "read", days: "30" });
      tokens.reload();
    } catch { /* toast shown */ }
  };

  const revoke = async (name: string) => {
    if (!window.confirm("Revoke this token? Anything using it stops working.")) return;
    try { await debugCall("revokeToken", { name }); tokens.reload(); } catch { /* toast shown */ }
  };

  const example = () => `curl -s ${origin()}/api/Debugger/manifest \\\n  -H "Authorization: Bearer ${minted()?.token || "ldbg_…"}"`;
  const exampleRun = () => `curl -s -X POST "${origin()}/api/Debugger/runTests?suite=unit&wait=120" \\\n  -H "Authorization: Bearer ${minted()?.token || "ldbg_…"}"`;
  const list = () => tokens.data?.tokens || [];

  return (
    <div class="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <Panel title={__("New token")}>
        <div class="space-y-3 text-sm">
          <p class="text-xs text-muted-foreground">
            {__("A debug token lets an agent or a script read this Debugger over")} <code>/api/Debugger/*</code> {__("without a browser session. It works only on these endpoints, for this tenant.")} <strong>{__("read")}</strong>{__(": requests, SQL, logs, errors, status, test results.")}
            <strong> {__("run")}</strong>{__(": also starts and stops test runs.")}
          </p>
          <div class="flex flex-wrap items-center gap-2">
            <input class={cn(fieldClass, "w-56")} placeholder={__("Label (e.g. Claude, CI)")} value={form().label} onInput={(e) => patch({ label: e.currentTarget.value })} />
            <Select value={form().scope} onChange={(v) => patch({ scope: v })} options={[{ value: "read", label: "read" }, { value: "run", label: "run" }]} />
            <Select value={form().days} onChange={(v) => patch({ days: v })} options={[{ value: "1", label: "1 day" }, { value: "7", label: "7 days" }, { value: "30", label: "30 days" }, { value: "90", label: "90 days" }, { value: "0", label: "never expires" }]} />
            <Button size="sm" disabled={!form().label.trim()} onClick={create}><KeyRoundIcon class="mr-1 h-3.5 w-3.5" />{__("Create")}</Button>
          </div>
          <Show when={minted()}>
            <div class="space-y-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 p-3">
              <div class="text-xs font-semibold">{__("Copy it now — it won't be shown again.")}</div>
              <div class="flex items-center gap-2">
                <code class="flex-1 break-all rounded bg-background px-2 py-1 font-mono text-xs">{minted().token}</code>
                <CopyButton text={minted().token} />
              </div>
            </div>
          </Show>
          <div>
            <div class="mb-1 flex items-center justify-between text-[11px] font-semibold text-muted-foreground"><span>{__("Start here")}</span><CopyButton text={example().replace(/\\\n\s+/g, "")} /></div>
            <Code>{example()}</Code>
          </div>
          <div>
            <div class="mb-1 flex items-center justify-between text-[11px] font-semibold text-muted-foreground"><span>{__("Run unit tests and wait for the result (run scope)")}</span><CopyButton text={exampleRun().replace(/\\\n\s+/g, "")} /></div>
            <Code>{exampleRun()}</Code>
          </div>
          <p class="text-xs text-muted-foreground">
            {__("Every response carries")} <code>X-Loopar-Debug: &lt;id&gt;</code>{__(": call any endpoint of the app, then")} <code>GET /api/Debugger/request?id=&lt;id&gt;</code> {__("for its SQL, logs and errors.")}
          </p>
        </div>
      </Panel>

      <Panel title={`Tokens · ${list().length}`} bodyClass="p-0">
        <Show when={list().length} fallback={<Empty>{__("No tokens yet.")}</Empty>}>
          <table class="w-full text-xs">
            <thead class="text-left text-muted-foreground">
              <tr class="border-b border-border"><th class="px-3 py-2 font-medium">{__("Label")}</th><th class="px-2 py-2 font-medium">{__("Scope")}</th><th class="px-2 py-2 font-medium">{__("Expires")}</th><th class="px-2 py-2 font-medium">{__("Last used")}</th><th class="px-2 py-2" /></tr>
            </thead>
            <tbody>
              <For each={list()}>{(t: any) => (
                <tr class="border-b border-border/60">
                  <td class="px-3 py-1.5">
                    <div class="font-medium">{t.label}</div>
                    <div class="font-mono text-[11px] text-muted-foreground">{t.token_hint}</div>
                  </td>
                  <td class="px-2 py-1.5"><Pill tone={t.scope === "run" ? "warning" : "info"}>{t.scope}</Pill></td>
                  <td class="px-2 py-1.5">
                    {t.disabled ? <Pill>{__("disabled")}</Pill> : t.expired ? <Pill tone="danger">{__("expired")}</Pill> : (t.expires_at ? fmtDateTime(t.expires_at) : "never")}
                  </td>
                  <td class="px-2 py-1.5 text-muted-foreground">{t.last_used_at ? `${fmtDateTime(t.last_used_at)}${t.last_used_ip ? ` · ${t.last_used_ip}` : ""}` : "never"}</td>
                  <td class="px-2 py-1.5 text-right">
                    <button type="button" title={__("Revoke")} class="rounded p-1 text-red-600 hover:bg-red-500/10" onClick={() => revoke(t.name)}><Trash2Icon class="h-3.5 w-3.5" /></button>
                  </td>
                </tr>
              )}</For>
            </tbody>
          </table>
        </Show>
      </Panel>
    </div>
  );
}
