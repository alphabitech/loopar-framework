import { useState, useEffect, useMemo, useRef } from "react";
import BaseDialog, {Prompt} from "@dialog";
import { Notify as Toasts, notify } from "./notify";
import { useWorkspace, WorkspaceProviderContext } from "@workspace/workspace-context";
import loopar from "loopar";
import { DIALOG_EXIT_MS } from "@cn/components/ui/dialog";
import Emitter from '@services/emitter/emitter';
import { Loader2Icon } from "lucide-react";
import { __ } from "@global/i18n";

const Notify = () => {
  const { theme } = useWorkspace();
  return <Toasts theme={theme} />;
}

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
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(null);

  useEffect(() => {
    const handleLoading = (freeze?) => {
      setLoading(freeze);
      if (!freeze) setProgress(null);
    };
    const handleProgress = (value?) => setProgress(value);

    Emitter.on('freeze', handleLoading);
    Emitter.on('freeze-progress', handleProgress);
    return () => {
      Emitter.off('freeze', handleLoading);
      Emitter.off('freeze-progress', handleProgress);
    };
  }, []);

  const percent = progress?.total ? Math.min(100, Math.round((progress.loaded / progress.total) * 100)) : null;

  return loading ? (
    <div 
      style={{ zIndex: 1000 }}
      className="fixed backdrop-blur-sm top-0 left-0 w-full h-full transition-all ease-in-out duration-600"
    >
      <div className="flex flex-col justify-center items-center gap-3 w-full h-full">
        <Loader2Icon className="text-slate-500 w-10 h-10 animate-spin" />
        {percent !== null && (
          <div className="flex w-64 flex-col items-center gap-1.5 rounded-lg border bg-card/90 px-4 py-3 text-sm shadow" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
            <span className="font-medium">
              {percent < 100 ? `${__("Uploading files")} ${percent}%` : __("Processing…")}
            </span>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-primary transition-[width] duration-200" style={{ width: `${percent}%` }} />
            </div>
            <span className="text-xs text-muted-foreground">{formatBytes(progress.loaded)} / {formatBytes(progress.total)}</span>
          </div>
        )}
      </div>
    </div>
  ) : null;
};

export function DialogContextProvider() {
  const [dialogs, setDialogs] = useState<Record<string, any>>({});
  const dialogsRef = useRef<Record<string, any>>({});
  const instances = useRef(0);
  const { theme } = useWorkspace();

  const handleSetDialogs = (dialogs?) => {
    setDialogs(dialogs);
  }

  const setDialog = (dialog?) => {
    // Opened again under the same id, it is a new dialog (its fields start over), even if the last one is still going out.
    const current = dialogsRef.current[dialog.id];
    dialog.instance = current?.open ? current.instance : ++instances.current;
    dialogsRef.current[dialog.id] = dialog;
    handleSetDialogs({ ...dialogsRef.current });
  }

  const setNotify = ({ title, message, type = "info", timeout = 5000 }: Record<string, any>) => {
    const description = typeof message === "string"
      ? <span dangerouslySetInnerHTML={{ __html: message }} />
      : message;

    notify((toast) => (toast[type] || toast)(title || loopar.utils.Capitalize(type), {
      description,
      duration: timeout,
      theme: theme
    }));
  }

  const Dialog = (_dialog?) => {
    const dialog = { ..._dialog };
    dialog.id ??= typeof dialog.message === "string" ? dialog.message : dialog.title;
    dialog.open = dialog.open !== false;

    setDialog(dialog);
  }

  const setDialogOpen = (id?, open?) => {
    const current = dialogsRef.current[id];
    if (current) {
      // Closing, it stays mounted until its exit animation ends.
      if (current.open && !open) {
        current.closing = true;
        setTimeout(() => {
          current.closing = false;
          handleSetDialogs({ ...dialogsRef.current });
        }, DIALOG_EXIT_MS);
      }
      current.open = open;
    }

    handleSetDialogs({ ...dialogsRef.current });
  }

  useEffect(() => {
    const handleNotify = (message?) => {
      setNotify(message);
    };

    const handleDialog = (dialog?) => {
      Dialog(dialog);
    };

    Emitter.on('notify', handleNotify);
    Emitter.on('dialog', handleDialog);
    Emitter.on('handle-open-close-dialog', setDialogOpen);
    
    return () => {
      Emitter.off('notify', handleNotify);
      Emitter.off('dialog', handleDialog);
      Emitter.off('handle-open-close-dialog', setDialogOpen);
    }
  }, []);

  return (
    <>
      {Object.values(dialogs).filter(d => d.open || d.closing).map(({ instance, closing, ...dialog }: Record<string, any>) => {
        return dialog.type === "prompt" ? (
          <Prompt {...dialog} key={instance} open={dialog.open} size={dialog.size || "sm"}/>
        ) : (
          <BaseDialog {...dialog} key={instance} open={dialog.open} />
        );
      })}
    </>
  );
}

export default function BaseWorkspace(props?) {
  const workspace = useWorkspace();
  // The listener is registered once: read the latest refresh through a ref.
  // Calling the first render's `workspace.refresh` refetched the initial
  // pathname, which lacks the query (`update` without `?name=`) → a new doc.
  const refreshRef = useRef(workspace.refresh);
  refreshRef.current = workspace.refresh;

  useEffect(() => {
    // Accepts an optional payload. loopar.reload() invokes it with
    // { force: true } to invalidate metaCacheRef 
    // before the refetch (preloaded=false => complete meta).
    // loopar.refresh() invokes it without payload (soft refetch, maintains cache).
    const handleRefresh = (opts?) => {
      refreshRef.current(opts);
    };

    Emitter.on('refresh', handleRefresh);

    return () => {
      Emitter.off('refresh', handleRefresh);
    }
  }, []);

  const activePage = workspace.activePage || props.activePage || "";
  // Kept while its inputs are the same: a new object on every render of the
  // workspace (e.g. the sidebar toggled) rendered every reader of it.
  const value = useMemo(
    () => ({ ...workspace, webApp: props.webApp || {}, activePage }),
    [workspace, props.webApp, activePage]
  );
  return (
    <>
      <DialogContextProvider key={activePage}/>
      {/* Outside the keyed provider: a Toaster remounted on every navigation
          makes sonner replay the toasts it never got to dismiss (a "saved"
          toast still on screen when the user navigated came back on each page). */}
      <Notify />
      <Loading/>
      <WorkspaceProviderContext.Provider value={value}>
        {props.children}
      </WorkspaceProviderContext.Provider>
    </>
  );
}
