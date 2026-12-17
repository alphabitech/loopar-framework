import { createSignal, Show } from 'solid-js';
import { ListLayout } from '@loopar/list';
import { loopar } from 'loopar';
import { Check, X, Loader2 } from '@@tools/icons';
import { __ } from "loopar";

const STATUS = { PENDING: 4, APPROVED: 5, REJECTED: 6 };

function fmtDate(value?) {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleString();
}

function statusLabel(s?) {
  s = Number(s);
  if (s === STATUS.APPROVED) return 'Approved';
  if (s === STATUS.REJECTED) return 'Rejected';
  return 'Pending';
}

function ModerationSwitch(props: { row: any }) {
  const [status, setStatus] = createSignal(Number(props.row.status), { ownedWrite: true });
  const [loading, setLoading] = createSignal(false, { ownedWrite: true });

  const set = async (next: number) => {
    if (loading() || status() === next) return;
    setLoading(true);
    try {
      await loopar.call('Comment Manage', 'moderate', { body: { name: props.row.name, status: next }, freeze: false });
      setStatus(next);
    } catch (e) {
      console.error('Comment moderate error:', e);
    } finally {
      setLoading(false);
    }
  };

  const approved = () => status() === STATUS.APPROVED;
  const rejected = () => status() === STATUS.REJECTED;
  const pending = () => !approved() && !rejected();
  const half = 'flex items-center gap-1 px-3 h-8 text-xs font-medium transition-colors disabled:opacity-50';

  return (
    <div class="flex flex-col items-center gap-1">
      <div class={`inline-flex overflow-hidden rounded-full border ${pending() ? 'border-amber-500/60' : 'border-border'}`}>
        <button
          type="button"
          disabled={loading()}
          onClick={() => set(STATUS.REJECTED)}
          title={__("Disapprove")}
          class={`${half} ${rejected() ? 'bg-red-500 text-white' : 'bg-secondary text-secondary-foreground hover:bg-red-500/15'}`}
        >
          <X class="h-3.5 w-3.5" /> {__("Reject")}
        </button>
        <button
          type="button"
          disabled={loading()}
          onClick={() => set(STATUS.APPROVED)}
          title={__("Approve")}
          class={`${half} ${approved() ? 'bg-green-600 text-white' : 'bg-secondary text-secondary-foreground hover:bg-green-500/15'}`}
        >
          <Show when={loading()} fallback={<Check class="h-3.5 w-3.5" />}><Loader2 class="h-3.5 w-3.5 animate-spin" /></Show> {__("Approve")}
        </button>
      </div>
      <span class={`text-[10px] uppercase tracking-wide ${approved() ? 'text-green-600' : rejected() ? 'text-red-600' : 'text-amber-600'}`}>
        {statusLabel(status())}
      </span>
    </div>
  );
}

const COLUMNS = [
  {
    data: { name: 'author' },
    render: (row?) => <span class="font-medium">{row.author}</span>,
  },
  {
    data: { name: 'comment', label: 'Comment' },
    render: (row?) => <span class="line-clamp-2 text-muted-foreground">{row.comment}</span>,
  },
  {
    data: { name: 'target', label: 'On' },
    render: (row?) => (
      <span class="text-xs">
        <span class="font-medium">{row.document}</span>
        {row.document_name ? `: ${row.document_name}` : ''}
      </span>
    ),
  },
  {
    data: { name: 'event_at', label: 'When' },
    render: (row?) => <span class="text-xs text-muted-foreground">{fmtDate(row.event_at)}</span>,
  },
  {
    data: { name: 'status', label: 'Status' },
    headProps: { class: 'text-center' },
    cellProps: { class: 'text-center' },
    render: (row?) => <ModerationSwitch row={row} />,
  },
];

const columns = () => COLUMNS;

export default function CommentManageList() {
  return <ListLayout columns={columns} />;
}
