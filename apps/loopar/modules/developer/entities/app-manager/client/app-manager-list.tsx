'use strict';

import { ListLayout, useList } from '@loopar/list';
import loopar from "loopar";
import { useEffect, useRef, useState } from "react";
import { AppHistory } from "./app-history";

import { Card } from '@cn/components/ui/card';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@cn/components/ui/dropdown-menu';
import { Popover, PopoverTrigger, PopoverContent } from "@cn/components/ui/popover";
import { cn } from "@cn/lib/utils";

import { titleize } from "inflection";
import {Link} from "@link"
import {Button} from "@cn/components/ui/button";
import { DynamicIcon } from "@icon";
import {
  PlusIcon,
  DownloadIcon,
  RefreshCcwDotIcon,
  FolderDownIcon,
  Trash2Icon,
  CheckCircle2Icon,
  PencilIcon,
  ArrowDownToLineIcon,
  ArrowUpFromLineIcon,
  GitBranchIcon,
  GitCommitHorizontalIcon,
  RotateCcwIcon,
  InfinityIcon,
  CloudUploadIcon,
  TriangleAlertIcon,
  LayoutTemplateIcon,
  Loader2Icon,
  MoreHorizontalIcon,
  NetworkIcon,
  DatabaseZapIcon,
  HistoryIcon,
  PinIcon,
  TagIcon,
  PackageIcon, EyeIcon, EyeOffIcon, ChevronDownIcon, CloudDownloadIcon
} from 'lucide-react';
import { AppDependencies } from './app-dependencies';
import { openJobProgress, useJobEvents, isActiveJob, shouldPoll } from '@@components/job-progress';
import { __ } from "loopar";
import { award } from "@context/permissions";

/**
 * Code work (git, versions, Get App, migrations) runs only on the control
 * plane tenant; elsewhere the server denies it and these hide (cosmetic).
 */
const canDo = (action?) => award('App Manager', action);

const fieldClass = "w-full rounded border border-border bg-background px-2 py-1.5 text-sm text-foreground";

/**
 * Publish form. The dialog's OK button reads `state`, which this component
 * keeps in sync (the dialog API has no form-value channel).
 */
function PublishForm({ appName, accounts, state }: Record<string, any>) {
  const initial = accounts[0];
  const [account, setAccount] = useState(initial.name);
  const current = accounts.find(a => a.name === account) || initial;
  const [owner, setOwner] = useState(current.username);
  const [repo, setRepo] = useState(appName);
  const [isPrivate, setIsPrivate] = useState(true);

  Object.assign(state, { account, owner, repo, private: isPrivate ? 1 : 0 });

  const owners = current.owners.length ? current.owners : [current.username];

  return (
    <div className="space-y-3 text-left">
      <label className="block space-y-1">
        <span className="text-xs text-muted-foreground">{__("Git account")}</span>
        <select className={fieldClass} value={account} onChange={(e) => {
          const next = accounts.find(a => a.name === e.target.value);
          setAccount(e.target.value);
          setOwner(next?.username || '');
        }}>
          {accounts.map(a => (
            <option key={a.name} value={a.name}>{a.name}{a.is_default ? ' (default)' : ''}</option>
          ))}
        </select>
      </label>
      <div className="flex items-end gap-2">
        <label className="block flex-1 space-y-1">
          <span className="text-xs text-muted-foreground">{__("Owner")}</span>
          <select className={fieldClass} value={owner} onChange={(e) => setOwner(e.target.value)}>
            {owners.map(o => <option key={o} value={o}>{o}</option>)}
          </select>
        </label>
        <span className="pb-2 text-muted-foreground">/</span>
        <label className="block flex-1 space-y-1">
          <span className="text-xs text-muted-foreground">{__("Repository")}</span>
          <input className={fieldClass} value={repo} onChange={(e) => setRepo(e.target.value)} />
        </label>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)} />
        {__("Private (only used when the repository is created)")}
      </label>
      <p className="text-xs text-muted-foreground">
        {__("If")} <code>{owner}/{repo}</code> {__("doesn't exist it will be created, then the app is committed and pushed.")}
      </p>
    </div>
  );
}

function compareVersion(a?, b?) {
  const pa = (a || '0.0.0').split('.').map(n => parseInt(n, 10) || 0);
  const pb = (b || '0.0.0').split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}

const TONES = {
  neutral: 'bg-muted/60 text-muted-foreground ring-border',
  green: 'bg-emerald-500/10 text-emerald-500 ring-emerald-500/25',
  amber: 'bg-amber-500/10 text-amber-500 ring-amber-500/25',
  yellow: 'bg-yellow-500/10 text-yellow-500 ring-yellow-500/25',
  orange: 'bg-orange-500/10 text-orange-500 ring-orange-500/25',
  blue: 'bg-blue-500/10 text-blue-400 ring-blue-500/25',
  violet: 'bg-violet-500/10 text-violet-400 ring-violet-500/25',
};

function Pill({ tone = 'neutral', dot = false, className = '', children }: Record<string, any>) {
  return (
    <span className={cn(
      'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset',
      TONES[tone], className
    )}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}

/** One segment of the git button group; tinted when it has pending work. */
function GitSegment({ icon: Icon, label, title, onClick, active, tone = 'blue' }: Record<string, any>) {
  const activeCls = {
    blue: 'bg-blue-500/10 text-blue-400',
    amber: 'bg-amber-500/10 text-amber-500',
    yellow: 'bg-yellow-500/10 text-yellow-500',
    violet: 'bg-violet-500/10 text-violet-400',
  }[tone];
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      className={cn(
        'inline-flex h-8 items-center gap-1.5 px-2.5 text-xs font-medium transition-colors hover:bg-accent hover:text-foreground',
        active ? activeCls : 'text-muted-foreground'
      )}
    >
      <Icon className="h-3.5 w-3.5" />
      <span className="hidden @[21rem]:inline">{label}</span>
    </button>
  );
}

/**
 * The repository in one button: it does what the state asks for — commit and
 * push local changes, pull what the remote has, push what's committed — and
 * its menu (the chevron) offers every git action, whatever the state. The
 * server still refuses what can't be done (push while behind, pull while dirty).
 */
function GitSync({ app, action, isFramework, isDirty, dirtyCount, ahead, behind, hasUpstream, canPull, canCommit, canPush }: Record<string, any>) {
  const who = isFramework ? 'framework' : app.name;
  const verbs = {
    commitPush: { key: 'commitPush', icon: ArrowUpFromLineIcon, label: __("Commit and push"), tone: 'amber',
      hint: `${dirtyCount} ${__("changed")}`, title: `${__("Commit the local changes of")} ${who} ${__("and push them")}`,
      run: () => action(app.name, 'commit', { push: true }), allowed: canCommit && canPush },
    commit: { key: 'commit', icon: GitCommitHorizontalIcon, label: __("Commit"), tone: 'amber',
      hint: dirtyCount ? `${dirtyCount} ${__("changed")}` : '', title: `${__("Commit the local changes of")} ${who}`,
      run: () => action(app.name, 'commit'), allowed: canCommit },
    pull: { key: 'pull', icon: ArrowDownToLineIcon, label: __("Pull"), tone: 'yellow',
      hint: behind ? `↓${behind}` : '', title: `${__("Bring what the remote has for")} ${who}`,
      run: () => action(app.name, 'pull'), allowed: canPull },
    push: { key: 'push', icon: ArrowUpFromLineIcon, label: __("Push"), tone: 'blue',
      hint: ahead ? `↑${ahead}` : '', title: `${__("Send the commits of")} ${who} ${__("to the remote")}`,
      run: () => action(app.name, 'push'), allowed: canPush },
  };

  // What the state asks for. Local changes first (a pull refuses a dirty tree);
  // commit and push together unless the remote is ahead (the push would fail).
  const pick = () => {
    if (isDirty) return behind > 0 || !hasUpstream ? verbs.commit : verbs.commitPush;
    if (behind > 0) return verbs.pull;
    if (ahead > 0 || !hasUpstream) return verbs.push;
    return null;
  };
  const due = pick();
  const primary = (due?.allowed ? due : null) || [verbs.pull, verbs.commit, verbs.push].find((v) => v.allowed);
  const pending = !!due && primary === due;

  const toneCls = {
    blue: 'bg-blue-500/10 text-blue-400',
    amber: 'bg-amber-500/10 text-amber-500',
    yellow: 'bg-yellow-500/10 text-yellow-500',
  }[primary.tone];
  const PrimaryIcon = primary.icon;
  const menu = [verbs.commitPush, verbs.commit, verbs.pull, verbs.push].filter((v) => v.allowed);

  return (
    <div className={cn('inline-flex h-8 items-stretch overflow-hidden rounded-md ring-1 ring-inset ring-border', pending ? toneCls : 'text-muted-foreground')}>
      <button type="button" onClick={primary.run} title={primary.title}
        className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 text-xs font-medium transition-colors hover:bg-accent hover:text-foreground">
        <PrimaryIcon className="h-3.5 w-3.5" />
        <span className="hidden @[17rem]:inline">{pending ? primary.label : __("Synced")}</span>
        {pending && primary.hint && <span className="font-mono text-[11px] opacity-80">{primary.hint}</span>}
      </button>
      {menu.length > 1 && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" title={__("Git actions")} aria-label={__("Git actions")}
              className="inline-flex items-center pl-0.5 pr-1.5 transition-colors hover:bg-accent hover:text-foreground">
              <ChevronDownIcon className="h-3.5 w-3.5" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {menu.map((v) => {
              const Icon = v.icon;
              return (
                <DropdownMenuItem key={v.key} onSelect={v.run} title={v.title}>
                  <Icon className="mr-2 h-4 w-4" />
                  <span className="flex-1">{v.label}</span>
                  {v.hint && <span className="ml-3 font-mono text-[11px] text-muted-foreground">{v.hint}</span>}
                  {v === due && <span className="ml-2 h-1.5 w-1.5 rounded-full bg-current opacity-70" title={__("Suggested")} />}
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}

/** "https://github.com/owner/repo.git" → "owner/repo" */
function shortRemote(url?) {
  if (!url) return '';
  const m = url.match(/[:/]([^/:]+\/[^/]+?)(?:\.git)?\/?$/);
  return m ? m[1] : url;
}

/** The app's own icon on its color, or its initials. */
function AppIcon({ app, color, className = "h-11 w-11" }: Record<string, any>) {
  return (
    <div
      className={cn("flex flex-shrink-0 items-center justify-center rounded-xl text-white shadow-sm ring-1 ring-inset ring-white/10", className)}
      style={{ backgroundColor: color }}
    >
      {app.icon
        ? <DynamicIcon icon={{ value: app.icon }} className="h-6 w-6" />
        : <span className="text-base font-semibold">{loopar.utils.avatar(app.name)}</span>}
    </div>
  );
}

/**
 * `site`: the card of an app in another site, on the control plane (Tenant
 * Manager): only what changes that site — install, update, uninstall. The
 * code work (git, versions, libraries) is the server's, in the App Manager.
 */
export function AppCard({ app, action, site = false, canUninstall = true }: Record<string, any>) {
  const canDo = (verb: string) => !site && award('App Manager', verb);
  const color = loopar.bgColor(app.name);
  const isFramework = !!app.is_framework;
  const isInstalled = !!(app.installed || (isFramework && !site));
  const mismatch = !!app.folder_mismatch;
  const needsUpdate = !!app.installed && (app.installed_version !== app.version || app.pending_migrations > 0);
  const isRollback = needsUpdate && compareVersion(app.version, app.installed_version) < 0;
  const hasGitDir = !site && !!(app.has_git || isFramework);
  const hasRemote = !!app.remote_url;

  const status = app.repo_status || null;
  const dirtyCount = status?.files?.length || 0;
  const ahead = status?.ahead || 0;
  const behind = status?.behind || 0;
  const branch = status?.branch || '';
  const isDirty = dirtyCount > 0;
  const tracksUpstream = hasRemote && status?.upstream !== false;
  // The version on the remote branch (as of the last fetch), when it is ahead of this code.
  const remoteVersion = status?.remote_version || null;
  const remoteNewer = !!remoteVersion && compareVersion(remoteVersion, app.version) > 0;
  // The code pinned to a version (detached at an `<app>@<version>` tag).
  const source = app.source || null;
  const pinned = !!source?.pinned;
  const pinnedLabel = pinned ? (source.version ? `v${source.version}` : source.short) : '';
  // Choosing the code's version is the server owner's tenant's job (control
  // plane / template host); other sites only align their database with it.
  const canSwitchVersion = canDo('switchVersion') && !isFramework;
  const canPull = canDo('pull'), canCommit = canDo('commit'), canPush = canDo('push');
  const canPublish = canDo('publish');

  // The app's own libraries (apps/<app>/package.json): the server's, installed
  // once for every tenant by the control plane; a tenant can't install or
  // update the app without them.
  const libs = app.libraries || { state: 'none', libraries: [] };
  const hasLibs = libs.state !== 'none';
  const libsPending = libs.state === 'missing' || libs.state === 'stale';
  const canLibraries = canDo('libraries') && !app.template_locked;
  const libsBlocked = libsPending ? (libs.state === 'missing'
    ? __('Its libraries are not installed on this server yet (the control plane installs them)')
    : __('Its libraries changed: the control plane updates them first')) : null;
  const libsTitle = `${__('Libraries')}: ${libs.libraries?.join(', ') || ''}`;

  // A mismatched folder can't be resolved by any app operation, so it gets no git/lifecycle actions.
  const repoMode =
    mismatch ? 'blocked' :
    isFramework || (hasGitDir && hasRemote) ? 'full' :
    hasGitDir ? 'local' :
    'none';

  const stateBadge = (() => {
    if (mismatch) return { label: __('Folder mismatch'), tone: 'amber', detail: 'mismatch' };
    if (needsUpdate) {
      return isRollback
        ? { label: __('Rollback available'), tone: 'yellow' }
        : { label: __('Update available'), tone: 'orange' };
    }
    if (pinned && canSwitchVersion) return { label: `${__('Pinned')} ${pinnedLabel}`, tone: 'violet' };
    if (isDirty) return { label: `${dirtyCount} ${__('uncommitted')}`, tone: 'amber' };
    if (behind > 0) {
      return remoteNewer
        ? { label: `v${remoteVersion} ${__('on remote')}`, tone: 'yellow', title: `${__('The remote has version')} ${remoteVersion} (${behind} ${__('commits')}): ${__('Pull to bring it')}` }
        : { label: `${behind} ${__('behind')}`, tone: 'yellow', title: __('The remote has new commits: Pull to bring them') };
    }
    if (ahead > 0) return { label: `${ahead} ${__('unpushed')}`, tone: 'blue' };
    if (isInstalled) return { label: __('Up to date'), tone: 'green' };
    return null;
  })();

  const remoteLabel = isFramework ? 'monorepo root' : (shortRemote(app.remote_url) || __('local only'));
  const remoteHref = !isFramework && /^https?:\/\//.test(app.remote_url || '') ? app.remote_url.replace(/\.git$/, '') : null;

  const discard = () => action(app.name, 'discard', repoMode === 'full' ? true : { wasInstalled: app.installed });
  // Whether managed sites are offered it (control plane only: the server sends it nowhere else).
  const visibility = !site && app.visibility;
  const choose = (value: string) => loopar.call('App Manager', 'visibility', { body: { app_name: app.name, visibility: value } }).then(() => loopar.refresh()).catch(() => {});
  const menu = [
    visibility === 'public' && { key: 'hide', label: __('Hide from managed sites'), icon: EyeOffIcon, tone: 'default', onSelect: () => choose('private') },
    visibility === 'private' && { key: 'offer', label: __('Offer to managed sites'), icon: EyeIcon, tone: 'default', onSelect: () => choose('public') },
    visibility && app.visibility_choice && { key: 'auto-visibility', label: __('Offer it as its repository is'), icon: RotateCcwIcon, tone: 'default', onSelect: () => choose('') },
    (repoMode === 'full' || repoMode === 'local') && canSwitchVersion && { key: 'versions', label: __('Versions'), icon: HistoryIcon, tone: 'default', onSelect: () => openVersions(app) },
    (repoMode === 'full' || repoMode === 'local') && canDo('discard') && { key: 'discard', label: __('Discard local changes'), icon: RotateCcwIcon, onSelect: discard },
    // Development: a data migration to ship with the app's next version (app-migrations.js).
    hasGitDir && !app.template_locked && canDo('newMigration') && { key: 'migration', label: __('New data migration'), icon: DatabaseZapIcon, onSelect: () => newMigration(app.name) },
    hasLibs && !libsPending && canLibraries && !mismatch && { key: 'libraries', label: __('Reinstall libraries'), icon: PackageIcon, tone: 'default', onSelect: () => action(app.name, 'libraries') },
    // Not installed here: the folder itself can go (server owner's tenant; the server checks every other site).
    !app.installed && !isFramework && !mismatch && canDo('remove') && { key: 'remove', label: __('Remove from server'), icon: Trash2Icon, onSelect: () => action(app.name, 'remove', true) },
    app.installed && !isFramework && canUninstall && { key: 'uninstall', label: __('Uninstall'), icon: Trash2Icon, onSelect: () => action(app.name, 'uninstall') },
  ].filter(Boolean);

  return (
    <Card
      className="@container group relative flex h-full min-w-0 flex-col overflow-hidden border-[color:var(--app-border)] shadow-sm transition-[border-color,box-shadow] hover:border-[color:var(--app-border-hover)] hover:shadow-md"
      style={{ '--app-border': loopar.bgColor(app.name, 0.45), '--app-border-hover': loopar.bgColor(app.name, 0.8) }}
    >
      {/* App-colored accent: a top strip plus a faint wash behind the header, so each card reads as its own unit. */}
      <div aria-hidden className="absolute inset-x-0 top-0 h-1" style={{ backgroundColor: color }} />

      <div
        className="flex items-start gap-3 px-4 pb-2 pt-4"
        style={{ backgroundImage: `linear-gradient(to bottom, ${loopar.bgColor(app.name, 0.12)}, transparent)` }}
      >
        <AppIcon app={app} color={color} />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2">
            <h3 className="truncate text-lg font-semibold leading-tight tracking-tight">{app.name}</h3>
            {isFramework && (
              <span title={__("Framework")} className="flex-shrink-0 text-violet-400"><InfinityIcon className="h-4 w-4" /></span>
            )}
            {!!app.is_template && <Pill tone="blue" className="flex-shrink-0">{__("Template")}</Pill>}
            {visibility === 'private' && (
              <span className="flex-shrink-0 text-muted-foreground" title={app.visibility_choice ? __("Managed sites don't see it: you hid it") : __("Managed sites don't see it: its repository is private")}>
                <EyeOffIcon className="h-3.5 w-3.5" />
              </span>
            )}
          </div>
          <p className="mt-0.5 line-clamp-1 text-sm text-muted-foreground" title={app.description || undefined}>
            {app.description || <span className="italic opacity-60">{__("No description")}</span>}
          </p>
        </div>
        {stateBadge && (stateBadge.detail === 'mismatch' ? (
          <Popover>
            <PopoverTrigger asChild>
              <button type="button" className="flex-shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/50" title={__("Why?")}>
                <Pill tone={stateBadge.tone} className="cursor-pointer hover:brightness-125">
                  <TriangleAlertIcon className="h-3 w-3" />{stateBadge.label}
                </Pill>
              </button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-72 text-xs">
              <p className="mb-1 font-medium text-amber-500">{__("Folder mismatch")}</p>
              <p className="break-words text-muted-foreground">
                {__("Folder")} <code className="font-mono text-foreground">apps/{app.folder}</code> {__("must be renamed to")} <code className="font-mono text-foreground">apps/{app.name}</code> {__("to manage this app.")}
              </p>
            </PopoverContent>
          </Popover>
        ) : (
          <span className="flex-shrink-0" title={stateBadge.title}>
            <Pill tone={stateBadge.tone} dot>{stateBadge.label}</Pill>
          </span>
        ))}
      </div>

      {/* One line of facts: version, install state, branch, remote, sync. */}
      <div className="flex min-w-0 items-center gap-2 px-4 pb-3 text-xs text-muted-foreground">
        <span className="flex-shrink-0 font-mono">v{app.version || '—'}</span>
        {needsUpdate && (
          <span className="flex-shrink-0 font-mono text-orange-500" title={__("Installed version in the database")}>
            db {app.installed_version}
          </span>
        )}
        {isInstalled && !needsUpdate && (
          <span className="inline-flex flex-shrink-0 items-center gap-1 text-emerald-500">
            <CheckCircle2Icon className="h-3 w-3" />{__("Installed")}
          </span>
        )}
        {hasLibs && !mismatch && (
          <span title={libsTitle} className={cn('inline-flex flex-shrink-0 items-center gap-1',
            libs.state === 'ok' ? 'text-muted-foreground' : libs.state === 'stale' ? 'text-orange-500' : 'text-amber-500')}>
            <PackageIcon className="h-3 w-3" />{libs.libraries?.length || 0}
            {libsPending && <span>{libs.state === 'missing' ? __('not installed') : __('outdated')}</span>}
          </span>
        )}
        {hasGitDir && !mismatch && (
          <>
            <span className="text-border">•</span>
            {pinned ? (
              <span className="inline-flex flex-shrink-0 items-center gap-1 font-mono text-violet-400" title={`${__("Pinned to")} ${source.tag || source.short}`}>
                <PinIcon className="h-3 w-3" />{source.tag || source.short}
              </span>
            ) : branch && (
              <span className="inline-flex flex-shrink-0 items-center gap-1 font-mono text-foreground/80">
                <GitBranchIcon className="h-3 w-3" />{branch}
              </span>
            )}
            {remoteHref ? (
              <a href={remoteHref} target="_blank" rel="noreferrer" className="min-w-0 truncate hover:text-foreground hover:underline" title={app.remote_url}>
                {remoteLabel}
              </a>
            ) : (
              <span className="min-w-0 truncate">{remoteLabel}</span>
            )}
            {status && (
              <span className="ml-auto flex flex-shrink-0 items-center gap-2 font-mono text-[11px]">
                {hasRemote && status.upstream === false && <span className="text-amber-500">{__("no upstream")}</span>}
                {tracksUpstream && (
                  <>
                    <span className={ahead > 0 ? 'text-blue-400' : ''} title={__("Commits ahead")}>↑{ahead}</span>
                    <span className={behind > 0 ? 'text-yellow-500' : ''} title={__("Commits behind")}>↓{behind}</span>
                  </>
                )}
              </span>
            )}
          </>
        )}
      </div>


      <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-border/60 px-3 py-2">
        {!!app.template_host && !mismatch && canDo('publishDemo') && (
          <Button size="sm" variant="primeblue" className="h-8" onClick={() => publishDemo(app)}
            title={__("Install this template here (if needed) and serve it on its own domain")}>
            <LayoutTemplateIcon className="mr-1.5 h-4 w-4" /> {__("Publish demo")}
          </Button>
        )}
        {libsPending && canLibraries && !mismatch && (
          <Button size="sm" variant="secondary" className="h-8" onClick={() => action(app.name, 'libraries')} title={libsTitle}>
            <PackageIcon className="mr-1.5 h-4 w-4" /> {libs.state === 'missing' ? __("Install libraries") : __("Update libraries")}
          </Button>
        )}
        {!isInstalled && !mismatch && !app.template_locked && (
          <Button size="sm" variant={app.is_template ? 'secondary' : 'primeblue'} className="h-8" onClick={() => action(app.name, 'install')}
            title={libsBlocked || (app.is_template ? __('Install the template itself (development only: to edit the template)') : undefined)}>
            <FolderDownIcon className="mr-1.5 h-4 w-4" /> {__("Install")}
          </Button>
        )}
        {needsUpdate && !mismatch && (
          <Button
            size="sm"
            className={cn('h-8 text-white', isRollback ? 'bg-yellow-600 hover:bg-yellow-600/80' : 'bg-orange-500 hover:bg-orange-500/80')}
            onClick={() => action(app.name, 'reinstall')}
            title={libsBlocked || (isRollback
              ? `Rollback DB to ${app.version} (currently ${app.installed_version})`
              : `Update DB to ${app.version} (currently ${app.installed_version})`)}
          >
            {isRollback
              ? <><RotateCcwIcon className="mr-1.5 h-4 w-4" /> {__("Rollback")}</>
              : <><RefreshCcwDotIcon className="mr-1.5 h-4 w-4" /> {__("Update")}</>}
          </Button>
        )}

        {pinned && canSwitchVersion && !mismatch && (
          <Button size="sm" variant="ghost" className="h-8 text-violet-400 hover:bg-violet-500/10 hover:text-violet-300"
            title={__("Move the code back to the latest version")} onClick={() => switchVersion(app, 'latest')}>
            <ArrowUpFromLineIcon className="mr-1.5 h-4 w-4" /> {__("Latest")}
          </Button>
        )}

        {repoMode === 'full' && (canPull || canCommit || canPush) && (
          <GitSync app={app} action={action} isFramework={isFramework} isDirty={isDirty} dirtyCount={dirtyCount}
            ahead={ahead} behind={behind} hasUpstream={tracksUpstream}
            canPull={canPull} canCommit={canCommit} canPush={canPush} />
        )}

        {repoMode === 'local' && (canCommit || canPublish) && (
          <div className="inline-flex divide-x divide-border overflow-hidden rounded-md ring-1 ring-inset ring-border">
            {canCommit && <GitSegment icon={GitCommitHorizontalIcon} label={__("Commit")} tone="amber" active={isDirty}
              title={__("Commit local changes")} onClick={() => action(app.name, 'commit')} />}
            {canPublish && <GitSegment icon={CloudUploadIcon} label={__("Publish")} tone="violet" active
              title={__("Connect to a remote and push existing history")} onClick={() => action(app.name, 'publish')} />}
          </div>
        )}

        {repoMode === 'none' && canPublish && (
          <Button size="sm" variant="ghost" className="h-8 text-violet-400 hover:bg-violet-500/10 hover:text-violet-300"
            title={__("Initialize git, link to a remote, and push the initial commit")}
            onClick={() => action(app.name, 'publish')}>
            <CloudUploadIcon className="mr-1.5 h-4 w-4" /> {__("Publish")}
          </Button>
        )}

        <div className="ml-auto flex items-center gap-0.5">
          {isInstalled && !site && (
            <Link
              variant="ghost"
              inModal
              onSaved={() => loopar.refresh()}
              to={`/desk/App/update?name=${encodeURIComponent(app.name)}`}
              title={__("Edit")}
              className="h-8 w-8 justify-center p-0 text-muted-foreground hover:text-foreground"
            >
              <PencilIcon className="h-4 w-4" />
            </Link>
          )}
          {menu.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  title={__("More")}
                  aria-label={__("More")}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                >
                  <MoreHorizontalIcon className="h-4 w-4" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {menu.map((m) => (
                  <DropdownMenuItem key={m.key} onSelect={m.onSelect}
                    className={cn("gap-2 [&_svg]:size-4", m.tone !== 'default' && "text-destructive focus:text-destructive")}>
                    <m.icon />{m.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>
    </Card>
  )
}

/**
 * Publish-demo form (same pattern as PublishForm: the dialog's OK reads `state`).
 * Template host tenant only: the template itself is the demo, served on its domain.
 */
function PublishDemoForm({ app, state }: Record<string, any>) {
  const [domain, setDomain] = useState(app.default_demo_domain || '');

  Object.assign(state, { domain: domain.trim().toLowerCase() });

  return (
    <div className="space-y-3 text-left">
      <label className="block space-y-1">
        <span className="text-xs text-muted-foreground">{__("Domain")}</span>
        <input className={fieldClass} value={domain} onChange={(e) => setDomain(e.target.value)} />
      </label>
      <p className="text-xs text-muted-foreground">
        {app.installed ? <><code>{app.name}</code> {__("is installed here;")} </> : <><code>{app.name}</code> {__("(and the apps it requires) is installed here;")} </>}
        {__("it is served on")} <code>{domain || '…'}</code>{__(", added to this tenant's Domains (it must point to this server). Updating the template updates the demo.")}
      </p>
    </div>
  );
}

function publishDemo(app?) {
  const state: Record<string, any> = {};
  loopar.dialog({
    type: "confirm",
    title: `Publish demo of ${app.name}`,
    content: <PublishDemoForm app={app} state={state} />,
    size: "md",
    ok: () => {
      if (!/^[a-z0-9.-]+\.[a-z]{2,}$|^[a-z0-9.-]+\.localhost$/.test(state.domain || '')) {
        return loopar.throw("Enter the demo's domain, e.g. construction-demo.loopar.build");
      }
      const result = loopar.call('App Manager', 'publishDemo', { body: { template: app.name, ...state } });
      result?.then?.(() => setTimeout(() => loopar.refresh(), 600)).catch(() => {});
    },
  });
}

/** A new, empty data migration file for the app (it runs on each site at the app's next update). */
function newMigration(appName?) {
  loopar.prompt({
    title: `${__("New data migration")} · ${appName}`,
    label: __("What does it do with the existing data?"),
    placeholder: __("e.g. Customer: split full_name into first_name and last_name"),
    ok: (description?) => {
      loopar.call('App Manager', 'newMigration', { body: { app_name: appName, description }, query: { app_name: appName } })
        .then((r) => r?.notice && loopar.notify(r.notice, 'success'))
        .catch(() => {});
    },
    validate: (description?) => {
      if (!description || !description.trim()) return loopar.throw(__("Describe what the migration does."));
      return true;
    },
  });
}

const shortDate = (iso?) => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
};

/**
 * The app's versions (its `<app>@<version>` tags, created when a commit ships
 * a new installer version): where the code is, what this site was installed
 * from, and a way to move the code to any of them.
 */
function VersionsList({ data, onPick }: Record<string, any>) {
  const { versions = [], head, installed, can_switch: canSwitch } = data;
  const sameVersion = (v?) => installed && (installed.commit ? installed.commit === v.commit : installed.version === v.version);

  return (
    <div className="space-y-3 text-left">
      <div className="space-y-1 rounded-md bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
        <div>
          {__("Code on this server")}:{' '}
          {head
            ? head.pinned
              ? <span className="font-mono text-violet-400">{__("pinned to")} {head.tag || head.short}</span>
              : <span className="font-mono text-foreground/80">{head.branch} ({head.short}){head.tag ? ` · ${head.tag}` : ''}</span>
            : <span className="italic">{__("unknown")}</span>}
        </div>
        <div>
          {__("This site's database")}:{' '}
          {installed
            ? <span className="font-mono text-foreground/80">v{installed.version}{installed.commit ? ` (${installed.commit.slice(0, 7)})` : ''}</span>
            : <span className="italic">{__("no recorded source yet (recorded from its next install or update)")}</span>}
        </div>
      </div>

      {head?.pinned && canSwitch && (
        <Button size="sm" variant="secondary" className="w-full" onClick={() => onPick('latest')}>
          <ArrowUpFromLineIcon className="mr-1.5 h-4 w-4" /> {__("Return to the latest version")}
        </Button>
      )}

      {versions.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {__("No versions yet. A version is tagged when a commit ships a new installer version.")}
        </p>
      ) : (
        <div className="max-h-80 divide-y divide-border overflow-y-auto rounded-md ring-1 ring-inset ring-border">
          {versions.map((v) => {
            const isCode = head?.commit === v.commit;
            return (
              <div key={v.tag} className="flex items-center gap-3 px-3 py-2 text-sm">
                <TagIcon className="h-3.5 w-3.5 flex-shrink-0 text-muted-foreground" />
                <span className="font-mono font-medium">v{v.version}</span>
                <span className="font-mono text-xs text-muted-foreground">{v.short}</span>
                <span className="text-xs text-muted-foreground">{shortDate(v.date)}</span>
                <span className="ml-auto flex items-center gap-1.5">
                  {isCode && <Pill tone="violet">{__("code")}</Pill>}
                  {sameVersion(v) && <Pill tone="green">{__("this site")}</Pill>}
                  {!isCode && canSwitch && (
                    <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => onPick(v.tag)}>
                      {__("Use")}
                    </Button>
                  )}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function openVersions(app?) {
  loopar.call('App Manager', 'versions', { query: { app_name: app.name } })
    .then((data) => {
      const id = `versions-${app.name}`;
      loopar.dialog({
        id,
        type: "info",
        title: `${__("Versions")} · ${app.name}`,
        content: <VersionsList data={data} onPick={(target) => {
          loopar.closeDialog(id);
          switchVersion(app, target);
        }} />,
        size: "lg",
        buttons: [{ name: "close", text: __("Close"), variant: "secondary", dismiss: true, onClick: () => {} }],
      });
    })
    .catch(() => {}); // error already toasted by http.jsx
}

/**
 * Moves the app's code to a version (or back to the latest): every site on
 * this server runs it after the build; each site then aligns its database.
 */
function switchVersion(app?, target?) {
  const latest = target === 'latest';
  loopar.confirm({
    title: latest ? `${app.name}: ${__("return to the latest version")}?` : `${app.name}: ${__("use")} ${target}?`,
    content: `${__("The code of")} <strong>${app.name}</strong> ${__("changes for every site on this server, and a full build runs.")}`
      + `<br/><br/>${__("Then align each site's database with")} <strong>${latest ? __("Update") : __("Rollback / Update")}</strong>. `
      + `${__("A safety snapshot is taken first.")}`
      + (latest ? '' : `<br/><br/><span class='text-amber-500'>${__("Going back: entities the older version doesn't ship are removed with their data, and data migrations are not undone. To get the data back, restore the snapshot from Backups.")}</span>`),
    ok: () => {
      loopar.call('App Manager', 'switchVersion', { body: { app_name: app.name, target }, query: { app_name: app.name } })
        .then((r) => {
          setTimeout(() => loopar.refresh(), 600);
        })
        .catch(() => {}); // error already toasted by http.jsx
    },
  });
}

function cloneApp() {
  loopar.prompt({
    title: "Get App",
    label: "Enter the Github URL of the app you want to install",
    placeholder: "Github URL",
    ok: (gitRepo?) => {
      loopar.call('App Manager', 'clone', { body: { git_repo: gitRepo } });
    },
    validate: (gitRepo?) => {
      if (!gitRepo || gitRepo.length === 0) return loopar.throw("Please enter a valid Github URL");
      return true;
    },
  });
}

function sendAppAction(appName?, action?, optsOrSlide: boolean | Record<string, any> = false) {
  const opts: Record<string, any> = typeof optsOrSlide === 'object' && optsOrSlide !== null
    ? optsOrSlide
    : { slide: optsOrSlide };
  const slide = !!opts.slide;
  const wasInstalled = !!opts.wasInstalled;
  const isFramework = appName === 'loopar';

  const GIT_VERBS = ['pull', 'push', 'commit', 'discard', 'publish'];
  // Install / update / uninstall answer with a background job: follow it.
  const JOB_VERBS = ['install', 'reinstall', 'uninstall', 'libraries', 'remove'];
  const dispatch = (verb?, body?, ctx: Record<string, any> = {}) => {
    const result = loopar.call("App Manager", verb, {
      body,
      query: { app_name: appName },
      // Job verbs answer at once with the job; its modal is the feedback, so
      // no loading overlay (the job's own work can delay the answer a bit).
      ...(JOB_VERBS.includes(verb) ? { freeze: false } : {}),
    });
    if (!result || typeof result.then !== 'function') return;

    // Failures are non-2xx: http.jsx toasts them and the promise rejects.
    if (JOB_VERBS.includes(verb)) {
      result.then((r) => {
        if (!r?.job) return;
        if (r.notes?.length) loopar.notify({ message: r.notes.join(' '), type: 'info' });
        trackStarted?.(r.job);
        openJobProgress(r.job, { entity: 'App Manager' });
      }).catch(() => {});
      return;
    }
    if (!GIT_VERBS.includes(verb)) return;
    result.then((r) => {
      setTimeout(() => loopar.refresh(), 600);
    }).catch(() => {});
  };

  if (action === 'commit') {
    const andPush = !!opts.push;
    const verbTitle = andPush ? 'Commit and push' : 'Commit';
    return loopar.call('App Manager', 'diff', {
      body: { app_name: appName },
      query: { app_name: appName },
    }).then((diff) => {
      const files = Array.isArray(diff.files) ? diff.files : [];

      if (files.length === 0) {
        return loopar.alert(
          `Nothing to commit in ${isFramework ? 'monorepo' : appName}. Working tree is already clean.`
        );
      }

      const MAX_ROWS = 30;
      const head = files.slice(0, MAX_ROWS).map((f) => {
        const status = `<span class='inline-block w-6 font-mono text-xs text-zinc-400'>${f.status || '?'}</span>`;
        const stats = (f.insertions || f.deletions)
          ? ` <span class='text-xs'><span class='text-green-500'>+${f.insertions}</span> <span class='text-red-500'>-${f.deletions}</span></span>`
          : '';
        return `<div class='font-mono text-xs leading-relaxed'>${status}${f.path}${stats}</div>`;
      }).join('');
      const more = files.length > MAX_ROWS
        ? `<div class='mt-1 text-xs italic text-zinc-500'>…and ${files.length - MAX_ROWS} more</div>`
        : '';

      const branchLine = diff.branch
        ? `<div class='mb-2 text-xs text-zinc-500'>on branch <strong>${diff.branch}</strong></div>`
        : '';
      const lastLine = (diff.recent_commits && diff.recent_commits[0])
        ? `<div class='mt-2 border-t border-zinc-700 pt-2 text-xs text-zinc-500'>Last commit: <code>${diff.recent_commits[0].sha}</code> ${diff.recent_commits[0].subject || ''}</div>`
        : '';

      const summary = `
        ${branchLine}
        <strong>${files.length} file${files.length === 1 ? '' : 's'} to commit:</strong>
        <div class='mt-2 max-h-64 overflow-y-auto rounded border border-zinc-800 bg-black/30 p-2'>${head}${more}</div>
        ${lastLine}
      `;

      loopar.dialog({
        type: "confirm",
        title: `${verbTitle} ${isFramework ? 'framework' : appName}`,
        content: summary,
        size: "lg",
      },  () => {
        loopar.prompt({
          title: `${verbTitle} ${isFramework ? 'framework' : appName}`,
          label: 'Commit message',
          placeholder: 'Describe your changes',
          initialValue: diff.suggested_message || '',
          ok: (message?) => {
            dispatch('commit', { app_name: appName, message, ...(andPush ? { push: 1 } : {}) });
          },
          validate: (message?) => {
            if (!message || message.trim().length === 0) {
              return loopar.throw('Commit message is required');
            }
            return true;
          },
        });
      });
    }).catch(() => {}); // error already toasted by http.jsx
  }

  if (action === 'publish') {
    const promptUrl = () => loopar.prompt({
      title: `Publish ${appName} to remote`,
      label: 'Remote repository URL (uses this machine\'s git credentials)',
      placeholder: 'https://github.com/user/repo.git',
      ok: (remote_url?) => {
        dispatch('publish', { app_name: appName, remote_url });
      },
      validate: (remote_url?) => {
        if (!remote_url || remote_url.trim().length === 0) {
          return loopar.throw('Remote URL is required');
        }
        return true;
      },
    });

    return loopar.call('App Manager', 'gitAccounts', {
      query: { app_name: appName },
    }).then(({ accounts = [] }: Record<string, any> = {}) => {
      if (!accounts.length) {
        return loopar.dialog({
          type: "confirm",
          title: `Publish ${appName}`,
          content: `You have no Git Account yet. Add one (a GitHub access token) to publish with your own identity, or use a remote URL with this machine's credentials.`,
          buttons: [
            { name: "account", text: "Add Git Account", variant: "default", dismiss: true,
              onClick: () => loopar.navigate('/desk/Git Account/create') },
            { name: "url", text: "Use a URL", variant: "secondary", dismiss: true, onClick: promptUrl },
          ],
        });
      }

      const state: Record<string, any> = {};
      loopar.dialog({
        type: "confirm",
        title: `Publish ${appName}`,
        content: <PublishForm appName={appName} accounts={accounts} state={state} />,
        size: "md",
        ok: () => {
          if (!state.repo || !state.repo.trim()) return loopar.throw('Repository name is required');
          dispatch('publish', { app_name: appName, ...state });
        },
      });
    }).catch(() => {}); // error already toasted by http.jsx
  }

  // Uninstall: if installed apps need this one, offer to take them too,
  // listing every app that will go (one job, the dependents first).
  if (action === 'uninstall' && !opts.dependentsChecked) {
    return loopar.call('App Manager', 'dependents', { query: { app_name: appName }, freeze: false })
      .then(({ dependents = [] }: Record<string, any> = {}) => {
        if (!dependents.length) return sendAppAction(appName, action, { ...opts, dependentsChecked: true });
        const all = [...dependents, appName];
        loopar.confirm({
          title: `Uninstall ${appName} and ${dependents.length} dependent app${dependents.length > 1 ? 's' : ''}?`,
          content: `${dependents.map((d) => `<strong>${d}</strong>`).join(', ')} ${dependents.length > 1 ? 'require' : 'requires'} ${appName}: `
            + `uninstalling it uninstalls ${dependents.length > 1 ? 'them' : 'it'} too, in this order: ${all.join(' → ')}.`
            + `<br/><br/><strong class='text-red-500'>All data and Documents of these ${all.length} apps will be deleted.</strong> A safety snapshot is taken first.`,
          slide: true,
          slideText: `Slide to uninstall ${all.length} apps`,
          ok: () => dispatch('uninstall', { app_name: appName, cascade: 1 }),
        });
      })
      .catch(() => {}); // error already toasted by http.jsx
  }

  const confirmMessages = {
    uninstall: `<br/><br/><strong class='text-red-500'>All data and Documents related to ${appName} will be deleted.</strong> A safety snapshot is taken first.`,
    pull: isFramework
      ? `<span class='text-amber-500'>This pulls the whole framework. After completion the tenant must restart (nodemon will reload in dev) to apply changes. Local uncommitted changes anywhere in the monorepo will block this operation.</span>`
      : `<span class='text-amber-500'>Local uncommitted changes in this app will block this operation. Commit, push, or <code>git reset --hard</code> first.</span>`,
    push: `<span class='text-amber-500'>Working tree must be clean and up-to-date with remote.</span>`,
    remove: `Deletes <code>apps/${appName}</code> from this server — its code and libraries — for every site. Only when no site has it installed and its code is committed and pushed: Get App brings it back.`,
    libraries: `Installs the libraries declared in <code>apps/${appName}/package.json</code> on this server, for every site (bun install in the app's folder). A full build follows when the app has client code.`,
    discard: `<strong class='text-red-500'>This is destructive and cannot be undone.</strong> All uncommitted changes${isFramework ? ' anywhere in the monorepo' : ` in apps/${appName}`} will be lost, and untracked files will be removed.`,
  };

  const verbs = {
    install: 'install',
    reinstall: 'reinstall',
    uninstall: 'uninstall',
    libraries: 'install the libraries of',
    remove: 'remove from the server',
    pull: 'pull from remote for',
    push: 'push to remote from',
    discard: 'DISCARD all local changes for',
  };

  const verb = verbs[action] || action;
  const trailing = confirmMessages[action] || '';

  loopar.confirm({
    title: action === 'libraries' ? `Install the libraries of ${appName}?` : action === 'remove' ? `Remove ${appName} from the server?` : `${titleize(action)} ${appName}?`,
    content: trailing,
    slide: slide,
    slideText: action === 'libraries' ? `Slide to install the libraries of ${appName}` : action === 'remove' ? `Slide to remove ${appName} from the server` : `Slide to ${action} ${appName}`,
    ok: () => {
      dispatch(action, { app_name: appName }, { wasInstalled });
    },
  });
}


/** Redraws the desk's sidebar and search index from the server, without a page load. */
function refreshDeskMenu() {
  loopar.call('App Manager', 'deskMenu', { freeze: false, notifyError: false })
    .then((menu) => { if (menu?.menu_data) loopar.emit('workspace-meta', menu); })
    .catch(() => {});
}

/** Set by the mounted ActiveJobs: hands it the jobs started from a card. */
let trackStarted = null;

/**
 * The user's install/update/uninstall jobs still running: a strip above the
 * cards (they reopen their progress), and what happens when each one ends
 * (toast; the list refreshes, or the page reloads after a framework update).
 */
function ActiveJobs() {
  const [jobs, setJobs] = useState([]);
  const handled = useRef(new Set<any>());
  const lastEvent = useRef(0);
  const jobsRef = useRef(jobs);
  jobsRef.current = jobs;

  // Once per job, whichever reports the end first (realtime or a poll).
  const onEnded = (job?) => {
    if (!job?.id || handled.current.has(job.id)) return;
    handled.current.add(job.id);
    if (job.state === 'completed') {
      loopar.notify(`${job.title}: ${__("done")}`, 'success');
      if (job.result?.reload) return setTimeout(() => window.location.reload(), 1200);
    } else if (job.state === 'failed') {
      loopar.notify(`${job.title}: ${job.error || __("failed")}`, 'error');
    }
    if (job.kind === 'app') {
      // The list, and the desk's sidebar (apps and their modules come and go).
      loopar.refresh({ freeze: false });
      refreshDeskMenu();
    }
  };

  const track = (job?) => {
    if (!job?.id) return;
    setJobs((prev) => {
      const rest = prev.filter((j) => j.id !== job.id);
      return isActiveJob(job) ? [...rest, job] : rest;
    });
    if (!isActiveJob(job)) onEnded(job);
  };

  useEffect(() => {
    const read = () => loopar.call('App Manager', 'jobs', { freeze: false, notifyError: false })
      .then((r) => {
        const active = r?.jobs || [];
        // A job we were showing that is no longer active ended: ask how.
        for (const gone of jobsRef.current.filter((j) => !active.some((a) => a.id === j.id))) {
          loopar.call('App Manager', 'job', { query: { id: gone.id }, freeze: false, notifyError: false })
            .then((res) => res?.job && track(res.job))
            .catch(() => track({ ...gone, state: 'failed', error: __("interrupted: the server restarted while it ran") }));
        }
        setJobs(active);
      })
      .catch(() => {});
    read();
    // Safety net for realtime: while something runs, re-read when the socket
    // is down, or after a long silence when it is up.
    const timer = setInterval(() => {
      if (jobsRef.current.length && shouldPoll(lastEvent.current)) read();
    }, 3000);
    return () => clearInterval(timer);
  }, []);

  useJobEvents((event) => {
    lastEvent.current = Date.now();
    track(event);
  });
  // A job started from a card shows in the strip at once (no realtime needed).
  useEffect(() => {
    trackStarted = track;
    return () => { if (trackStarted === track) trackStarted = null; };
  });

  if (!jobs.length) return null;

  return (
    // Sticky under the top bar: the running job stays in sight while scrolling the cards.
    <div className="sticky top-[calc(var(--spacing-header-height)+0.5rem)] z-30 mb-4 space-y-2">
      {jobs.map((job) => {
        const { done = 0, total = 0 }: Record<string, any> = job.progress || {};
        const percent = job.percent ?? (total ? Math.round((done / total) * 100) : null);
        return (
          <button
            key={job.id}
            type="button"
            onClick={() => openJobProgress(job, { entity: 'App Manager' })}
            className="relative flex w-full items-center gap-3 overflow-hidden rounded-lg border border-primary/30 bg-background/95 px-3 py-2 text-left text-sm shadow-md backdrop-blur transition-colors hover:bg-accent"
          >
            {percent != null && (
              <span aria-hidden className="absolute inset-y-0 left-0 bg-primary/10 transition-[width] duration-500" style={{ width: `${percent}%` }} />
            )}
            <Loader2Icon className="relative h-4 w-4 flex-shrink-0 animate-spin text-primary" />
            <span className="relative flex-shrink-0 font-medium">{job.title}</span>
            <span className="relative min-w-0 flex-1 truncate text-muted-foreground">{job.step}</span>
            {percent != null && <span className="relative flex-shrink-0 font-mono text-xs text-muted-foreground">{percent}%</span>}
            <span className="relative flex-shrink-0 text-xs text-primary">{__("View")}</span>
          </button>
        );
      })}
    </div>
  );
}

// Built on render: their labels are translated in the request's language.
const actions = () => ({
  addApp: {
    label: __("Add App"), icon: PlusIcon, primary: true,
    to: "/desk/App/create", inModal: true, onSaved: () => loopar.refresh(),
  },
  // Get App only needs the repository URL: a prompt, not a form. Control plane only.
  ...(canDo('clone') ? { getApp: { label: __("Get App"), icon: DownloadIcon, onClick: () => cloneApp() } } : {}),
  ...(canDo('pull') ? { checkRemotes: { label: __("Check remotes"), icon: CloudDownloadIcon, onClick: () => checkRemotes({ force: true }) } } : {}),
});

/**
 * Ask each app's remote what it has (the server fetches origin, at most every
 * few minutes unless `force`), then refresh the cards when anything changed:
 * Pull lights up and the badge shows the remote's version.
 */
const REMOTE_CHECK_EVERY = 10 * 60 * 1000;
let remoteCheckRunning = false;
function checkRemotes({ force = false, rows = null }: Record<string, any> = {}) {
  if (remoteCheckRunning || !canDo('pull')) return Promise.resolve();
  remoteCheckRunning = true;
  const before = new Map((rows || []).map((r) => [r.name, `${r.repo_status?.behind ?? ''}:${r.repo_status?.ahead ?? ''}:${r.repo_status?.remote_version ?? ''}`]));
  return loopar.call('App Manager', 'remoteCheck', { body: { force: force ? 1 : 0 }, freeze: false, notifyError: force })
    .then((r) => {
      const apps = r?.apps || {};
      const errors = Object.entries(apps).filter(([, a]: [string, any]) => a.error);
      const changed = !rows || Object.entries(apps).some(([name, a]: [string, any]) =>
        before.get(name) !== `${a.status?.behind ?? ''}:${a.status?.ahead ?? ''}:${a.status?.remote_version ?? ''}`);
      if (force) {
        const behind = Object.entries(apps).filter(([, a]: [string, any]) => a.status?.behind > 0).map(([n]) => n);
        loopar.notify({
          type: errors.length ? 'warning' : 'success',
          message: [
            behind.length ? `${__("New on the remote")}: ${behind.join(', ')}.` : __("Every app is up to date with its remote."),
            errors.length ? `${__("Could not reach")}: ${errors.map(([n]) => n).join(', ')}.` : '',
          ].filter(Boolean).join(' '),
        });
      }
      if (changed) loopar.refresh({ freeze: false });
    })
    .catch(() => {})
    .finally(() => { remoteCheckRunning = false; });
}

/** Checks the remotes when the list opens and every few minutes while it stays open. */
function RemoteWatcher() {
  const { ctrl } = useList();
  const rowsRef = useRef(ctrl?.Document?.rows);
  rowsRef.current = ctrl?.Document?.rows;
  useEffect(() => {
    if (!canDo('pull')) return;
    const run = () => checkRemotes({ rows: rowsRef.current || [] });
    const first = setTimeout(run, 1500);
    const timer = setInterval(run, REMOTE_CHECK_EVERY);
    return () => { clearTimeout(first); clearInterval(timer); };
  }, []);
  return null;
}

const gridTemplate = (app?) => <AppCard app={app} action={sendAppAction} />;

export const config = {
  hasSelectAll: false,
  hasSelectRow: false,
  // Apps are managed from their cards, not opened as records.
  openRecords: false,
  customViews: {
    Dependencies: {
      icon: <NetworkIcon />,
      label: () => __("Dependencies"),
      render: (ctrl?) => <AppDependencies ctrl={ctrl} onAction={sendAppAction} />,
    },
  },
};

const PENDING_REASON = { code: 'client code', removed: 'removed', libraries: 'libraries', styles: 'styles' };
const NOTHING_PENDING = { state: 'current', changes: [] };

/**
 * New code on the server (pulled from here or from a console) waits for one
 * build of everything, or only for a reload when nothing the live build uses
 * changed: this banner says which and does it. Control plane only (the server
 * builds once for every site), in production.
 */
function BuildPendingBanner() {
  const { ctrl } = useList();
  const [pending, setPending] = useState<Record<string, any>>(NOTHING_PENDING);
  const [reload, setReload] = useState<string[]>([]);
  const [running, setRunning] = useState(null);
  const [reloading, setReloading] = useState(false);
  const [problems, setProblems] = useState<Record<string, any>[]>([]);
  const allowed = canDo('build');
  const rows = ctrl?.Document?.rows;

  // Again with each refresh of the list (after a pull). It also brings a full
  // build already running (started earlier, or from the Tenant Manager).
  useEffect(() => {
    if (!allowed) return;
    let stale = false;
    loopar.call('App Manager', 'buildPending', { freeze: false, notifyError: false })
      .then((r) => {
        if (stale || !r) return;
        setPending(r.pending || NOTHING_PENDING);
        setReload(r.reload || []);
        setProblems(r.problems || []);
        setReloading(false);
        const b = r.build;
        if (b?.state === 'running' && b.scope === 'all' && b.id) {
          setRunning({ id: b.id, kind: 'build', title: 'Build', state: 'running', meta: { scope: 'all' } });
        }
      })
      .catch(() => {});
    return () => { stale = true; };
  }, [allowed, rows]);

  // A full build that ends (from here or the Tenant Manager): read the list again.
  useJobEvents((event) => {
    // Full builds only (an app's libraries install is a 'build' job too).
    if (event?.kind !== 'build' || event?.meta?.scope !== 'all') return;
    if (isActiveJob(event)) return setRunning(event);
    setRunning(null);
    if (event.state === 'completed') loopar.refresh({ freeze: false });
  });

  // Can't tell (a release from before builds recorded what they used): build when something was pulled.
  const needsBuild = pending.state === 'outdated' || (pending.state === 'unknown' && reload.length > 0);
  if (!allowed || (!needsBuild && !reload.length && !running)) return null;

  const build = (force = false) => {
    loopar.call('App Manager', 'build', { body: { force: force ? 1 : 0 }, freeze: false })
      .then((r) => {
        if (!r?.job) return;
        setRunning(r.job);
        openJobProgress(r.job, { entity: 'App Manager' });
      })
      .catch(() => {}); // error already toasted by http.jsx
  };

  const reloadCore = (force = false) => {
    setReloading(true);
    loopar.call('App Manager', 'reloadCore', { body: { force: force ? 1 : 0 }, freeze: false })
      // The new core answers once it is ready; the old one serves until then.
      .then(() => setTimeout(() => loopar.refresh({ freeze: false }), 12000))
      .catch(() => setReloading(false));
  };

  // The new code would break apps that are in use: nothing goes live until they match.
  if (problems.length && !running) {
    const broken = [...new Set(problems.map((p) => p.app))].join(', ');
    const anyway = () => loopar.confirm({
      title: `${__("Put it live anyway?")}`,
      content: `<strong>${broken}</strong> ${__("will fail on every site that uses it until its matching version is here.")}`,
      ok: () => (needsBuild ? build(true) : reloadCore(true)),
    });
    return (
      <div role="alert" className="mb-4 flex flex-wrap items-start gap-3 rounded-lg bg-red-500/10 px-3 py-2 text-sm ring-1 ring-inset ring-red-500/25">
        <TriangleAlertIcon className="mt-0.5 h-4 w-4 flex-shrink-0 text-red-500" />
        <div className="min-w-0 flex-1">
          <span className="font-medium text-red-500">{__("Not ready to go live")}</span>
          <span className="text-muted-foreground">{' · '}{broken} {__("doesn't work with the new code. The sites keep running the current one: bring the matching version and it can go live.")}</span>
          <ul className="mt-1 max-h-32 overflow-y-auto font-mono text-[11px] text-muted-foreground">
            {problems.map((p, i) => <li key={i} className="break-words">{p.file} — {p.message}</li>)}
          </ul>
        </div>
        <Button size="sm" variant="secondary" className="h-8" disabled={reloading} onClick={anyway}>{__("Go live anyway")}</Button>
      </div>
    );
  }

  if (!needsBuild && !running) {
    return (
      <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg bg-sky-500/10 px-3 py-2 text-sm ring-1 ring-inset ring-sky-500/25">
        <RefreshCcwDotIcon className="h-4 w-4 flex-shrink-0 text-sky-500" />
        <div className="min-w-0 flex-1">
          <span className="font-medium text-sky-500">{__("Needs a reload")}</span>
          <span className="text-muted-foreground">{' · '}{reload.join(', ')}</span>
          <p className="text-xs text-muted-foreground">
            {__("The new code doesn't change the build: reloading the server is enough. Bring in every app first.")}
          </p>
        </div>
        <Button size="sm" className="h-8 bg-sky-500 text-white hover:bg-sky-500/80" disabled={reloading} onClick={() => reloadCore()}>
          {reloading
            ? <><Loader2Icon className="mr-1.5 h-4 w-4 animate-spin" /> {__("Reloading…")}</>
            : <><RefreshCcwDotIcon className="mr-1.5 h-4 w-4" /> {__("Reload now")}</>}
        </Button>
      </div>
    );
  }

  const why = pending.changes.length
    ? pending.changes.map((c) => c.reason === 'styles' ? __('styles') : `${c.app} (${__(PENDING_REASON[c.reason] || c.reason)})`)
    : reload;

  return (
    <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg bg-amber-500/10 px-3 py-2 text-sm ring-1 ring-inset ring-amber-500/25">
      <TriangleAlertIcon className="h-4 w-4 flex-shrink-0 text-amber-500" />
      <div className="min-w-0 flex-1">
        <span className="font-medium text-amber-500">{__("Needs a build")}</span>
        {why.length > 0 && <span className="text-muted-foreground">{' · '}{why.join(', ')}</span>}
        <p className="text-xs text-muted-foreground">
          {__("Bring in every app first, then build once: the build applies them to every site on this server.")}
        </p>
      </div>
      {running ? (
        <Button size="sm" variant="secondary" className="h-8" onClick={() => openJobProgress(running, { entity: 'App Manager' })}>
          <Loader2Icon className="mr-1.5 h-4 w-4 animate-spin" /> {__("Building…")}
        </Button>
      ) : (
        <Button size="sm" className="h-8 bg-amber-500 text-white hover:bg-amber-500/80" onClick={() => build()}>
          <RefreshCcwDotIcon className="mr-1.5 h-4 w-4" /> {__("Build now")}
        </Button>
      )}
    </div>
  );
}

/** On a tenant that isn't the control plane: where code work happens instead. */
function ControlPlaneNote() {
  const { ctrl } = useList();
  if (canDo('pull')) return null;
  const planes = ctrl?.Document?.control_plane || [];
  return (
    <div className="mb-4 flex items-start gap-2 rounded-lg bg-muted/40 px-3 py-2 text-xs text-muted-foreground ring-1 ring-inset ring-border">
      <InfinityIcon className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-violet-400" />
      <p className="min-w-0">
        {__("Code work (git, versions, Get App) runs on the control plane, for every site on this server")}
        {planes.length > 0 && <>: {planes.map((p, i) => (
          <span key={p.name}>{i > 0 && ', '}<a className="font-mono text-foreground/80 hover:underline" href={`//${p.domain}/desk/App%20Manager/list`}>{p.domain}</a></span>
        ))}</>}
        {'. '}{__("Here you install, update or uninstall the apps for this site.")}
      </p>
    </div>
  );
}

function SiteHistory() {
  const { ctrl } = useList();
  return <AppHistory entries={ctrl?.Document?.history} />;
}

export default function AppManagerList() {
  return (
    <ListLayout actions={actions()} gridTemplate={gridTemplate} gridMinWidth="20rem">
      <ControlPlaneNote />
      <RemoteWatcher />
      <BuildPendingBanner />
      <ActiveJobs />
      <SiteHistory />
    </ListLayout>
  );
}
