# Forms, lists and screens (client/*.tsx)
> A button in the header, something that reacts to a field, a component inside a form, or a custom list or view.

React 19, Tailwind 4, shadcn (`@cn/components/ui/button`), icons of `lucide-react`. The form already draws itself from the definition: write a file only for what the definition can't say. First see if a `formula`, `display_on` or `required_on` does it.

```tsx file=night-shift/client/night-shift-form.tsx
import loopar from 'loopar';
import { useForm, useFormEvents, FormLayout } from '@loopar/form';
import { useFieldEvent } from '@loopar/document';
import { Check } from 'lucide-react';
import type definition from '../night-shift.def.ts';

export default function NightShiftForm() {
  const { getValue, setValue } = useForm<typeof definition>();
  const name = getValue('name');
  const status = getValue('status');

  useFormEvents({
    validate: (values) => values.ends_at && values.ends_at < values.starts_at && { field: 'ends_at', message: 'It ends before it starts' },
  });
  useFieldEvent<typeof definition>('guard_post', 'change', () => setValue('ends_at', ''));

  const close = (e?) => {
    e?.preventDefault?.();
    loopar.confirm('Close this shift?', () => loopar.call('Night Shift', 'close', { query: { name }, success: () => loopar.refresh() }));
  };

  return (
    <FormLayout
      status={{ label: String(status ?? ''), color: status === 'Closed' ? 'green' : 'amber' }}
      actions={name && status !== 'Closed' ? { close: { label: 'Close shift', icon: Check, onClick: close, primary: true } } : {}}
    />
  );
}
```

- A view is a function **without props**: it takes what it needs from the hooks and paints its layout (`FormLayout`, `ListLayout`, `PageLayout`), which already has the header, Save, the history and the fields.
- `getValue('x')` renders again when it changes. `setValue` goes in an event or an effect, never while rendering. Field names and values are typed by the `<typeof definition>`.
- `name` is empty while the record is new: what needs a saved record waits for it.
- `validate` only helps who is typing: the rule goes in the model too.
- `actions`: `{ key: { label, icon, onClick or to, primary, group, danger, disabled, title } }`. One primary at most. `status`: `{ label, color }` (gray, blue, amber, green, red).
- `slots={{ totals: () => <Totals /> }}` draws a component where the definition has `{ element: SLOT, data: { name: "totals" } }`; `summary={<Totals />}` in the panel of the record; children go under the fields.
- `useDocument()` gives `Document` (its `data`, `isNew`), `useFormEvents` also `beforeSave: (values) => false` (cancels) and `afterSave: (r) => …`.
- A list: `import { ListLayout } from '@loopar/list'`, with `actions`, `columns` or `rowActions`. The desk already gives filters, search, sort, totals, export, import, board and calendar.
- `loopar.notify('Done', 'success')`, `loopar.confirm(text, onYes)`, `loopar.dialog({ type: 'confirm', title, content, ok })`, `loopar.navigate('/desk/Night Shift/list')`, `loopar.refresh()`.
- It is also rendered on the server: `window` and `document` only in events and effects.
- Dates, money and numbers with `formatDate`, `formatCurrency`, `formatNumber` of `@global/format`. Colors by their theme names (`bg-muted`, `text-muted-foreground`, `border-border`), never fixed ones: there is a dark mode.
- From `client/`, only types may be imported from server files.
