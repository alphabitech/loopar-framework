'use strict';

import loopar, { __ } from "loopar";
import { useCallback, useEffect, useRef, useState } from "react";
import { useForm } from '@loopar/form';
import { Button } from "@cn/components/ui/button";
import { Loader2Icon, RefreshCcwDotIcon } from "lucide-react";
import { openJobProgress, useJobEvents, isActiveJob } from '@@components/job-progress';
import { AppCard } from '../../app-manager/client/app-manager-list';
import { AppHistory } from '../../app-manager/client/app-history';
import type definition from '../tenant-manager.def.ts';

const ENTITY = 'Tenant Manager';

/** The apps of the tenant being edited: the App Manager's cards, acting on that tenant. */
export function TenantApps() {
  const { getValue } = useForm<typeof definition>();
  const name = String(getValue('name') || '');
  const [state, setState] = useState<Record<string, any> | null>(null);
  const [error, setError] = useState('');
  const [job, setJob] = useState<Record<string, any> | null>(null);
  const asked = useRef(0);

  const call = useCallback((action: string, body = {}, options = {}) =>
    loopar.call(ENTITY, action, { query: { name }, body: { name, ...body }, freeze: false, ...options }), [name]);

  const read = useCallback(() => {
    if (!name) return;
    const turn = ++asked.current;
    call('apps', {}, { notifyError: false })
      .then((r) => { if (turn === asked.current) { setState(r); setError(''); } })
      .catch((e) => { if (turn === asked.current) setError(e?.message || __("Its apps could not be read")); });
  }, [name, call]);

  useEffect(() => { read(); }, [read]);

  // A job of this tenant, started here or in another window of this user.
  useJobEvents((event) => {
    if (event?.kind !== 'tenant-app' || event?.meta?.tenant !== name) return;
    if (isActiveJob(event)) return setJob(event);
    setJob(null);
    loopar.notify(`${event.title}: ${event.state === 'completed' ? __("done") : event.error || __("failed")}`, event.state === 'completed' ? 'success' : 'error');
    read();
  });

  if (!name) return <p className="text-sm text-muted-foreground">{__("Save the tenant first.")}</p>;

  const start = (action: string, body = {}) => call(action, body)
    .then((r) => {
      if (!r?.job) return;
      setJob(r.job);
      openJobProgress(r.job, { entity: ENTITY });
    })
    .catch(() => {}); // error already toasted by http.jsx

  const snapshot = __("A safety snapshot of the site is taken first.");
  const ask = (title: string, content: string, ok: () => void, slide = false) =>
    loopar.confirm({ title, content, slide, ...(slide ? { slideText: __("Slide to uninstall") } : {}), ok });

  const onCard = (app: string, action: string) => {
    if (action === 'install') return ask(`${__("Install")} ${app} ${__("in")} ${name}?`, snapshot, () => start('installApp', { app }));
    if (action === 'reinstall') return ask(`${__("Update")} ${app} ${__("in")} ${name}?`, snapshot, () => start('updateApp', { app }));
    if (action !== 'uninstall') return;
    call('appDependents', { app }).then(({ dependents = [] }: Record<string, any> = {}) => {
      const all = [...dependents, app];
      ask(`${__("Uninstall")} ${all.join(' → ')} ${__("in")} ${name}?`,
        `<strong class='text-red-500'>${__("All the data of these apps in this site will be deleted.")}</strong> ${snapshot}`,
        () => start('uninstallApp', { app, cascade: dependents.length ? 1 : 0 }), true);
    }).catch(() => {});
  };

  if (error) {
    return (
      <div className="flex items-center gap-3 rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-500 ring-1 ring-inset ring-red-500/25">
        <span className="min-w-0 flex-1 break-words">{error}</span>
        <Button type="button" size="sm" variant="secondary" className="h-8" onClick={read}>{__("Try again")}</Button>
      </div>
    );
  }
  if (!state) return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2Icon className="h-4 w-4 animate-spin" /> {__("Reading its apps…")}</p>;
  if (!state.installed) return <p className="text-sm text-muted-foreground">{__("This site is not installed yet: open it to run its setup.")}</p>;

  const outdated: string[] = state.outdated || [];
  return (
    <div className="space-y-4">
      {(job || outdated.length > 0) && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg bg-orange-500/10 px-3 py-2 text-sm ring-1 ring-inset ring-orange-500/25">
          <div className="min-w-0 flex-1">
            <span className="font-medium text-orange-500">{job ? job.title : __("Updates available")}</span>
            <span className="text-muted-foreground">{' · '}{job ? job.step : outdated.join(' → ')}</span>
          </div>
          {job ? (
            <Button type="button" size="sm" variant="secondary" className="h-8" onClick={() => openJobProgress(job, { entity: ENTITY })}>
              <Loader2Icon className="mr-1.5 h-4 w-4 animate-spin" /> {__("View")}
            </Button>
          ) : (
            <Button type="button" size="sm" className="h-8 bg-orange-500 text-white hover:bg-orange-500/80"
              onClick={() => ask(`${__("Update")} ${name}?`, `${outdated.join(' → ')}<br/><br/>${snapshot}`, () => start('updateApps'))}>
              <RefreshCcwDotIcon className="mr-1.5 h-4 w-4" /> {__("Update all")}
            </Button>
          )}
        </div>
      )}
      {state.managed_by && (
        <p className="text-xs text-muted-foreground">
          {__("Managed by")} {state.managed_by.name}. {__("Its apps are uninstalled only from its own desk: their data belongs to its owner.")}
        </p>
      )}
      <AppHistory entries={state.history} />
      <div className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(24rem,100%),1fr))]">
        {state.apps.map((app) => <AppCard key={app.folder} app={app} action={onCard} site canUninstall={!state.managed_by} />)}
      </div>
    </div>
  );
}
