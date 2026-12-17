import { createEffect, createSignal } from 'solid-js';
import { useForm, FormLayout } from '@loopar/form';
import loopar from 'loopar';
import { ArrowRightLeft, ExternalLink } from '@@tools/icons';
import type definition from '../contact-message.def.ts';

/**
 * Contact Message form: the message, and — when an installed app takes
 * leads (apps/<app>/leads.ts) — "Convert to …" to turn it into a record of
 * that app's pipeline. A converted message opens what it became.
 */
export default function ContactMessageForm() {
  const { getValue } = useForm<typeof definition>();
  const name = () => getValue('name');
  const status = () => getValue('status');
  const convertedDocument = () => getValue('converted_document');
  const convertedName = () => getValue('converted_name');
  const [targets, setTargets] = createSignal<any[]>([], { ownedWrite: true });

  createEffect(
    () => [name(), convertedName()] as const,
    ([n, converted]) => {
      if (!n || converted) return;
      loopar.call('Contact Message', 'leadTargets', { query: { name: n }, freeze: false })
        .then((r) => setTargets(r?.targets || []))
        .catch(() => setTargets([]));
    },
  );

  const convert = (target: any) => (e?) => {
    e?.preventDefault?.();
    loopar.confirm(`Convert this message to ${target.label.toLowerCase()}?`, () =>
      loopar.call('Contact Message', 'convertToLead', {
        query: { name: name() }, body: { app: target.app },
        success: (r?) => r?.navigate && loopar.navigate(r.navigate),
      }));
  };

  const actions = () => {
    const list: Record<string, any> = {};
    if (convertedDocument() && convertedName()) {
      list.converted = { label: `Open ${convertedDocument()}`, icon: ExternalLink, to: `/desk/${convertedDocument()}/update?name=${encodeURIComponent(convertedName())}`, group: 'open' };
    } else if (name() && status() !== 'Spam') {
      for (const t of targets()) list[`lead_${t.app}`] = { label: `Convert to ${t.label}`, icon: ArrowRightLeft, onClick: convert(t) };
    }
    return list;
  };

  return <FormLayout actions={actions()} />;
}
