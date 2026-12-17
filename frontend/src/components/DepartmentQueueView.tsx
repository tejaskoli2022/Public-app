import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle, Lock, RefreshCw } from 'lucide-react';
import { api, type AuthContext } from '../api';
import type { ComplaintDetail } from '../types';
import { EscalationBadge, RouteBadge, StatusBadge, formatDateTime } from './StatusBadges';

interface DepartmentQueueViewProps {
  auth: AuthContext;
  departments: string[];
  onUpdated: () => void;
}

export const DepartmentQueueView: React.FC<DepartmentQueueViewProps> = ({
  auth,
  departments,
  onUpdated,
}) => {
  const [complaints, setComplaints] = useState<ComplaintDetail[]>([]);
  const [deptFilter, setDeptFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [escalatedOnly, setEscalatedOnly] = useState<boolean>(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [newStatus, setNewStatus] = useState<string>('In Progress');
  const [reassignDept, setReassignDept] = useState<string>('');
  const [note, setNote] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const isAuthorized = auth.role === 'department_staff' || auth.role === 'operator' || auth.role === 'admin';

  const loadComplaints = async () => {
    if (!isAuthorized) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api.listComplaints(auth, {
        department: deptFilter || undefined,
        status: statusFilter || undefined,
        escalated_only: escalatedOnly,
      });
      setComplaints(data);
      if (data.length > 0) {
        const match = data.find((c) => c.complaint_id === selectedId) ?? data[0];
        setSelectedId(match.complaint_id);
        setNewStatus(match.status === 'Routed' ? 'In Progress' : match.status === 'In Progress' ? 'Resolved' : match.status);
      } else {
        setSelectedId(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load department queues.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadComplaints();
  }, [auth.role, auth.actor, deptFilter, statusFilter, escalatedOnly]);

  const selected = complaints.find((c) => c.complaint_id === selectedId) ?? null;

  const handleSelect = (item: ComplaintDetail) => {
    setSelectedId(item.complaint_id);
    setNewStatus(
      item.status === 'Routed'
        ? 'In Progress'
        : item.status === 'In Progress'
          ? 'Resolved'
          : item.status === 'Received'
            ? 'Routed'
            : 'Resolved'
    );
    setReassignDept('');
    setNote('');
    setNotice(null);
    setError(null);
  };

  const handleUpdateStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await api.updateComplaintStatus(auth, selected.complaint_id, {
        new_status: newStatus,
        note,
        reassign_department: reassignDept || null,
      });
      setNotice(`Updated ${updated.complaint_id} to ${updated.status}. Audit trail recorded.`);
      setNote('');
      setReassignDept('');
      await loadComplaints();
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status update failed.');
    } finally {
      setSaving(false);
    }
  };

  if (!isAuthorized) {
    return (
      <div className="bg-white rounded-xl border border-amber-200 p-8 text-center max-w-xl mx-auto">
        <Lock className="w-10 h-10 text-amber-600 mx-auto mb-3" />
        <h3 className="text-lg font-semibold text-slate-900">Department Staff, Operator, or Admin Role Required</h3>
        <p className="text-sm text-slate-600 mt-1">
          Switch your role from <code className="bg-slate-100 px-1.5 py-0.5 rounded">{auth.role}</code> to <strong>Department Staff</strong>, <strong>Operator</strong>, or <strong>Administrator</strong> in the top bar to manage queues and transition case states.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Department Queues & Case Workflow</h2>
          <p className="text-sm text-slate-600">
            Manage assigned grievances across all seven civic departments through Received → Routed → In Progress → Resolved.
          </p>
        </div>
        <button
          type="button"
          onClick={loadComplaints}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-sm text-slate-700 cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-3.5 flex flex-wrap items-center gap-3">
        <select
          value={deptFilter}
          onChange={(e) => setDeptFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm bg-white"
        >
          <option value="">All Departments</option>
          {departments.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm bg-white"
        >
          <option value="">All Statuses</option>
          <option value="Received">Received</option>
          <option value="Routed">Routed</option>
          <option value="In Progress">In Progress</option>
          <option value="Resolved">Resolved</option>
        </select>

        <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer ml-1">
          <input
            type="checkbox"
            checked={escalatedOnly}
            onChange={(e) => setEscalatedOnly(e.target.checked)}
            className="rounded border-slate-300 text-rose-600 focus:ring-rose-500"
          />
          Escalated Only
        </label>

        <span className="ml-auto text-xs text-slate-500 mono-num">{complaints.length} matching records</span>
      </div>

      {notice && (
        <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3 text-sm text-emerald-800 flex items-center gap-2">
          <CheckCircle className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="rounded-lg bg-rose-50 border border-rose-200 p-3 text-sm text-rose-800 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Table / List */}
        <div className="lg:col-span-6 space-y-2.5 max-h-[680px] overflow-y-auto pr-1">
          {complaints.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
              No grievances match the selected filters.
            </div>
          ) : (
            complaints.map((c) => {
              const active = c.complaint_id === selected?.complaint_id;
              return (
                <button
                  key={c.complaint_id}
                  type="button"
                  onClick={() => handleSelect(c)}
                  className={`w-full text-left rounded-xl border p-4 transition cursor-pointer ${
                    active ? 'bg-sky-50/50 border-[#0F2942] shadow-xs' : 'bg-white border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                    <span className="font-semibold text-sm text-slate-900 mono-num">{c.complaint_id}</span>
                    <div className="flex flex-wrap gap-1.5">
                      <StatusBadge status={c.status} />
                      <RouteBadge routeStatus={c.route_status} />
                      <EscalationBadge escalated={c.is_escalated} />
                    </div>
                  </div>
                  <p className="text-sm text-slate-700 line-clamp-2 mb-2">{c.complaint_text}</p>
                  <div className="flex flex-wrap items-center justify-between text-xs text-slate-500 gap-2">
                    <span>
                      Dept: <strong className="text-slate-800">{c.assigned_department ?? 'Unassigned'}</strong>
                      {c.area_or_ward ? ` · ${c.area_or_ward}` : ''}
                    </span>
                    <span className="mono-num">
                      {c.sla_deadline ? `SLA: ${formatDateTime(c.sla_deadline)}` : 'No SLA clock'}
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Case Detail & Action Panel */}
        <div className="lg:col-span-6">
          {selected ? (
            <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-6 space-y-5">
              <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-4">
                <div>
                  <div className="text-xs text-slate-500">Case File</div>
                  <h3 className="text-lg font-bold text-slate-900 mono-num">{selected.complaint_id}</h3>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <StatusBadge status={selected.status} />
                  <EscalationBadge escalated={selected.is_escalated} />
                </div>
              </div>

              <div className="bg-slate-50 rounded-lg p-3.5 border border-slate-200/80 text-sm text-slate-800">
                {selected.complaint_text}
              </div>

              <form onSubmit={handleUpdateStatus} className="space-y-3 border-b border-slate-100 pb-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Next Status</label>
                    <select
                      value={newStatus}
                      onChange={(e) => setNewStatus(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                    >
                      <option value="Received">Received</option>
                      <option value="Routed">Routed</option>
                      <option value="In Progress">In Progress</option>
                      <option value="Resolved">Resolved</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Reassign Department (Optional)
                    </label>
                    <select
                      value={reassignDept}
                      onChange={(e) => setReassignDept(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                    >
                      <option value="">Keep ({selected.assigned_department ?? 'Unassigned'})</option>
                      {departments.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Action / Field Note</label>
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Record concise action taken or reassignment reason..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-[#0F2942] hover:bg-[#173b5e] text-white text-sm font-medium transition cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Update Case State'}
                </button>
              </form>

              {/* Routing Decisions Audit Trail */}
              <div>
                <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
                  Preserved Routing Decision History
                </h4>
                <div className="space-y-2">
                  {selected.routing_decisions.map((d) => (
                    <div key={d.id} className="rounded-lg border border-slate-200 p-2.5 text-xs bg-slate-50/70">
                      <div className="flex justify-between font-medium text-slate-800">
                        <span>
                          {d.decision} → {d.assigned_department ?? d.predicted_department ?? 'Manual Review'}
                        </span>
                        <span className="mono-num text-slate-500">{formatDateTime(d.created_at)}</span>
                      </div>
                      <div className="text-slate-600 mt-0.5">
                        Actor: {d.actor_role} ({d.actor_name})
                        {d.confidence_score != null ? ` · Confidence ${(d.confidence_score * 100).toFixed(1)}%` : ''}
                      </div>
                      {d.reason && <div className="text-slate-500 mt-0.5">{d.reason}</div>}
                    </div>
                  ))}
                </div>
              </div>

              {/* Status History */}
              <div>
                <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
                  Status Transitions
                </h4>
                <div className="space-y-1.5">
                  {selected.status_history.map((h) => (
                    <div key={h.id} className="text-xs flex items-start justify-between gap-2 py-1 border-b border-slate-100 last:border-0">
                      <div>
                        <span className="font-semibold text-slate-800">
                          {h.old_status ? `${h.old_status} → ${h.new_status}` : h.new_status}
                        </span>
                        {h.note && <p className="text-slate-600">{h.note}</p>}
                      </div>
                      <span className="text-slate-400 mono-num shrink-0">{formatDateTime(h.created_at)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-sm text-slate-500">
              Select a complaint from the list to view history or update its status.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
