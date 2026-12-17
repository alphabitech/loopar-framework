import { ListLayout, useList } from '@loopar/list';
import loopar from "loopar";
import { createSignal, For, onSettled, Show, untrack } from "solid-js";
import { Dynamic } from "@solidjs/web";

import { Card } from '@cn/components/ui/card';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@cn/components/ui/dropdown-menu';
import { cn } from "@cn/lib/utils";

import { titleize } from "inflection";
import { Link } from "@link";
import { Button } from "@cn/components/ui/button";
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
  PackageIcon,
} from '@@tools/icons';
import { AppDependencies } from './app-dependencies';
import { openJobProgress, useJobEvents, isActiveJob, shouldPoll } from '@@components/job-progress';
import { __ } from "loopar";
import { award } from "@context/permissions";

/**
 * Code work (git, versions, Get App, migrations) runs only on the control
 * plane tenant; elsewhere the server denies it and these hide (cosmetic).
 */
// Read where a card is built: permissions don't change while the page is open.
const canDo = (action?) => untrack(() => award('App Manager', action));

const fieldClass = "w-full rounded border border-border bg-background px-2 py-1.5 text-sm text-foreground";

/**
 * Publish form. The dialog's OK button reads `state`, which this component
 * keeps in sync (the dialog API has no form-value channel).
 */
function PublishForm(props: { appName: string; accounts: any[]; state: Record<string, any> }) {
  const initial = props.accounts[0];
  const [account, setAccount] = createSignal<string>(initial.name, { ownedWrite: true });
  const current = () => props.accounts.find((a) => a.name === account()) || initial;
  const [owner, setOwner] = createSignal<string>(initial.username, { ownedWrite: true });
  const [repo, setRepo] = createSignal<string>(props.appName, { ownedWrite: true });
  const [isPrivate, setIsPrivate] = createSignal(true, { ownedWrite: true });

  const sync = () => Object.assign(props.state, { account: account(), owner: owner(), repo: repo(), private: isPrivate() ? 1 : 0 });
  sync();
  const set = <T,>(setter: (v: T) => void) => (v: T) => { setter(v); queueMicrotask(sync); };

  const owners = () => (current().owners.length ? current().owners : [current().username]);

  return (
    <div class="space-y-3 text-left">
      <label class="block space-y-1">
        <span class="text-xs text-muted-foreground">{__("Git account")}</span>
        <select class={fieldClass} value={account()} onChange={(e) => {
          const next = props.accounts.find((a) => a.name === e.currentTarget.value);
          set(setAccount)(e.currentTarget.value);
          set(setOwner)(next?.username || '');
        }}>
          <For each={props.accounts}>{(a) => (
            <option value={a.name} selected={a.name === account()}>{a.name}{a.is_default ? ' (default)' : ''}</option>
          )}</For>
        </select>
      </label>
      <div class="flex items-end gap-2">
        <label class="block flex-1 space-y-1">
          <span class="text-xs text-muted-foreground">{__("Owner")}</span>
          <select class={fieldClass} value={owner()} onChange={(e) => set(setOwner)(e.currentTarget.value)}>
            <For each={owners()}>{(o: string) => <option value={o} selected={o === owner()}>{o}</option>}</For>
          </select>
        </label>
        <span class="pb-2 text-muted-foreground">/</span>
        <label class="block flex-1 space-y-1">
          <span class="text-xs text-muted-foreground">{__("Repository")}</span>
          <input class={fieldClass} value={repo()} onInput={(e) => set(setRepo)(e.currentTarget.value)} />
        </label>
      </div>
      <label class="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={isPrivate()} onChange={(e) => set(setIsPrivate)(e.currentTarget.checked)} />
        {__("Private (only used when the repository is created)")}
      </label>
      <p class="text-xs text-muted-foreground">
        {__("If")} <code>{owner()}/{repo()}</code> {__("doesn't exist it will be created, then the app is committed and pushed.")}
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

function Pill(props: { tone?: string; dot?: boolean; class?: string; children?: any }) {
  return (
    <span class={cn(
      'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset',
      TONES[props.tone || 'neutral'], props.class
    )}>
      <Show when={props.dot}><span class="h-1.5 w-1.5 rounded-full bg-current" /></Show>
      {props.children}
    </span>
  );
}

const SEGMENT_TONES = {
  blue: 'bg-blue-500/10 text-blue-400',
  amber: 'bg-amber-500/10 text-amber-500',
  yellow: 'bg-yellow-500/10 text-yellow-500',
  violet: 'bg-violet-500/10 text-violet-400',
};

/** One segment of the git button group; tinted when it has pending work. */
function GitSegment(props: { icon: any; label: string; title: string; onClick: () => void; active?: boolean; tone?: string }) {
  return (
    <button
      type="button"
      onClick={() => props.onClick()}
      title={props.title}
      aria-label={props.title}
      class={cn(
        'inline-flex h-8 items-center gap-1.5 px-2.5 text-xs font-medium transition-colors hover:bg-accent hover:text-foreground',
        props.active ? SEGMENT_TONES[props.tone || 'blue'] : 'text-muted-foreground'
      )}
    >
      <Dynamic component={props.icon} class="h-3.5 w-3.5" />
      <span class="hidden @[21rem]:inline">{props.label}</span>
    </button>
  );
}

/** "https://github.com/owner/repo.git" → "owner/repo" */
function shortRemote(url?) {
  if (!url) return '';
  const m = url.match(/[:/]([^/:]+\/[^/]+?)(?:\.git)?\/?$/);
  return m ? m[1] : url;
}

/** The app's own icon on its color, or its initials. */
function AppIcon(props: { app: any; color: string; class?: string }) {
  return (
    <div
      class={cn("flex flex-shrink-0 items-center justify-center rounded-xl text-white shadow-sm ring-1 ring-inset ring-white/10", props.class ?? "h-11 w-11")}
      style={{ "background-color": props.color }}
    >
      <Show when={props.app.icon} fallback={<span class="text-base font-semibold">{loopar.utils.avatar(props.app.name)}</span>}>
        <DynamicIcon icon={{ value: props.app.icon }} class="h-6 w-6" />
      </Show>
    </div>
  );
}

/** A card per app: its rows are plain records (a refresh brings new ones), so the derived values are plain too. */
function AppCard(props: { app: any; action: typeof sendAppAction }) {
  const app = props.app;
  const action = props.action;
  const color = loopar.bgColor(app.name);
  const isFramework = !!app.is_framework;
  const isInstalled = !!(app.installed || isFramework);
  const mismatch = !!app.folder_mismatch;
  const needsUpdate = !!app.installed && app.installed_version !== app.version;
  const isRollback = needsUpdate && compareVersion(app.version, app.installed_version) < 0;
  const hasGitDir = !!(app.has_git || isFramework);
  const hasRemote = !!app.remote_url;

  const status = app.repo_status || null;
  const dirtyCount = status?.files?.length || 0;
  const ahead = status?.ahead || 0;
  const behind = status?.behind || 0;
  const branch = status?.branch || '';
  const isDirty = dirtyCount > 0;
  const tracksUpstream = hasRemote && status?.upstream !== false;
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
    if (mismatch) return { label: __('Folder mismatch'), tone: 'amber' };
    if (needsUpdate) {
      return isRollback
        ? { label: __('Rollback available'), tone: 'yellow' }
        : { label: __('Update available'), tone: 'orange' };
    }
    if (pinned && canSwitchVersion) return { label: `${__('Pinned')} ${pinnedLabel}`, tone: 'violet' };
    if (isDirty) return { label: `${dirtyCount} ${__('uncommitted')}`, tone: 'amber' };
    if (behind > 0) return { label: `${behind} ${__('behind')}`, tone: 'yellow' };
    if (ahead > 0) return { label: `${ahead} ${__('unpushed')}`, tone: 'blue' };
    if (isInstalled) return { label: __('Up to date'), tone: 'green' };
    return null;
  })();

  const remoteLabel = isFramework ? 'monorepo root' : (shortRemote(app.remote_url) || __('local only'));
  const remoteHref = !isFramework && /^https?:\/\//.test(app.remote_url || '') ? app.remote_url.replace(/\.git$/, '') : null;

  const discard = () => action(app.name, 'discard', repoMode === 'full' ? true : { wasInstalled: app.installed });
  const menu = [
    (repoMode === 'full' || repoMode === 'local') && canSwitchVersion && { key: 'versions', label: __('Versions'), icon: HistoryIcon, tone: 'default', onSelect: () => openVersions(app) },
    (repoMode === 'full' || repoMode === 'local') && canDo('discard') && { key: 'discard', label: __('Discard local changes'), icon: RotateCcwIcon, onSelect: discard },
    // Development: a data migration to ship with the app's next version (app-migrations.js).
    hasGitDir && !app.template_locked && canDo('newMigration') && { key: 'migration', label: __('New data migration'), icon: DatabaseZapIcon, onSelect: () => newMigration(app.name) },
    hasLibs && !libsPending && canLibraries && !mismatch && { key: 'libraries', label: __('Reinstall libraries'), icon: PackageIcon, tone: 'default', onSelect: () => action(app.name, 'libraries') },
    // Not installed here: the folder itself can go (server owner's tenant; the server checks every other site).
    !app.installed && !isFramework && !mismatch && canDo('remove') && { key: 'remove', label: __('Remove from server'), icon: Trash2Icon, onSelect: () => action(app.name, 'remove', true) },
    app.installed && !isFramework && { key: 'uninstall', label: __('Uninstall'), icon: Trash2Icon, onSelect: () => action(app.name, 'uninstall') },
  ].filter(Boolean) as any[];

  return (
    <Card
      class="@container group relative flex h-full min-w-0 flex-col overflow-hidden border-[color:var(--app-border)] shadow-sm transition-[border-color,box-shadow] hover:border-[color:var(--app-border-hover)] hover:shadow-md"
      style={{ '--app-border': loopar.bgColor(app.name, 0.45), '--app-border-hover': loopar.bgColor(app.name, 0.8) }}
    >
      {/* App-colored accent: a top strip plus a faint wash behind the header, so each card reads as its own unit. */}
      <div aria-hidden="true" class="absolute inset-x-0 top-0 h-1" style={{ "background-color": color }} />

      <div
        class="flex items-start gap-3 px-4 pb-2 pt-4"
        style={{ "background-image": `linear-gradient(to bottom, ${loopar.bgColor(app.name, 0.12)}, transparent)` }}
      >
        <AppIcon app={app} color={color} />
        <div class="min-w-0 flex-1">
          <div class="flex min-w-0 items-center gap-2">
            <h3 class="truncate text-lg font-semibold leading-tight tracking-tight">{app.name}</h3>
            <Show when={isFramework}>
              <span title={__("Framework")} class="flex-shrink-0 text-violet-400"><InfinityIcon class="h-4 w-4" /></span>
            </Show>
            <Show when={!!app.is_template}><Pill tone="blue" class="flex-shrink-0">{__("Template")}</Pill></Show>
          </div>
          <p class="mt-0.5 line-clamp-1 text-sm text-muted-foreground" title={app.description || undefined}>
            {app.description || <span class="italic opacity-60">{__("No description")}</span>}
          </p>
        </div>
        <Show when={stateBadge}><Pill tone={stateBadge.tone} dot class="flex-shrink-0">{stateBadge.label}</Pill></Show>
      </div>

      {/* One line of facts: version, install state, branch, remote, sync. */}
      <div class="flex min-w-0 items-center gap-2 px-4 pb-3 text-xs text-muted-foreground">
        <span class="flex-shrink-0 font-mono">v{app.version || '—'}</span>
        <Show when={needsUpdate}>
          <span class="flex-shrink-0 font-mono text-orange-500" title={__("Installed version in the database")}>
            db {app.installed_version}
          </span>
        </Show>
        <Show when={isInstalled && !needsUpdate}>
          <span class="inline-flex flex-shrink-0 items-center gap-1 text-emerald-500">
            <CheckCircle2Icon class="h-3 w-3" />{__("Installed")}
          </span>
        </Show>
        <Show when={hasLibs && !mismatch}>
          <span title={libsTitle} class={cn('inline-flex flex-shrink-0 items-center gap-1',
            libs.state === 'ok' ? 'text-muted-foreground' : libs.state === 'stale' ? 'text-orange-500' : 'text-amber-500')}>
            <PackageIcon class="h-3 w-3" />{libs.libraries?.length || 0}
            <Show when={libsPending}><span>{libs.state === 'missing' ? __('not installed') : __('outdated')}</span></Show>
          </span>
        </Show>
        <Show when={hasGitDir && !mismatch}>
          <span class="text-border">•</span>
          <Show
            when={pinned}
            fallback={
              <Show when={branch}>
                <span class="inline-flex flex-shrink-0 items-center gap-1 font-mono text-foreground/80">
                  <GitBranchIcon class="h-3 w-3" />{branch}
                </span>
              </Show>
            }
          >
            <span class="inline-flex flex-shrink-0 items-center gap-1 font-mono text-violet-400" title={`${__("Pinned to")} ${source.tag || source.short}`}>
              <PinIcon class="h-3 w-3" />{source.tag || source.short}
            </span>
          </Show>
          <Show when={remoteHref} fallback={<span class="min-w-0 truncate">{remoteLabel}</span>}>
            <a href={remoteHref} target="_blank" rel="noreferrer" class="min-w-0 truncate hover:text-foreground hover:underline" title={app.remote_url}>
              {remoteLabel}
            </a>
          </Show>
          <Show when={status}>
            <span class="ml-auto flex flex-shrink-0 items-center gap-2 font-mono text-[11px]">
              <Show when={hasRemote && status.upstream === false}><span class="text-amber-500">{__("no upstream")}</span></Show>
              <Show when={tracksUpstream}>
                <span class={ahead > 0 ? 'text-blue-400' : ''} title={__("Commits ahead")}>↑{ahead}</span>
                <span class={behind > 0 ? 'text-yellow-500' : ''} title={__("Commits behind")}>↓{behind}</span>
              </Show>
            </span>
          </Show>
        </Show>
      </div>

      <Show when={mismatch}>
        <div class="mx-4 mb-3 flex gap-2 rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-500 ring-1 ring-inset ring-amber-500/20">
          <TriangleAlertIcon class="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
          <p class="min-w-0 break-words">
            {__("Folder")} <code class="font-mono">apps/{app.folder}</code> {__("must be renamed to")} <code class="font-mono">apps/{app.name}</code> {__("to manage this app.")}
          </p>
        </div>
      </Show>

      <div class="mt-auto flex flex-wrap items-center gap-2 border-t border-border/60 px-3 py-2">
        <Show when={!!app.template_host && !mismatch && canDo('publishDemo')}>
          <Button size="sm" variant="primeblue" class="h-8" onClick={() => publishDemo(app)}
            title={__("Install this template here (if needed) and serve it on its own domain")}>
            <LayoutTemplateIcon class="mr-1.5 h-4 w-4" /> {__("Publish demo")}
          </Button>
        </Show>
        <Show when={libsPending && canLibraries && !mismatch}>
          <Button size="sm" variant="secondary" class="h-8" onClick={() => action(app.name, 'libraries')} title={libsTitle}>
            <PackageIcon class="mr-1.5 h-4 w-4" /> {libs.state === 'missing' ? __("Install libraries") : __("Update libraries")}
          </Button>
        </Show>
        <Show when={!isInstalled && !mismatch && !app.template_locked}>
          <Button size="sm" variant={app.is_template ? 'secondary' : 'primeblue'} class="h-8" onClick={() => action(app.name, 'install')}
            title={libsBlocked || (app.is_template ? __('Install the template itself (development only: to edit the template)') : undefined)}>
            <FolderDownIcon class="mr-1.5 h-4 w-4" /> {__("Install")}
          </Button>
        </Show>
        <Show when={needsUpdate && !mismatch}>
          <Button
            size="sm"
            class={cn('h-8 text-white', isRollback ? 'bg-yellow-600 hover:bg-yellow-600/80' : 'bg-orange-500 hover:bg-orange-500/80')}
            onClick={() => action(app.name, 'reinstall')}
            title={libsBlocked || (isRollback
              ? `Rollback DB to ${app.version} (currently ${app.installed_version})`
              : `Update DB to ${app.version} (currently ${app.installed_version})`)}
          >
            <Show when={isRollback} fallback={<><RefreshCcwDotIcon class="mr-1.5 h-4 w-4" /> {__("Update")}</>}>
              <RotateCcwIcon class="mr-1.5 h-4 w-4" /> {__("Rollback")}
            </Show>
          </Button>
        </Show>

        <Show when={pinned && canSwitchVersion && !mismatch}>
          <Button size="sm" variant="ghost" class="h-8 text-violet-400 hover:bg-violet-500/10 hover:text-violet-300"
            title={__("Move the code back to the latest version")} onClick={() => switchVersion(app, 'latest')}>
            <ArrowUpFromLineIcon class="mr-1.5 h-4 w-4" /> {__("Latest")}
          </Button>
        </Show>

        <Show when={repoMode === 'full' && (canPull || canCommit || canPush)}>
          <div class="inline-flex divide-x divide-border overflow-hidden rounded-md ring-1 ring-inset ring-border">
            <Show when={canPull}><GitSegment icon={ArrowDownToLineIcon} label={__("Pull")} tone="yellow" active={behind > 0}
              title={isFramework ? 'Pull framework from remote' : 'Pull from remote'}
              onClick={() => action(app.name, 'pull')} /></Show>
            <Show when={canCommit}><GitSegment icon={GitCommitHorizontalIcon} label={__("Commit")} tone="amber" active={isDirty}
              title={isFramework ? 'Commit framework changes' : 'Commit local changes'}
              onClick={() => action(app.name, 'commit')} /></Show>
            <Show when={canPush}><GitSegment icon={ArrowUpFromLineIcon} label={__("Push")} tone="blue" active={ahead > 0}
              title={isFramework ? 'Push framework to remote' : 'Push to remote'}
              onClick={() => action(app.name, 'push')} /></Show>
          </div>
        </Show>

        <Show when={repoMode === 'local' && (canCommit || canPublish)}>
          <div class="inline-flex divide-x divide-border overflow-hidden rounded-md ring-1 ring-inset ring-border">
            <Show when={canCommit}><GitSegment icon={GitCommitHorizontalIcon} label={__("Commit")} tone="amber" active={isDirty}
              title={__("Commit local changes")} onClick={() => action(app.name, 'commit')} /></Show>
            <Show when={canPublish}><GitSegment icon={CloudUploadIcon} label={__("Publish")} tone="violet" active
              title={__("Connect to a remote and push existing history")} onClick={() => action(app.name, 'publish')} /></Show>
          </div>
        </Show>

        <Show when={repoMode === 'none' && canPublish}>
          <Button size="sm" variant="ghost" class="h-8 text-violet-400 hover:bg-violet-500/10 hover:text-violet-300"
            title={__("Initialize git, link to a remote, and push the initial commit")}
            onClick={() => action(app.name, 'publish')}>
            <CloudUploadIcon class="mr-1.5 h-4 w-4" /> {__("Publish")}
          </Button>
        </Show>

        <div class="ml-auto flex items-center gap-0.5">
          <Show when={isInstalled}>
            <Link
              variant="ghost"
              inModal
              onSaved={() => loopar.refresh()}
              to={`/desk/App/update?name=${encodeURIComponent(app.name)}`}
              title={__("Edit")}
              class="h-8 w-8 justify-center p-0 text-muted-foreground hover:text-foreground"
            >
              <PencilIcon class="h-4 w-4" />
            </Link>
          </Show>
          <Show when={menu.length > 0}>
            <DropdownMenu placement="bottom-end">
              <DropdownMenuTrigger
                as="button"
                type="button"
                title={__("More")}
                aria-label={__("More")}
                class="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                <MoreHorizontalIcon class="h-4 w-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <For each={menu}>{(m) => (
                  <DropdownMenuItem onSelect={m.onSelect}
                    class={cn("gap-2 [&_svg]:size-4", m.tone !== 'default' && "text-destructive focus:text-destructive")}>
                    <Dynamic component={m.icon} />{m.label}
                  </DropdownMenuItem>
                )}</For>
              </DropdownMenuContent>
            </DropdownMenu>
          </Show>
        </div>
      </div>
    </Card>
  );
}

/**
 * Publish-demo form (same pattern as PublishForm: the dialog's OK reads `state`).
 * Template host tenant only: the template itself is the demo, served on its domain.
 */
function PublishDemoForm(props: { app: any; state: Record<string, any> }) {
  const [domain, setDomain] = createSignal<string>(props.app.default_demo_domain || '', { ownedWrite: true });
  const sync = (value: string) => Object.assign(props.state, { domain: value.trim().toLowerCase() });
  sync(domain());

  return (
    <div class="space-y-3 text-left">
      <label class="block space-y-1">
        <span class="text-xs text-muted-foreground">{__("Domain")}</span>
        <input class={fieldClass} value={domain()} onInput={(e) => { setDomain(e.currentTarget.value); sync(e.currentTarget.value); }} />
      </label>
      <p class="text-xs text-muted-foreground">
        <code>{props.app.name}</code> {props.app.installed ? __("is installed here;") : __("(and the apps it requires) is installed here;")}{" "}
        {__("it is served on")} <code>{domain() || '…'}</code>{__(", added to this tenant's Domains (it must point to this server). Updating the template updates the demo.")}
      </p>
    </div>
  );
}

function publishDemo(app?) {
  const state: Record<string, any> = {};
  loopar.dialog({
    type: "confirm",
    title: `Publish demo of ${app.name}`,
    content: () => <PublishDemoForm app={app} state={state} />,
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
function VersionsList(props: { data: any; onPick: (target: string) => void }) {
  const { versions = [], head, installed, can_switch: canSwitch } = props.data;
  const sameVersion = (v?) => installed && (installed.commit ? installed.commit === v.commit : installed.version === v.version);

  return (
    <div class="space-y-3 text-left">
      <div class="space-y-1 rounded-md bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
        <div>
          {__("Code on this server")}:{' '}
          {head
            ? head.pinned
              ? <span class="font-mono text-violet-400">{__("pinned to")} {head.tag || head.short}</span>
              : <span class="font-mono text-foreground/80">{head.branch} ({head.short}){head.tag ? ` · ${head.tag}` : ''}</span>
            : <span class="italic">{__("unknown")}</span>}
        </div>
        <div>
          {__("This site's database")}:{' '}
          {installed
            ? <span class="font-mono text-foreground/80">v{installed.version}{installed.commit ? ` (${installed.commit.slice(0, 7)})` : ''}</span>
            : <span class="italic">{__("no recorded source yet (recorded from its next install or update)")}</span>}
        </div>
      </div>

      <Show when={head?.pinned && canSwitch}>
        <Button size="sm" variant="secondary" class="w-full" onClick={() => props.onPick('latest')}>
          <ArrowUpFromLineIcon class="mr-1.5 h-4 w-4" /> {__("Return to the latest version")}
        </Button>
      </Show>

      <Show
        when={versions.length}
        fallback={<p class="text-sm text-muted-foreground">{__("No versions yet. A version is tagged when a commit ships a new installer version.")}</p>}
      >
        <div class="max-h-80 divide-y divide-border overflow-y-auto rounded-md ring-1 ring-inset ring-border">
          <For each={versions}>{(v: any) => {
            const isCode = head?.commit === v.commit;
            return (
              <div class="flex items-center gap-3 px-3 py-2 text-sm">
                <TagIcon class="h-3.5 w-3.5 flex-shrink-0 text-muted-foreground" />
                <span class="font-mono font-medium">v{v.version}</span>
                <span class="font-mono text-xs text-muted-foreground">{v.short}</span>
                <span class="text-xs text-muted-foreground">{shortDate(v.date)}</span>
                <span class="ml-auto flex items-center gap-1.5">
                  <Show when={isCode}><Pill tone="violet">{__("code")}</Pill></Show>
                  <Show when={sameVersion(v)}><Pill tone="green">{__("this site")}</Pill></Show>
                  <Show when={!isCode && canSwitch}>
                    <Button size="sm" variant="ghost" class="h-7 px-2 text-xs" onClick={() => props.onPick(v.tag)}>
                      {__("Use")}
                    </Button>
                  </Show>
                </span>
              </div>
            );
          }}</For>
        </div>
      </Show>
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
        content: () => <VersionsList data={data} onPick={(target) => {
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
      // A pull that changed files starts a build: its output is a job too.
      setTimeout(() => loopar.refresh(), 600);
    }).catch(() => {});
  };

  if (action === 'commit') {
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
        title: `Commit ${isFramework ? 'framework' : appName}`,
        content: summary,
        size: "lg",
      },  () => {
        loopar.prompt({
          title: `Commit ${isFramework ? 'framework' : appName}`,
          label: 'Commit message',
          placeholder: 'Describe your changes',
          initialValue: diff.suggested_message || '',
          ok: (message?) => {
            dispatch('commit', { app_name: appName, message });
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
        content: () => <PublishForm appName={appName} accounts={accounts} state={state} />,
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
  const [jobs, setJobs] = createSignal<any[]>([], { ownedWrite: true });
  const handled = new Set<string>();
  let lastEvent = 0;
  let current: any[] = [];
  const setCurrent = (next: any[]) => { current = next; setJobs(next); };

  // Once per job, whichever reports the end first (realtime or a poll).
  const onEnded = (job?) => {
    if (!job?.id || handled.has(job.id)) return;
    handled.add(job.id);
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
    const rest = current.filter((j) => j.id !== job.id);
    setCurrent(isActiveJob(job) ? [...rest, job] : rest);
    if (!isActiveJob(job)) onEnded(job);
  };

  onSettled(() => {
    const read = () => loopar.call('App Manager', 'jobs', { freeze: false, notifyError: false })
      .then((r) => {
        const active = r?.jobs || [];
        // A job we were showing that is no longer active ended: ask how.
        for (const gone of current.filter((j) => !active.some((a) => a.id === j.id))) {
          loopar.call('App Manager', 'job', { query: { id: gone.id }, freeze: false, notifyError: false })
            .then((res) => res?.job && track(res.job))
            .catch(() => track({ ...gone, state: 'failed', error: __("interrupted: the server restarted while it ran") }));
        }
        setCurrent(active);
      })
      .catch(() => {});
    read();
    // Safety net for realtime: while something runs, re-read when the socket
    // is down, or after a long silence when it is up.
    const timer = setInterval(() => {
      if (current.length && shouldPoll(lastEvent)) read();
    }, 3000);
    // A job started from a card shows in the strip at once (no realtime needed).
    trackStarted = track;
    return () => {
      clearInterval(timer);
      if (trackStarted === track) trackStarted = null;
    };
  });

  useJobEvents((event) => {
    lastEvent = Date.now();
    track(event);
  });

  return (
    <Show when={jobs().length}>
      {/* Sticky under the top bar: the running job stays in sight while scrolling the cards. */}
      <div class="sticky top-[calc(var(--spacing-header-height)+0.5rem)] z-30 mb-4 space-y-2">
        <For each={jobs()}>{(job: any) => {
          const percent = () => {
            const { done = 0, total = 0 }: Record<string, any> = job.progress || {};
            return job.percent ?? (total ? Math.round((done / total) * 100) : null);
          };
          return (
            <button
              type="button"
              onClick={() => openJobProgress(job, { entity: 'App Manager' })}
              class="relative flex w-full items-center gap-3 overflow-hidden rounded-lg border border-primary/30 bg-background/95 px-3 py-2 text-left text-sm shadow-md backdrop-blur transition-colors hover:bg-accent"
            >
              <Show when={percent() != null}>
                <span aria-hidden="true" class="absolute inset-y-0 left-0 bg-primary/10 transition-[width] duration-500" style={{ width: `${percent()}%` }} />
              </Show>
              <Loader2Icon class="relative h-4 w-4 flex-shrink-0 animate-spin text-primary" />
              <span class="relative flex-shrink-0 font-medium">{job.title}</span>
              <span class="relative min-w-0 flex-1 truncate text-muted-foreground">{job.step}</span>
              <Show when={percent() != null}><span class="relative flex-shrink-0 font-mono text-xs text-muted-foreground">{percent()}%</span></Show>
              <span class="relative flex-shrink-0 text-xs text-primary">{__("View")}</span>
            </button>
          );
        }}</For>
      </div>
    </Show>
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
});

const gridTemplate = (app?) => <AppCard app={app} action={sendAppAction} />;

export const config = {
  hasSelectAll: false,
  hasSelectRow: false,
  // Apps are managed from their cards, not opened as records.
  openRecords: false,
  customViews: {
    Dependencies: {
      icon: () => <NetworkIcon />,
      label: () => __("Dependencies"),
      render: (ctrl?) => <AppDependencies ctrl={ctrl} onAction={sendAppAction} />,
    },
  },
};

const PENDING_REASON = { pull: 'pulled', version: 'version changed', libraries: 'libraries', removed: 'removed' };

/**
 * Code brought to the server (pulls, versions, libraries, removals) waits for
 * one full build instead of building after each app: this banner lists what
 * changed and starts the build. Control plane only (the server builds once
 * for every site); it goes away when a full build succeeds.
 */
function BuildPendingBanner() {
  const list = useList();
  const pending = (): any[] => list.ctrl?.Document?.build_pending || [];
  const [running, setRunning] = createSignal<any>(null, { ownedWrite: true });
  const allowed = canDo('build');

  // A full build already running when the page opens (started earlier, or from the Tenant Manager).
  onSettled(() => {
    if (!allowed) return;
    loopar.call('App Manager', 'buildPending', { freeze: false, notifyError: false })
      .then((r) => {
        const b = r?.build;
        if (b?.state === 'running' && b.scope === 'all' && b.id) {
          setRunning({ id: b.id, kind: 'build', title: 'Build', state: 'running', meta: { scope: 'all' } });
        }
      })
      .catch(() => {});
  });

  // A full build that ends (from here or the Tenant Manager): read the list again.
  useJobEvents((event) => {
    // Full builds only (an app's libraries install is a 'build' job too).
    if (event?.kind !== 'build' || event?.meta?.scope !== 'all') return;
    if (isActiveJob(event)) return setRunning(() => event);
    setRunning(null);
    if (event.state === 'completed') loopar.refresh({ freeze: false });
  });

  const build = () => {
    loopar.call('App Manager', 'build', { freeze: false })
      .then((r) => {
        if (!r?.job) return;
        setRunning(() => r.job);
        openJobProgress(r.job, { entity: 'App Manager' });
      })
      .catch(() => {}); // error already toasted by http.jsx
  };

  return (
    <Show when={allowed && (pending().length || running())}>
      <div class="mb-4 flex flex-wrap items-center gap-3 rounded-lg bg-amber-500/10 px-3 py-2 text-sm ring-1 ring-inset ring-amber-500/25">
        <TriangleAlertIcon class="h-4 w-4 flex-shrink-0 text-amber-500" />
        <div class="min-w-0 flex-1">
          <span class="font-medium text-amber-500">{__("Needs a build")}</span>
          <Show when={pending().length > 0}>
            <span class="text-muted-foreground">
              {' · '}{pending().map((p) => `${p.app} (${__(PENDING_REASON[p.reason] || p.reason)})`).join(', ')}
            </span>
          </Show>
          <p class="text-xs text-muted-foreground">
            {__("Bring in every app first, then build once: the build applies them to every site on this server.")}
          </p>
        </div>
        <Show
          when={running()}
          fallback={
            <Button size="sm" class="h-8 bg-amber-500 text-white hover:bg-amber-500/80" onClick={build}>
              <RefreshCcwDotIcon class="mr-1.5 h-4 w-4" /> {__("Build now")}
            </Button>
          }
        >
          <Button size="sm" variant="secondary" class="h-8" onClick={() => openJobProgress(running(), { entity: 'App Manager' })}>
            <Loader2Icon class="mr-1.5 h-4 w-4 animate-spin" /> {__("Building…")}
          </Button>
        </Show>
      </div>
    </Show>
  );
}

/** On a tenant that isn't the control plane: where code work happens instead. */
function ControlPlaneNote() {
  const list = useList();
  const planes = (): any[] => list.ctrl?.Document?.control_plane || [];
  return (
    <Show when={!canDo('pull')}>
      <div class="mb-4 flex items-start gap-2 rounded-lg bg-muted/40 px-3 py-2 text-xs text-muted-foreground ring-1 ring-inset ring-border">
        <InfinityIcon class="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-violet-400" />
        <p class="min-w-0">
          {__("Code work (git, versions, Get App) runs on the control plane, for every site on this server")}
          <Show when={planes().length > 0}>
            {": "}
            <For each={planes()}>{(p: any, i) => (
              <span>{i() > 0 && ', '}<a class="font-mono text-foreground/80 hover:underline" href={`//${p.domain}/desk/App%20Manager/list`}>{p.domain}</a></span>
            )}</For>
          </Show>
          {'. '}{__("Here you install, update or uninstall the apps for this site.")}
        </p>
      </div>
    </Show>
  );
}

export default function AppManagerList() {
  return (
    <ListLayout actions={actions()} gridTemplate={gridTemplate} gridMinWidth="24rem">
      <ControlPlaneNote />
      <BuildPendingBanner />
      <ActiveJobs />
    </ListLayout>
  );
}
