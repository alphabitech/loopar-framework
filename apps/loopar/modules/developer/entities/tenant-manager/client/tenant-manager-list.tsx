import { ListLayout } from '@loopar/list';
import loopar, { useRealtime } from "loopar";
import DragToggle from "./DragToggle.tsx";
import { TenantManagerListContext } from "./tenant-manager-context";
import { createEffect, createSignal, For, onSettled, Show, useContext } from "solid-js";

import { Avatar } from "@cn/components/ui/avatar";

import { Link } from "@link";
import { Button, buttonVariants } from "@cn/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@cn/components/ui/dropdown-menu";
import { Settings2Icon, EllipsisIcon, HardDrive, RefreshCw, Hammer, PackageIcon, RocketIcon, ChevronDown, RotateCcw, Trash2, DatabaseIcon } from '@@tools/icons';

import { cn } from "@cn/lib/utils";

import { useDialogContext } from "@dialog-context";
import { useTable } from "@@table/table-context";
import { useWorkspace } from "@workspace/workspace-context";
import { __ } from "loopar";

const tenantStatus = (row?, site?) => row.status != "online" || site == row.name;

function TenantManagerListProvider(props: { children?: any }) {
  const [updateRows, setUpdateRows] = createSignal<string[]>([], { ownedWrite: true });
  // tenant → its running migration job ({ type, step, … }), followed by polling.
  const [migrations, setMigrations] = createSignal<Record<string, any>>({}, { ownedWrite: true });

  const follow = (name: string, job: any) => setMigrations((prev) => ({ ...prev, [name]: job }));

  createEffect(
    () => Object.entries(migrations()).filter(([, job]) => job && !job.finishedAt).map(([name]) => name).join("|"),
    (key) => {
      if (!key) return;
      const running = key.split("|");
      const timer = setInterval(() => {
        for (const name of running) {
          loopar.call("Tenant Manager", "migrationStatus", {
            query: { name },
            freeze: false,
            success: (res?) => {
              const job = res?.job;
              if (!job?.finishedAt) return follow(name, job);
              setMigrations((prev) => { const next = { ...prev }; delete next[name]; return next; });
              migrationFinished(name, job);
              loopar.refresh();
            },
            error: () => {},
          });
        }
      }, 2000);
      return () => clearInterval(timer);
    },
  );

  return (
    <TenantManagerListContext value={{ updateRows, setUpdateRows, migrations, follow }}>
      {props.children}
    </TenantManagerListContext>
  );
}

const tenantBaseUrl = (row?) => {
  const domain = row.domain || `${row.name}.localhost`;
  const isLocal = domain === 'localhost' || domain.endsWith('.localhost');
  return `${isLocal ? 'http' : 'https'}://${domain}`;
}

/**
 * Open a tenant in a new tab. The server decides the destination: its /desk
 * when installed, or the tokened install link while setup is pending (the
 * setup wizard rejects remote clients without the token). The tab is opened
 * synchronously so popup blockers don't eat it, then pointed at the URL.
 */
const openTenant = (row?) => {
  const win = window.open('', '_blank');
  loopar.call("Tenant Manager", "openUrl", {
    query: { name: row.name },
    freeze: false,
    success: (res?) => {
      const url = res?.url || `${tenantBaseUrl(row)}/desk`;
      if (win) { win.opener = null; win.location.href = url; }
      else window.location.href = url;
    },
    error: (message?) => {
      win?.close();
      loopar.throw(message);
    },
  });
}

const ENGINE_LABELS = { sqlite: "SQLite", postgres: "PostgreSQL", mysql: "MySQL", mariadb: "MariaDB", mssql: "SQL Server" };

/** "records Customer 1000/3000" → readable progress of a migration job. */
const migrationStepLabel = (job?) => {
  const step = String(job?.step || "starting");
  if (step === "safety") return __("Backing up…");
  if (step === "connecting") return __("Connecting…");
  if (step === "verify") return __("Checking…");
  if (step.startsWith("structure")) return `${__("Creating tables")} ${step.split(" ")[1] || ""}`;
  if (step.startsWith("records")) return `${__("Copying records")} ${step.slice(8)}`;
  return __("Starting…");
};

function NameRender(props: { row: any }) {
  const dialog = useDialogContext();
  const ctx = useContext(TenantManagerListContext);
  const table = useTable();
  const workspace = useWorkspace();
  const row = () => props.row;
  const job = () => ctx?.migrations?.()?.[row().name];
  const disabled = () => tenantStatus(row(), workspace.__META__?.site);
  const to = () => `${tenantBaseUrl(row())}/desk`;

  return (
    <a
      class={cn(
        // Same look the desk Link gave this row (inline-flex + link variant).
        "cursor-pointer justify-normal p-2",
        buttonVariants({ variant: "link" }).replaceAll("text-primary", ""),
        "justify-start",
        disabled() && "opacity-50"
      )}
      href={to()}
      onClick={(e) => {
        e.preventDefault();
        if (dialog.inDialog) return table.toggleRowSelect(row());
        openTenant(row());
      }}
    >
      <Avatar>
        <div>
          <HardDrive
            class={cn(
              "aspect-square h-8 w-8 transition-all duration-300 ease-in hover:scale-105",
              row().status == "online" ? "text-green-500/70" : "text-red-500/70"
            )}
          />
        </div>
      </Avatar>
      <div class="flex flex-col items-start p-0 pl-3">
        <span class="flex items-center gap-2">
          {row().name.toUpperCase()}
          <Show when={!!Number(row().control_plane)}>
            <span class="rounded border border-primary/40 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-primary">
              {__("Control plane")}
            </span>
          </Show>
        </span>
        <span class="text-gray-500">{to()}</span>
        <Show when={row().db || job()}>
          <span class="flex items-center gap-1 text-xs text-muted-foreground">
            <DatabaseIcon class="h-3 w-3" />
            {ENGINE_LABELS[row().db] || row().db}
            <Show when={job()}>
              <span class="animate-pulse text-amber-500">
                · {job().type === "migration test" ? __("Testing migration") : __("Migrating")}: {migrationStepLabel(job())}
              </span>
            </Show>
          </span>
        </Show>
      </div>
    </a>
  );
}

const sendAction = (action?, name?, confirm=true, onComplete?) => {
  const doAction = () => {
    loopar.call("Tenant Manager", action, {
      query: { name },
      success: () => {
        onComplete?.(true);
        loopar.refresh();
      },
      error: (message?) => {
        onComplete?.(false);
        loopar.refresh();
        loopar.throw(message)
      },
      freeze: false
    });
  }

  if(confirm){
    loopar.confirm(`Are you sure you want to ${action} ${name}?`, () => {
      doAction();
    }, () => {
      onComplete?.(false);
    });
  }else{
    doAction();
  }
}

const DANGER = {
  reset: {
    title: "Reset",
    describe: (name?) => `Drops ${name}'s database and forgets its connection and installed apps. ` +
      `The tenant (domain, websites, files) stays and opens the setup wizard again.`,
  },
  destroy: {
    title: "Delete",
    describe: (name?) => `Drops ${name}'s database and deletes sites/${name} from disk. This can't be undone.`,
  },
};

/** Destructive tenant action, confirmed by typing the tenant name. */
const dangerAction = (action?, name?, setUpdateRows?) => {
  const { title, describe } = DANGER[action];
  loopar.prompt({
    title: `${title} ${name}?`,
    label: `${describe(name)} Type "${name}" to confirm.`,
    placeholder: name,
    // The dialog runs `ok` before `validate`, so the name check lives here.
    ok: (value?) => {
      if ((value || "").trim() !== name) {
        return loopar.notify({ message: `${title} cancelled: the name did not match.`, type: "warning" });
      }
      setUpdateRows((prev) => [...prev, name]);
      sendAction(action, name, false, () => {
        setUpdateRows((prev) => prev.filter((n) => n != name));
      });
    },
  });
};

function Buttons(props: { row: any }) {
  const dialog = useDialogContext();
  const ctx = useContext(TenantManagerListContext);
  const row = () => props.row;
  const loading = () => ctx.updateRows().includes(row().name) || !!ctx.migrations()[row().name];

  return (
    <Show when={!dialog.inDialog}>
      <div class="flex flex-row items-center gap-0">
        <Button
          variant="outline"
          title={__("Restart — re-initializes the tenant (fresh re-init, picks up code/env changes)")}
          disabled={row().status != "online" || loading()}
          onClick={(e) => {
            e.preventDefault();
            ctx.setUpdateRows((prev) => [...prev, row().name]);
            sendAction("restart", row().name, true, () => {
              ctx.setUpdateRows((prev) => prev.filter((name) => name != row().name));
            });
          }}
        >
          <RefreshCw class={cn("text-blue-500/70", loading() && "animate-spin")} />
        </Button>
        <Link to={`update?name=${row().name}&app=${row().app}`} variant="outline" title={__("Settings")}>
          <Settings2Icon class="text-blue-500" />
        </Link>
        <DangerMenu row={row()} loading={loading()} setUpdateRows={ctx.setUpdateRows} follow={ctx.follow} />
      </div>
    </Show>
  );
}

function DangerMenu(props: { row: any; loading: boolean; setUpdateRows: any; follow: any }) {
  const workspace = useWorkspace();
  const isSelf = () => props.row.name === workspace.__META__?.site;
  // Control-plane tenants and the current workspace: the server refuses to reset/delete them.
  const locked = () => !!Number(props.row.control_plane) || isSelf();

  return (
    <DropdownMenu placement="bottom-end">
      <DropdownMenuTrigger as={Button} variant="outline" disabled={props.loading} title={__("Database, reset or delete")}>
        <EllipsisIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent class="w-60">
        {/* The workspace serving this page can't close itself mid-migration. */}
        <DropdownMenuItem disabled={isSelf()} onSelect={() => migrateDatabase(props.row, props.follow)}>
          <DatabaseIcon class="mr-2 h-4 w-4 text-blue-500" /> {__("Migrate database…")}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={locked()} onSelect={() => dangerAction("reset", props.row.name, props.setUpdateRows)}>
          <RotateCcw class="mr-2 h-4 w-4 text-amber-500" /> {__("Reset (drop database)")}
        </DropdownMenuItem>
        <DropdownMenuItem disabled={locked()} onSelect={() => dangerAction("destroy", props.row.name, props.setUpdateRows)} class="text-red-500">
          <Trash2 class="mr-2 h-4 w-4" /> {__("Delete tenant")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const fieldClass = "w-full rounded border border-border bg-background px-2 py-1.5 text-sm text-foreground";
const DEFAULT_PORTS = { postgres: "5432", mysql: "3306", mariadb: "3306" };

/**
 * Target of a migration. The dialog's buttons read `state`, which this
 * component keeps in sync (the dialog API has no form-value channel).
 */
function MigrateDatabaseForm(props: { row: any; state: Record<string, any> }) {
  const initial = { db_dialect: "postgres", db_host: "localhost", db_port: "", db_user: "", db_password: "", db_name: "" };
  const [values, setValues] = createSignal<Record<string, string>>(initial, { ownedWrite: true });
  const [check, setCheck] = createSignal<any>(null, { ownedWrite: true }); // null | 'testing' | { ok, error }
  let current = initial;
  Object.assign(props.state, current);

  const set = (key: string) => (e: Event & { currentTarget: HTMLInputElement | HTMLSelectElement }) => {
    setCheck(null);
    current = { ...current, [key]: e.currentTarget.value };
    Object.assign(props.state, current);
    setValues(current);
  };

  const testConnection = (e: MouseEvent) => {
    e.preventDefault();
    setCheck("testing");
    loopar.call("Tenant Manager", "testDbConnection", {
      query: { name: props.row.name },
      body: current,
      freeze: false,
      success: (res?) => setCheck({ ok: !!res?.ok, error: res?.error }),
      error: (message?) => setCheck({ ok: false, error: message?.message || String(message) }),
    });
  };

  const Field = (p: { name: string; label: string; type?: string; placeholder?: string; autocomplete?: string }) => (
    <label class="block space-y-1">
      <span class="text-xs text-muted-foreground">{__(p.label)}</span>
      <input class={fieldClass} value={values()[p.name]} onInput={set(p.name)} type={p.type} placeholder={p.placeholder} autocomplete={p.autocomplete} />
    </label>
  );

  return (
    <div class="space-y-3 text-left">
      <p class="text-sm">
        {__("Moves")} <strong>{props.row.name}</strong> {__("from")} <strong>{ENGINE_LABELS[props.row.db] || props.row.db}</strong> {__("to a new, empty database. Its current database is kept as it is.")}
      </p>
      <label class="block space-y-1">
        <span class="text-xs text-muted-foreground">{__("Engine")}</span>
        <select class={fieldClass} value={values().db_dialect} onChange={set("db_dialect")}>
          <option value="postgres">PostgreSQL</option>
          <option value="mysql">MySQL</option>
          <option value="mariadb">MariaDB</option>
        </select>
      </label>
      <div class="grid grid-cols-3 gap-2">
        <div class="col-span-2"><Field name="db_host" label="Host" /></div>
        <Field name="db_port" label="Port" placeholder={DEFAULT_PORTS[values().db_dialect]} />
      </div>
      <div class="grid grid-cols-2 gap-2">
        <Field name="db_user" label="User" autocomplete="off" />
        <Field name="db_password" label="Password" type="password" autocomplete="new-password" />
      </div>
      <Field name="db_name" label="Database" placeholder={__("Generated (db_…)")} />
      <div class="flex items-center gap-3">
        <Button variant="outline" size="sm" onClick={testConnection} disabled={check() === "testing"}>
          {check() === "testing" ? __("Testing…") : __("Test connection")}
        </Button>
        <Show when={check() && check() !== "testing"}>
          <span class={cn("text-xs", check().ok ? "text-green-600" : "text-red-500")}>
            {check().ok ? __("The server can be reached.") : check().error}
          </span>
        </Show>
      </div>
      <p class="text-xs text-muted-foreground">
        {__("Test migration copies everything into the target, checks it and drops the copy: the tenant keeps working. Migrate takes a backup first, closes the tenant for maintenance while its records are copied, then opens it on the new database.")}
      </p>
    </div>
  );
}

function startMigration(row?, state?, test?, follow?) {
  loopar.call("Tenant Manager", "migrateDatabase", {
    query: { name: row.name },
    body: { ...state, test: test ? 1 : 0 },
    freeze: false,
    success: (res?) => {
      follow(row.name, res?.job || { step: "starting", type: test ? "migration test" : "migration" });
      loopar.notify({ message: test ? __("Migration test started.") : __("Migration started."), type: "info" });
    },
    error: (message?) => loopar.throw(message),
  });
}

function migrateDatabase(row?, follow?) {
  const state: Record<string, any> = {};
  loopar.dialog({
    type: "confirm",
    title: `${__("Migrate database of")} ${row.name}`,
    content: () => <MigrateDatabaseForm row={row} state={state} />,
    size: "md",
    buttons: [
      { name: "cancel", text: "Cancel", variant: "secondary", dismiss: true, onClick: () => {} },
      { name: "test", text: "Test migration", variant: "outline", dismiss: true, onClick: () => startMigration(row, { ...state }, true, follow) },
      {
        name: "migrate", text: "Migrate", variant: "default", dismiss: true,
        onClick: () => {
          const values = { ...state };
          loopar.confirm(
            `${row.name} ${__("will be closed for maintenance while its records are copied, then open on the new database. Continue?")}`,
            () => startMigration(row, values, false, follow),
          );
        },
      },
    ],
  });
}

/** Result of a finished migration job: a toast, or the values the target rejected. */
function migrationFinished(name?, job?) {
  const test = job.type === "migration test";
  if (job.ok) {
    const r: Record<string, any> = job.result || {};
    const summary = `${r.tables ?? "?"} ${__("tables")}, ${r.records ?? "?"} ${__("records")}`;
    loopar.notify({
      message: test
        ? `${name}: ${__("migration test passed")} (${summary}). ${__("Nothing was changed.")}`
        : `${name} ${__("now runs on")} ${ENGINE_LABELS[r.to] || r.to} (${summary}).`,
      type: "success",
    });
    if (r.warnings?.length) {
      loopar.dialog({ type: "info", title: `${name}: ${__("notes")}`, content: () => <IssueList lines={r.warnings} />, size: "lg" });
    }
    return;
  }
  if (job.issues?.length) {
    loopar.dialog({
      type: "error",
      title: `${name}: ${test ? __("migration test failed") : __("migration failed")}`,
      content: () => <IssueList message={job.error} issues={job.issues} />,
      size: "lg",
    });
    return;
  }
  loopar.notify({ message: `${name}: ${job.error || __("the migration failed")}`, type: "error" });
}

function IssueList(props: { message?: string; issues?: any[]; lines?: string[] }) {
  return (
    <div class="space-y-2 text-left text-sm">
      <Show when={props.message}><p>{props.message}</p></Show>
      <Show when={props.issues?.length}>
        <div class="max-h-80 overflow-auto rounded border border-border">
          <table class="w-full text-xs">
            <thead class="bg-muted/50 text-left">
              <tr><th class="p-1.5">{__("Table")}</th><th class="p-1.5">{__("Field")}</th><th class="p-1.5">{__("Record")}</th><th class="p-1.5">{__("Value")}</th><th class="p-1.5">{__("Problem")}</th></tr>
            </thead>
            <tbody>
              <For each={props.issues}>{(i: any) => (
                <tr class="border-t border-border">
                  <td class="p-1.5">{i.table}</td><td class="p-1.5">{i.column}</td><td class="p-1.5">{String(i.row ?? "")}</td>
                  <td class="p-1.5 font-mono">{i.value}</td><td class="p-1.5">{i.problem}</td>
                </tr>
              )}</For>
            </tbody>
          </table>
        </div>
      </Show>
      <For each={props.lines || []}>{(l) => <p class="text-xs text-muted-foreground">{l}</p>}</For>
    </div>
  );
}

// One deploy control. Primary click deploys the watcher's latest build (from
// build/staging — fast). The dropdown offers the same, plus a full rebuild +
// deploy (compressed, from scratch). Both are self-contained deploys — neither
// is a step that needs the other.
function DeployButton() {
  const [build, setBuild] = createSignal<Record<string, any>>({ state: 'idle' }, { ownedWrite: true });
  const notified = new Set<string>();

  const notifyResult = (job?) => {
    if (!job || (job.state !== 'completed' && job.state !== 'failed')) return;
    if (!job.id || notified.has(job.id)) return;
    notified.add(job.id);

    const what = job.scope === 'activate' ? 'Deploy' : 'Build';
    if (job.state === 'completed') {
      loopar.notify({ message: `${what} completed. Production tenants reloaded.`, type: "success" });
    } else {
      loopar.notify({
        message: `${what} failed${job.exitCode != null ? ` (exit ${job.exitCode})` : ''}. Check server logs.`,
        type: "error",
      });
    }
  };

  // Sync from an actionBuildStatus response. Used on mount and as a polling
  // fallback: if the realtime socket drops mid-build, the completion event is
  // lost and the button would hang on "Deploying…" forever.
  const applyStatus = (res?, { notify = true }: Record<string, any> = {}) => {
    if (!res || typeof res !== 'object') return;
    const b = res.build;
    if (b && b.state === 'running' && b.scope !== 'install') {
      setBuild(b);
      return;
    }
    const last = Array.isArray(res.history) ? res.history.find((h) => h.scope !== 'install') : null;
    if (last) {
      if (notify) notifyResult(last);
      else if (last.id) notified.add(last.id);
    }
    setBuild({ state: 'idle' });
  };

  onSettled(() => {
    loopar.call("Tenant Manager", "buildStatus", {
      freeze: false,
      success: (res?) => applyStatus(res, { notify: false }),
      error: () => {},
    });
  });

  useRealtime("buildStatus", (payload) => {
    if (!payload?.build) return;
    const next = payload.build;
    if (next.scope === 'install') return;
    setBuild(next.state === 'running' ? next : { state: 'idle' });
    notifyResult(next);
  });

  // Polling fallback while a job runs — heals missed realtime events.
  createEffect(() => build().state === 'running', (running) => {
    if (!running) return;
    const timer = setInterval(() => {
      loopar.call("Tenant Manager", "buildStatus", {
        freeze: false,
        success: (res?) => applyStatus(res),
        error: () => {},
      });
    }, 5000);
    return () => clearInterval(timer);
  });

  const isRunning = () => build().state === 'running';
  const isBuilding = () => isRunning() && build().scope !== 'activate';

  const post = (action: string, scope: string) => {
    setBuild({ state: 'running', scope, startedAt: Date.now() });
    loopar.call("Tenant Manager", action, {
      freeze: false,
      success: (res?) => { if (res && res.build) setBuild(res.build); },
      error: (msg?) => { setBuild({ state: 'idle' }); loopar.throw(msg); },
    });
  };

  const deployStaging = () => {
    if (isRunning()) return;
    loopar.confirm("Deploy the latest build (from staging) and reload production tenants?", () => post('activate', 'activate'));
  };

  const fullRebuild = () => {
    if (isRunning()) return;
    loopar.confirm("Full rebuild (compressed) and deploy? Slower — rebuilds everything from scratch.", () => post('build', 'all'));
  };

  const variant = () => (isRunning() ? "outline" : "primeblue");
  const label = () => (isRunning() ? (isBuilding() ? 'Building…' : 'Deploying…') : 'Deploy');

  return (
    <div class="flex items-center">
      <Button
        variant={variant()}
        onClick={deployStaging}
        disabled={isRunning()}
        class="rounded-r-none"
        title={__("Deploy the latest watcher build (from staging) and reload tenants")}
      >
        <RocketIcon class={cn("mr-2", isRunning() && "animate-pulse")} />
        {label()}
      </Button>
      <DropdownMenu placement="bottom-end">
        <DropdownMenuTrigger as={Button} variant={variant()} disabled={isRunning()} class="rounded-l-none border-l border-white/20 px-2" title={__("Deploy options")}>
          <ChevronDown class="h-4 w-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent class="w-60">
          <DropdownMenuItem onSelect={deployStaging}>
            <RocketIcon class="mr-2 h-4 w-4" /> {__("Deploy (from staging — fast)")}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={fullRebuild}>
            <Hammer class="mr-2 h-4 w-4" /> {__("Full rebuild & deploy")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

function InstallButton() {
  const [running, setRunning] = createSignal(false, { ownedWrite: true });
  const notified = new Set<string>();

  const notifyResult = (job?) => {
    if (!job || job.scope !== 'install') return;
    if (!job.id || notified.has(job.id)) return;
    if (job.state === 'completed') {
      notified.add(job.id);
      loopar.notify({ message: "Dependencies installed. You can build now.", type: "success" });
    } else if (job.state === 'failed') {
      notified.add(job.id);
      loopar.notify({
        message: `Install failed${job.exitCode != null ? ` (exit ${job.exitCode})` : ''}. Check server logs.`,
        type: "error",
      });
    }
  };

  useRealtime("buildStatus", (payload) => {
    const b = payload?.build;
    if (!b || b.scope !== 'install') return;
    setRunning(b.state === 'running');
    notifyResult(b);
  });

  // Polling fallback — same rationale as DeployButton: don't hang on
  // "Installing…" if the completion event is missed.
  createEffect(running, (on) => {
    if (!on) return;
    const timer = setInterval(() => {
      loopar.call("Tenant Manager", "buildStatus", {
        freeze: false,
        success: (res?) => {
          const b = res?.build;
          if (b && b.state === 'running' && b.scope === 'install') return; // still going
          const last = Array.isArray(res?.history) ? res.history.find((h) => h.scope === 'install') : null;
          if (last) notifyResult(last);
          setRunning(false);
        },
        error: () => {},
      });
    }, 5000);
    return () => clearInterval(timer);
  });

  const onClick = (e: MouseEvent) => {
    e.preventDefault();
    if (running()) return;
    loopar.confirm(
      "Run 'bun install' now? Installs new/updated dependencies from the lockfile. Run this when libraries changed, before building.",
      () => {
        setRunning(true);
        loopar.call("Tenant Manager", "install", {
          freeze: false,
          success: () => {},
          error: (msg?) => { setRunning(false); loopar.throw(msg); },
        });
      }
    );
  };

  return (
    <Button
      variant={running() ? "outline" : "secondary"}
      onClick={onClick}
      disabled={running()}
      title={__("Install dependencies (bun install) — run when libraries changed, before building")}
    >
      <PackageIcon class={cn("mr-2", running() && "animate-pulse")} />
      {running() ? "Installing…" : "Install"}
    </Button>
  );
}

function CoreModeToggle() {
  const [mode, setMode] = createSignal<string | null>(null, { ownedWrite: true });
  const [busy, setBusy] = createSignal(false, { ownedWrite: true });

  onSettled(() => {
    loopar.call("Tenant Manager", "coreStatus", {
      freeze: false,
      success: (res?) => setMode(res?.mode || 'development'),
      error: () => {},
    });
  });

  const flip = (isProd: boolean, revert?: () => void) => {
    const target = isProd ? 'production' : 'development';
    loopar.confirm(
      `Switch the CORE to ${target} and restart? Every tenant disconnects for a moment.` +
      (isProd ? ' Production serves the built dist — make sure you deployed.' : ''),
      () => {
        setBusy(true);
        loopar.call("Tenant Manager", isProd ? "coreProd" : "coreDev", {
          freeze: false,
          success: () => {
            setMode(target);
            setTimeout(() => {
              setBusy(false);
              window.location.reload();
            }, 2000);
          },
          error: (msg?) => { setBusy(false); revert?.(); loopar.throw(msg); },
        });
      },
      () => revert?.()
    );
  };

  return (
    <Show when={mode() !== null}>
      <DragToggle
        value={mode() === 'production'}
        site="__core__"
        disabled={busy()}
        onChange={flip}
        offLabel="Dev"
        onLabel="Prod"
        offColor="amber"
        onColor="blue"
        class="h-10"
      />
    </Show>
  );
}

const ACTIONS = {
  // Controls with their own state and dialogs: custom toolbar entries.
  coremode: { render: () => <CoreModeToggle /> },
  install: { render: () => <InstallButton /> },
  deploy: { render: () => <DeployButton /> },
};

export const config = { onlyList: true };

function TenantManagerList() {
  const ctx = useContext(TenantManagerListContext);

  const columns = (baseColumns: any[]) => [
    {
      data: { name: "name:" },
      render: (row) => <NameRender row={row} />,
    },
    {
      data: { name: "status:", label: "Status" },
      headProps: { class: "w-10 p-2 text-center" },
      cellProps: { class: "w-10 p-2 text-center" },
      render: (row) => (
        <DragToggle
          value={row.status == "online"}
          site={row.name}
          onChange={(isOnline, revert) => {
            ctx.setUpdateRows((prev) => [...prev, row.name]);
            sendAction(isOnline ? "start" : "stop", row.name, false, (ok) => {
              if (!ok) revert?.();
              ctx.setUpdateRows((prev) => prev.filter((name) => name != row.name));
            });
          }}
        />
      ),
    },
    ...baseColumns,
    {
      data: { label: () => <EllipsisIcon class="w-full" />, name: "actions" },
      headProps: { class: "w-10 p-2 text-center" },
      render: (row) => <Buttons row={row} />,
    },
  ];

  return <ListLayout actions={ACTIONS} columns={columns} />;
}

export default function TenantManagerMiddleware() {
  return (
    <TenantManagerListProvider>
      <TenantManagerList />
    </TenantManagerListProvider>
  );
}
