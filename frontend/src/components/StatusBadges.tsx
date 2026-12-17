export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    Received: 'bg-slate-100 text-slate-700 border-slate-300',
    Routed: 'bg-sky-50 text-sky-800 border-sky-200',
    'In Progress': 'bg-indigo-50 text-indigo-800 border-indigo-200',
    Resolved: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${
        styles[status] ?? 'bg-slate-100 text-slate-700 border-slate-300'
      }`}
    >
      {status}
    </span>
  );
}

export function RouteBadge({ routeStatus }: { routeStatus: string }) {
  const styles: Record<string, string> = {
    'Auto-Routed': 'bg-teal-50 text-teal-800 border-teal-200',
    'Manual Review': 'bg-amber-50 text-amber-800 border-amber-200',
    'Human-Reviewed': 'bg-violet-50 text-violet-800 border-violet-200',
  };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${
        styles[routeStatus] ?? 'bg-slate-100 text-slate-700 border-slate-300'
      }`}
    >
      {routeStatus}
    </span>
  );
}

export function EscalationBadge({ escalated }: { escalated: boolean }) {
  if (!escalated) return null;
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
      SLA Escalated
    </span>
  );
}
