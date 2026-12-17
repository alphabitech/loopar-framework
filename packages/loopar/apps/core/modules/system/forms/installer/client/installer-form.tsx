import { createMemo, createSignal, For, onSettled, Show } from 'solid-js';
import loopar from 'loopar';
import MetaComponent from '@meta-component';
import { Button } from '@cn/components/ui/button';
import { CheckIcon } from '@@tools/icons';
import { cn } from '@cn/lib/utils';
import { useForm } from '@loopar/form';
import { __ } from "loopar";
import { JobProgress } from '@@components/job-progress';
import type definition from '../installer.def.ts';

/** The browser's time zone and language, as installer defaults. */
function browserDefaults() {
  if (typeof window === 'undefined') return { time_zone: '', language: null };
  let time_zone = '';
  try { time_zone = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { /* old browser */ }
  const language: 'es' | 'en' = String(navigator.language || '').toLowerCase().startsWith('es') ? 'es' : 'en';
  return { time_zone, language };
}

const ENGINE_LABELS = {
  mysql: 'MySQL', mariadb: 'MariaDB', postgres: 'PostgreSQL', sqlite: 'SQLite', mssql: 'SQL Server',
};

/** 32 random bytes as hex: the nonce that signs this browser in after the install. */
function randomNonce() {
  const bytes = new Uint8Array(32);
  window.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * The install job ended well: this browser trades the job id and its nonce
 * for the Administrator's session and goes to the desk. If the claim isn't
 * accepted (expired, core restarted…) it lands where it always did: login.
 */
function enterWorkspace(job?, nonce?) {
  const fallback = job.result?.redirect || '/desk';
  if (!nonce) return window.location.replace(fallback);
  loopar.call('System', 'claimLogin', { body: { job: job.id, nonce }, freeze: false, notifyError: false })
    .then((r) => window.location.replace(r?.signed_in ? '/desk' : fallback))
    .catch(() => window.location.replace(fallback));
}

/** Writable field names inside a structure element. */
function fieldNames(element?, acc = []) {
  for (const child of element?.elements || []) {
    if (child.data?.name) acc.push(child.data.name);
    fieldNames(child, acc);
  }
  return acc;
}

type Step = { key: string; label: string; description: string; element: any; fields: string[] };

/**
 * Progress through the wizard. sm+: numbered steps with labels (completed ones
 * jump back). Phones: "Step n of N" over a segmented bar.
 */
function Stepper(props: { steps: Step[]; current: number; onSelect: (index: number) => void }) {
  return (
    <nav aria-label={__("Installation steps")} class="mb-8">
      <div class="space-y-2 sm:hidden">
        <p class="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {__("Step")} {props.current + 1} {__("of")} {props.steps.length}
        </p>
        <div class="flex gap-1.5">
          <For each={props.steps}>{(_, index) => (
            <span class={cn("h-1.5 flex-1 rounded-full", index() <= props.current ? "bg-primary" : "bg-muted")} />
          )}</For>
        </div>
      </div>

      <ol class="hidden items-center gap-3 sm:flex">
        <For each={props.steps}>{(step, index) => {
          const done = () => index() < props.current;
          const active = () => index() === props.current;
          return (
            <li class="flex flex-1 items-center gap-3 last:flex-none">
              <button
                type="button"
                disabled={!done()}
                aria-current={active() ? "step" : undefined}
                onClick={() => done() && props.onSelect(index())}
                class={cn("flex items-center gap-2 text-sm", done() ? "cursor-pointer" : "cursor-default")}
              >
                <span
                  class={cn(
                    "flex size-8 shrink-0 items-center justify-center rounded-full border text-sm font-medium transition-colors",
                    active() && "border-primary bg-primary text-primary-foreground",
                    done() && "border-primary text-primary",
                    !active() && !done() && "text-muted-foreground",
                  )}
                >
                  <Show when={done()} fallback={index() + 1}><CheckIcon class="size-4" /></Show>
                </span>
                <span class={cn("whitespace-nowrap", active() ? "font-medium" : "text-muted-foreground")}>{step.label}</span>
              </button>
              <Show when={index() < props.steps.length - 1}>
                <span class={cn("h-px flex-1 transition-colors", done() ? "bg-primary" : "bg-border")} />
              </Show>
            </li>
          );
        }}</For>
      </ol>
    </nav>
  );
}

/**
 * Install wizard: Database → Organization → Administrator. Each top-level
 * card of the Installer form is a step. Nothing is saved until Install: the
 * "Database" step only tests the connection, so the engine can be changed
 * until the very end, and the install applies connection + organization +
 * administrator in one atomic action.
 */
export default function InstallerForm() {
  const form = useForm<typeof definition>();
  const ctrl = form.ctrl;
  const data = (): Record<string, any> => ctrl.Document?.data || {};

  const steps = createMemo<Step[]>(() => (ctrl.__STRUCTURE__ || []).map((element, index) => ({
    key: element.node || element.data?.key || String(index),
    label: element.data?.label || `Step ${index + 1}`,
    description: element.data?.description || "",
    element,
    fields: fieldNames(element),
  })));

  const [current, setCurrent] = createSignal(0, { ownedWrite: true });
  // A db.config that already reaches its server (provisioned tenants) can be
  // kept: the step shows it instead of asking for credentials again.
  const [keepConnection, setKeepConnection] = createSignal(!!Number(data().connection_ready), { ownedWrite: true });
  const [busy, setBusy] = createSignal(false, { ownedWrite: true });
  // The install runs as a background job (System/install answers at once).
  const [job, setJob] = createSignal<any>(null, { ownedWrite: true });
  const [failed, setFailed] = createSignal(false, { ownedWrite: true });
  let nonce: string | null = null;

  onSettled(() => {
    const { time_zone, language } = browserDefaults();
    if (time_zone && !form.getValue?.('time_zone')) form.setValue?.('time_zone', time_zone);
    if (language && !form.getValue?.('language')) form.setValue?.('language', language);
  });

  const isDatabaseStep = (index: number) => steps()[index]?.fields.includes('db_dialect');
  const isLast = () => current() === steps().length - 1;

  const testConnection = async () => {
    const values = form.getFormValues();
    const body = Object.fromEntries(Object.entries(values).filter(([key, value]) => key.startsWith('db_') && value != null));
    await loopar.call('System', 'testConnection', { body, freeze: true });
  };

  const next = async () => {
    const index = current();
    const step = steps()[index];
    const skipFields = isDatabaseStep(index) && keepConnection();
    if (!skipFields && !(await ctrl.Form.trigger(step.fields))) return;

    setBusy(true);
    try {
      if (isDatabaseStep(index) && !keepConnection()) await testConnection();
      setCurrent(index + 1);
    } catch {
      // The request layer already showed the error; stay on this step.
    } finally {
      setBusy(false);
    }
  };

  const install = async () => {
    if (!(await ctrl.Form.trigger(steps()[current()].fields))) return;
    setBusy(true);
    setFailed(false);
    try {
      // Kept only in this browser; the server stores its hash.
      nonce = randomNonce();
      const response = await form.send({
        action: 'install',
        query: { app_name: 'loopar', connection: keepConnection() ? 'current' : 'new' },
        extra: { login_nonce: nonce },
      });
      if (response?.job) setJob(response.job);
    } catch {
      // Error shown by the request layer; the install was rolled back.
    } finally {
      setBusy(false);
    }
  };

  const engine = () => ENGINE_LABELS[data().db_dialect] || data().db_dialect;
  const server = () => (data().db_dialect === 'sqlite'
    ? 'local file'
    : [data().db_host, data().db_port].filter(Boolean).join(':'));

  // Installing: the job's progress replaces the steps. No user exists yet,
  // so it is read from System/job (polling), not from realtime.
  return (
    <Show
      when={!job()}
      fallback={
        <div class="w-full space-y-6">
          <header class="space-y-1">
            <h2 class="text-xl font-semibold tracking-tight">{failed() ? __("The installation failed") : __("Installing your workspace")}</h2>
            <p class="text-sm text-muted-foreground">
              {failed() ? __("Nothing is lost: check the log, go back and try again.") : __("This can take a few minutes. Keep this page open.")}
            </p>
          </header>
          <JobProgress
            job={job()}
            entity="System"
            realtime={false}
            closable={false}
            onEnd={(ended) => {
              if (ended.state === 'completed') setTimeout(() => enterWorkspace(ended, nonce), 1200);
              else setFailed(true);
            }}
          />
          <Show when={failed()}>
            <div class="flex justify-end">
              <Button type="button" variant="outline" onClick={() => { setJob(null); setFailed(false); }}>
                {__("Back to the installer")}
              </Button>
            </div>
          </Show>
        </div>
      }
    >
      <div class="w-full">
        <Stepper steps={steps()} current={current()} onSelect={setCurrent} />

        <For each={steps()}>{(step, index) => (
          <section class={cn("space-y-6", index() !== current() && "hidden")}>
            <header class="space-y-1">
              <h2 class="text-xl font-semibold tracking-tight">{step.label}</h2>
              <Show when={step.description}><p class="text-sm text-muted-foreground">{step.description}</p></Show>
            </header>
            <Show
              when={isDatabaseStep(index()) && keepConnection()}
              fallback={<MetaComponent elements={step.element.elements} parent={ctrl} />}
            >
              <div class="space-y-3 rounded-lg border bg-muted/40 p-4">
                <p class="text-sm">
                  {__("This workspace already has a database connection:")} <strong>{engine()}</strong>
                  <Show when={server()}> {__("on")} <strong>{server()}</strong></Show>.
                </p>
                <Button type="button" variant="outline" size="sm" onClick={() => setKeepConnection(false)}>
                  {__("Use another connection")}
                </Button>
              </div>
            </Show>
          </section>
        )}</For>

        <div class="mt-8 flex flex-col-reverse gap-2 border-t pt-6 sm:flex-row sm:justify-between">
          <Button
            type="button"
            variant="ghost"
            class={cn(current() === 0 && "invisible")}
            disabled={current() === 0 || busy()}
            onClick={() => setCurrent(current() - 1)}
          >
            {__("Back")}
          </Button>
          <Show
            when={isLast()}
            fallback={
              <Button type="button" disabled={busy()} onClick={next}>
                {isDatabaseStep(current()) && !keepConnection() ? __('Test connection and continue') : __('Continue')}
              </Button>
            }
          >
            <Button type="button" variant="destructive" disabled={busy()} onClick={install}>{__("Install")}</Button>
          </Show>
        </div>
      </div>
    </Show>
  );
}
