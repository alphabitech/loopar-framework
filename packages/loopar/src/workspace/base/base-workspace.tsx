import { createSignal, For, onSettled, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import BaseDialog, {Prompt} from "@dialog";
import { Notify as Toasts, notify } from "./notify";
import { useWorkspace, WorkspaceProviderContext } from "@workspace/workspace-context";
import loopar from "loopar";
import Emitter from '@services/emitter/emitter';
import { Loader2Icon } from "@@tools/icons";
import { __ } from "@global/i18n";

const Notify = () => {
  const workspace = useWorkspace();
  return <Toasts theme={workspace.theme} />;
};

const formatBytes = (n = 0) => {
  const units = ["B", "KB", "MB", "GB"];
  let i = 0;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
  return `${n.toFixed(i ? 1 : 0)} ${units[i]}`;
};

/**
 * Screen lock while a request runs. A request that sends files reports its
 * progress (`freeze-progress`: { loaded, total }): the lock then shows how much
 * went up, and "Processing…" once it is all on the server.
 */
const Loading = () => {
  const [loading, setLoading] = createSignal(false);
  const [progress, setProgress] = createSignal<any>(null);

  onSettled(() => {
    const handleLoading = (freeze?) => {
      setLoading(!!freeze);
      if (!freeze) setProgress(null);
    };
    const handleProgress = (value?) => setProgress(value);

    Emitter.on('freeze', handleLoading);
    Emitter.on('freeze-progress', handleProgress);
    return () => {
      Emitter.off('freeze', handleLoading);
      Emitter.off('freeze-progress', handleProgress);
    };
  });

  const percent = () => {
    const p = progress();
    return p?.total ? Math.min(100, Math.round((p.loaded / p.total) * 100)) : null;
  };

  return (
    <Show when={loading()}>
      <div
        style={{ "z-index": 1000 }}
        class="fixed backdrop-blur-sm top-0 left-0 w-full h-full transition-all ease-in-out duration-600"
      >
        <div class="flex flex-col justify-center items-center gap-3 w-full h-full">
          <Loader2Icon class="text-slate-500 w-10 h-10 animate-spin" />
          <Show when={percent() !== null}>
            <div class="flex w-64 flex-col items-center gap-1.5 rounded-lg border bg-card/90 px-4 py-3 text-sm shadow" role="progressbar" aria-valuenow={percent()} aria-valuemin={0} aria-valuemax={100}>
              <span class="font-medium">
                {percent() < 100 ? `${__("Uploading files")} ${percent()}%` : __("Processing…")}
              </span>
              <div class="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                <div class="h-full rounded-full bg-primary transition-[width] duration-200" style={{ width: `${percent()}%` }} />
              </div>
              <span class="text-xs text-muted-foreground">{formatBytes(progress().loaded)} / {formatBytes(progress().total)}</span>
            </div>
          </Show>
        </div>
      </div>
    </Show>
  );
};

/** Dialogs (loopar.dialog / confirm / prompt) and toasts (loopar.notify) of the page. */
export function DialogContextProvider() {
  const [dialogs, setDialogs] = createSignal<Record<string, any>>({});
  const all: Record<string, any> = {};
  const workspace = useWorkspace();

  const setDialog = (dialog?) => {
    all[dialog.id] = dialog;
    setDialogs({ ...all });
  };

  const setNotify = ({ title, message, type = "info", timeout = 5000 }: Record<string, any>) => {
    const description = typeof message === "string" ? <span innerHTML={message} /> : message;

    notify((toast) => (toast[type] || toast)(title || loopar.utils.Capitalize(type), {
      description,
      duration: timeout,
      theme: workspace.theme,
    }));
  };

  const Dialog = (_dialog?) => {
    const dialog = { ..._dialog };
    dialog.id ??= typeof dialog.message === "string" ? dialog.message : dialog.title;
    dialog.open = dialog.open !== false;
    setDialog(dialog);
  };

  const setDialogOpen = (id?, open?) => {
    const current = all[id];
    current && (current.open = open);
    setDialogs({ ...all });
  };

  onSettled(() => {
    Emitter.on('notify', setNotify);
    Emitter.on('dialog', Dialog);
    Emitter.on('handle-open-close-dialog', setDialogOpen);

    return () => {
      Emitter.off('notify', setNotify);
      Emitter.off('dialog', Dialog);
      Emitter.off('handle-open-close-dialog', setDialogOpen);
    };
  });

  return (
    <For each={Object.values(dialogs()).filter(d => d.open)} keyed={(d: any) => d.id}>
      {(dialog) => (
        <Show when={dialog().type === "prompt"} fallback={<BaseDialog {...dialog()} open={dialog().open} />}>
          <Prompt {...dialog()} open={dialog().open} size={dialog().size || "sm"} />
        </Show>
      )}
    </For>
  );
}

export default function BaseWorkspace(props: { activePage?: string; webApp?: any; menuData?: any; children?: JSX.Element }) {
  const workspace = useWorkspace();

  onSettled(() => {
    // Accepts an optional payload. loopar.reload() invokes it with
    // { force: true } to invalidate the meta cache before the refetch
    // (preloaded=false => complete meta). loopar.refresh() invokes it
    // without payload (soft refetch, maintains cache).
    const handleRefresh = (opts?) => workspace.refresh(opts);
    Emitter.on('refresh', handleRefresh);
    return () => Emitter.off('refresh', handleRefresh);
  });

  const activePage = () => workspace.activePage || props.activePage || "";

  // The page's dialogs belong to the page: a new page starts without them.
  const KeyedDialogs = () => (
    <For each={[activePage()]}>{() => <DialogContextProvider />}</For>
  );

  return (
    <>
      <KeyedDialogs />
      {/* Outside the keyed dialogs: a Toaster remounted on every navigation
          makes sonner replay the toasts it never got to dismiss. */}
      <Notify />
      <Loading />
      <WorkspaceProviderContext
        value={Object.create(workspace, {
          webApp: { get: () => props.webApp || {} },
          activePage: { get: activePage },
        })}
      >
        {props.children}
      </WorkspaceProviderContext>
    </>
  );
}
