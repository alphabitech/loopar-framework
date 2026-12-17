import { Show } from 'solid-js';
import { useForm, FormLayout } from '@loopar/form';
import { useDocumentConfig } from '@loopar/document';
import { loopar, __ } from 'loopar';
import { ExternalLink, Info, Video } from '@@tools/icons';
import type definition from '../event.def.ts';

/** A desk address of this site opens here, in this tab; any other (Zoom, Meet…) in a new tab. */
function openLink(url?) {
  try {
    const target = new URL(url, window.location.origin);
    // Same site (the port or the scheme it was saved from may differ in dev or behind a proxy): stay here.
    if (target.hostname === window.location.hostname && target.pathname.startsWith('/desk/')) {
      // In the calendar's modal the page underneath is the calendar: go to the meeting itself.
      window.location.assign(`${target.pathname}${target.search}`);
      return;
    }
  } catch { /* not a URL: let the browser try */ }
  window.open(url, '_blank', 'noopener');
}

/**
 * Event form. A managed event (kept by a meeting or another record) reads
 * only: its record changes it, and moving it on the calendar moves that
 * record. Any event with a video call link gets a Join button.
 */
export default function EventForm() {
  const { getValue } = useForm<typeof definition>();
  const name = () => getValue('name');
  const managedBy = () => getValue('managed_by');
  const managedName = () => getValue('managed_by_name');
  const managed = () => getValue('source') === 'Managed' && !!managedBy();
  const link = () => getValue('conference_url');

  // Nothing to save here: the record that keeps it is where it changes.
  useDocumentConfig(() => (managed() ? { readOnly: true, canUpdate: false } : {}));

  const actions = () => {
    const list: Record<string, any> = {};
    if (name() && link()) {
      list.join = { label: __('Join'), icon: Video, onClick: (e?) => { e.preventDefault(); openLink(link()); } };
    }
    if (managed() && managedName()) {
      list.managed = {
        label: `${__('Open')} ${managedName()}`,
        icon: ExternalLink,
        onClick: (e?) => { e.preventDefault(); openLink(`/desk/${encodeURIComponent(managedBy())}/update?name=${encodeURIComponent(managedName())}`); },
      };
    }
    return list;
  };

  return (
    <>
      <Show when={managed()}>
        <div class="mb-3 flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-900 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-100">
          <Info class="mt-0.5 size-4 shrink-0" />
          <span>{__('This event is kept by {what}. Change it there; moving it on the calendar reschedules it.', { what: `${__(managedBy())} ${managedName()}` })}</span>
        </div>
      </Show>
      <FormLayout actions={actions()} />
    </>
  );
}
