import { createEffect, createSignal, Show } from 'solid-js';
import { useForm, FormLayout } from '@loopar/form';
import { loopar, __ } from 'loopar';
import { Button } from '@cn/components/ui/button';
import { CheckIcon, CopyIcon, Loader2, RefreshCwIcon } from '@@tools/icons';
import type definition from '../calendar.def.ts';

type FeedState = { loading: boolean; url: string; denied: boolean };

/**
 * Slot `feed` of the Calendar form: the link calendar apps subscribe to
 * (iCalendar feed) to show this calendar's events on a phone or a computer.
 */
function Feed() {
  const { getValue } = useForm<typeof definition>();
  const name = () => getValue('name');
  const [state, setState] = createSignal<FeedState>({ loading: true, url: '', denied: false }, { ownedWrite: true });
  const [copied, setCopied] = createSignal(false, { ownedWrite: true });

  const load = (action: string) => {
    if (!name()) return;
    setState((s) => ({ ...s, loading: true }));
    loopar.call('Calendar', action, {
      query: { name: name() },
      freeze: false,
      notifyError: action !== 'feedUrl',
      success: (r?) => setState({ loading: false, url: r?.feed_url || '', denied: false }),
      error: () => setState((s) => ({ ...s, loading: false, denied: action === 'feedUrl' })),
    });
  };

  createEffect(name, () => { load('feedUrl'); });

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(state().url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      loopar.dialog?.({ type: 'alert', title: __('Subscribe'), content: state().url });
    }
  };

  const reset = () => loopar.dialog({
    type: 'confirm',
    title: __('New link'),
    content: __('The current link stops working: everyone subscribed has to subscribe again with the new one.'),
    ok: () => load('resetFeed'),
  });

  // A calendar that isn't saved yet has no link.
  return (
    <Show when={name() && !state().denied}>
      <div class="mb-4 w-full rounded-xl border bg-card">
        <div class="border-b px-4 py-3">
          <span class="font-semibold">{__('Subscribe')}</span>
          <p class="mt-0.5 text-sm text-muted-foreground">
            {__('Add this link in Google Calendar, Apple Calendar or Outlook ("subscribe" or "from URL") to see these events there. Anyone with the link can read them.')}
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-2 px-4 py-3">
          <Show when={!(state().loading && !state().url)} fallback={<Loader2 class="size-5 animate-spin text-muted-foreground" />}>
            <input
              readonly
              value={state().url}
              onFocus={(e) => e.currentTarget.select()}
              class="min-w-0 flex-1 rounded-md border bg-background px-3 py-2 font-mono text-xs"
            />
            <Button type="button" variant="secondary" size="sm" onClick={copy}>
              <Show when={copied()} fallback={<CopyIcon class="mr-1 size-4" />}><CheckIcon class="mr-1 size-4" /></Show>
              {copied() ? __('Copied') : __('Copy')}
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={reset} disabled={state().loading}>
              <RefreshCwIcon class="mr-1 size-4" /> {__('New link')}
            </Button>
          </Show>
        </div>
      </div>
    </Show>
  );
}

const SLOTS = { feed: Feed };

export default function CalendarForm() {
  return <FormLayout slots={SLOTS} />;
}
