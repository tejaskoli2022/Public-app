import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle, Lock, RefreshCw } from 'lucide-react';
import { api, type AuthContext } from '../api';
import type { ComplaintDetail } from '../types';
import { RouteBadge, StatusBadge, formatDateTime } from './StatusBadges';

interface ReviewQueueViewProps {
  auth: AuthContext;
  departments: string[];
  onUpdated: () => void;
}

export const ReviewQueueView: React.FC<ReviewQueueViewProps> = ({
  auth,
  departments,
  onUpdated,
}) => {
  const [queue, setQueue] = useState<ComplaintDetail[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [targetDept, setTargetDept] = useState<string>('Roads');
  const [reason, setReason] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadQueue = async () => {
    setLoading(true);
    setError(null);
    try {
      const items = await api.listReviewQueue(auth);
      setQueue(items);
      if (items.length > 0) {
        const current = items.find((c) => c.complaint_id === selectedId) ?? items[0];
        setSelectedId(current.complaint_id);
        setTargetDept(current.latest_routing?.predicted_department ?? departments[0] ?? 'Roads');
      } else {
        setSelectedId(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load review queue.');
      setQueue([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadQueue();
  }, [auth.role, auth.actor]);

  const selected = queue.find((c) => c.complaint_id === selectedId) ?? null;

  const handleSelect = (item: ComplaintDetail) => {
    setSelectedId(item.complaint_id);
    setTargetDept(item.latest_routing?.predicted_department ?? departments[0] ?? 'Roads');
    setReason('');
    setNotice(null);
    setError(null);
  };

  const handleDecision = async (action: 'CONFIRM' | 'OVERRIDE') => {
    if (!selected) return;
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await api.reviewComplaint(auth, selected.complaint_id, {
        department_name: targetDept,
        action,
        reason,
      });
      setNotice(
        `${updated.complaint_id} routed to ${updated.assigned_department} (${updated.latest_routing?.decision}). Original model score preserved.`
      );
      setReason('');
      await loadQueue();
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit review decision.');
    } finally {
      setSubmitting(false);
    }
  };

  const isAuthorized = auth.role === 'operator' || auth.role === 'admin';

  if (!isAuthorized) {
    return (
      <div className="bg-white rounded-xl border border-amber-200 p-8 text-center max-w-xl mx-auto">
        <Lock className="w-10 h-10 text-amber-600 mx-auto mb-3" />
        <h3 className="text-lg font-semibold text-slate-900">Intake Operator or Admin Role Required</h3>
        <p className="text-sm text-slate-600 mt-1">
          Current role is <code className="bg-slate-100 px-1.5 py-0.5 rounded">{auth.role}</code>. Role-based access control restricts the manual-review queue to Intake Operators and Administrators (TC-09). Switch your role in the top bar to inspect and review uncertain cases.
        </p>
        {error && <p className="text-xs text-rose-700 mt-3 font-medium">API Audit Response: {error}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Confidence-Fallback Manual Review Queue</h2>
          <p className="text-sm text-slate-600">
            Complaints with model confidence below threshold τ or submitted during a classifier outage are held here for human triage.
          </p>
        </div>
        <button
          type="button"
          onClick={loadQueue}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-sm text-slate-700 cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh Queue
        </button>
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
        {/* Queue List */}
        <div className="lg:col-span-5 space-y-2.5">
          {queue.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
              No complaints currently waiting in Manual Review. Try submitting an ambiguous complaint or enabling the Model Outage Simulator in the Admin Center!
            </div>
          ) : (
            queue.map((item) => {
              const active = item.complaint_id === selected?.complaint_id;
              const conf = item.latest_routing?.confidence_score;
              return (
                <button
                  key={item.complaint_id}
                  type="button"
                  onClick={() => handleSelect(item)}
                  className={`w-full text-left rounded-xl border p-4 transition cursor-pointer ${
                    active
                      ? 'bg-amber-50/60 border-amber-400 shadow-xs'
                      : 'bg-white border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="font-semibold text-sm text-slate-900 mono-num">{item.complaint_id}</span>
                    <div className="flex items-center gap-1.5">
                      <RouteBadge routeStatus={item.route_status} />
                      <StatusBadge status={item.status} />
                    </div>
                  </div>
                  <p className="text-sm text-slate-700 line-clamp-2 mb-2">{item.complaint_text}</p>
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>
                      Suggested:{' '}
                      <strong className="text-slate-800">
                        {item.latest_routing?.predicted_department ?? 'Fallback (Model Offline)'}
                      </strong>
                    </span>
                    <span className="mono-num font-medium text-amber-800">
                      {conf != null ? `${(conf * 100).toFixed(1)}% conf.` : 'No score'}
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Review Inspector */}
        <div className="lg:col-span-7">
          {selected ? (
            <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
                <div>
                  <div className="text-xs text-slate-500">Reviewing Case</div>
                  <h3 className="text-lg font-bold text-slate-900 mono-num">{selected.complaint_id}</h3>
                </div>
                <div className="text-right text-xs text-slate-500">
                  <div>Submitted {formatDateTime(selected.created_at)}</div>
                  <div>
                    {selected.area_or_ward ?? 'No Ward'} · {selected.source_channel}
                  </div>
                </div>
              </div>

              <div className="bg-slate-50 rounded-lg p-4 border border-slate-200/80">
                <div className="text-xs font-medium text-slate-500 mb-1">Citizen Grievance Description</div>
                <p className="text-sm text-slate-900 leading-relaxed">{selected.complaint_text}</p>
              </div>

              {/* Model Probability Breakdown */}
              {selected.latest_routing && Object.keys(selected.latest_routing.class_scores).length > 0 ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    <span>Classifier Probability Distribution ({selected.latest_routing.model_version})</span>
                    <span className="mono-num">
                      Threshold τ = {((selected.latest_routing.threshold_used ?? 0.65) * 100).toFixed(0)}%
                    </span>
                  </div>
                  <div className="space-y-2">
                    {Object.entries(selected.latest_routing.class_scores).map(([dept, score]) => {
                      const pct = Math.round(score * 1000) / 10;
                      const isTop = dept === selected.latest_routing?.predicted_department;
                      return (
                        <div key={dept} className="grid grid-cols-12 items-center gap-2 text-xs">
                          <div className={`col-span-4 truncate ${isTop ? 'font-semibold text-slate-900' : 'text-slate-600'}`}>
                            {dept}
                          </div>
                          <div className="col-span-6 h-2.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${isTop ? 'bg-amber-500' : 'bg-slate-300'}`}
                              style={{ width: `${Math.max(pct, 1.5)}%` }}
                            />
                          </div>
                          <div className="col-span-2 text-right mono-num text-slate-700 font-medium">{pct.toFixed(1)}%</div>
                        </div>
                      );
                    })}
                  </div>

                  {selected.latest_routing.top_terms.length > 0 && (
                    <div className="pt-1">
                      <div className="text-xs text-slate-500 mb-1.5">Top TF-IDF Terms Influencing Prediction:</div>
                      <div className="flex flex-wrap gap-1.5">
                        {selected.latest_routing.top_terms.map((t) => (
                          <span
                            key={t.term}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-xs mono-num"
                          >
                            “{t.term}”
                            <span className="text-slate-400">({t.impact >= 0 ? '+' : ''}{t.impact.toFixed(2)})</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900">
                  <strong>Fallback Record:</strong> {selected.latest_routing?.reason ?? 'Model prediction unavailable; manual assignment required.'}
                </div>
              )}

              {/* Operator Action Controls */}
              <div className="border-t border-slate-200 pt-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Assign Department</label>
                    <select
                      value={targetDept}
                      onChange={(e) => setTargetDept(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                    >
                      {departments.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Reviewer Reason (Required for Override)
                    </label>
                    <input
                      type="text"
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="e.g., Bio-waste near clinic belongs to Public Health"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-2.5">
                  {selected.latest_routing?.predicted_department &&
                    targetDept === selected.latest_routing.predicted_department && (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => handleDecision('CONFIRM')}
                        className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium transition cursor-pointer"
                      >
                        Confirm Suggested ({selected.latest_routing.predicted_department})
                      </button>
                    )}
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleDecision('OVERRIDE')}
                    className="px-4 py-2 rounded-lg bg-[#0F2942] hover:bg-[#173b5e] text-white text-sm font-medium transition cursor-pointer"
                  >
                    Assign & Record Decision ({targetDept})
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-sm text-slate-500">
              Select a complaint from the manual-review list to inspect model scores and assign a department.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
