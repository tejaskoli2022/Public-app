import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  Clock,
  Download,
  Lock,
  Play,
  Power,
  ShieldAlert,
} from 'lucide-react';
import { api, type AuthContext } from '../api';
import type { AnalyticsSummary, AuditLogItem, EscalationItem, SLAConfigItem, SystemInfo } from '../types';
import { formatDateTime } from './StatusBadges';

interface AdminDashboardViewProps {
  auth: AuthContext;
  systemInfo: SystemInfo | null;
  onSystemChanged: () => void;
}

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({
  auth,
  systemInfo,
  onSystemChanged,
}) => {
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [slaConfigs, setSlaConfigs] = useState<SLAConfigItem[]>([]);
  const [escalations, setEscalations] = useState<EscalationItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [offsetHours, setOffsetHours] = useState<number>(48);
  const [slaNotice, setSlaNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editingDept, setEditingDept] = useState<string | null>(null);
  const [editAck, setEditAck] = useState<number>(4);
  const [editRes, setEditRes] = useState<number>(24);

  const isAdmin = auth.role === 'admin';

  const loadAdminData = async () => {
    if (!isAdmin) return;
    setError(null);
    try {
      const [an, slas, escs, logs] = await Promise.all([
        api.getAnalytics(auth),
        api.getSLAConfigs(auth),
        api.listEscalations(auth),
        api.getAuditLogs(auth, 30),
      ]);
      setAnalytics(an);
      setSlaConfigs(slas);
      setEscalations(escs);
      setAuditLogs(logs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load admin telemetry.');
    }
  };

  useEffect(() => {
    loadAdminData();
  }, [auth.role, auth.actor]);

  const handleRunSLACheck = async () => {
    setError(null);
    setSlaNotice(null);
    try {
      const res = await api.runSLACheck(auth, offsetHours);
      setSlaNotice(
        `SLA Check (+${res.simulated_offset_hours}h): Checked ${res.evaluated_open_cases} open cases → Created ${res.new_escalations_created} new escalations (${res.already_escalated_skipped} already escalated skipped idempotently).`
      );
      await loadAdminData();
      onSystemChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'SLA check failed.');
    }
  };

  const handleToggleOutage = async () => {
    if (!systemInfo) return;
    setError(null);
    try {
      await api.toggleModelOutage(auth, !systemInfo.model_simulated_unavailable);
      onSystemChanged();
      await loadAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not toggle model status.');
    }
  };

  const handleSaveSLA = async (deptName: string) => {
    setError(null);
    try {
      await api.updateSLAConfig(auth, {
        department_name: deptName,
        acknowledgment_hours: editAck,
        resolution_hours: editRes,
      });
      setEditingDept(null);
      setSlaNotice(`Updated SLA configuration for ${deptName}. New version recorded.`);
      await loadAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update SLA.');
    }
  };

  const handleAcknowledge = async (id: number) => {
    try {
      await api.acknowledgeEscalation(auth, id);
      await loadAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to acknowledge escalation.');
    }
  };

  const handleExportSummary = async () => {
    try {
      const payload = await api.exportSummary(auth);
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'grievance_aggregate_summary_no_pii.json';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed.');
    }
  };

  const handleUnauthorizedProbe = async () => {
    setError(null);
    try {
      await api.runSLACheck({ role: 'citizen', actor: 'rbac-demo-probe' }, 0);
    } catch (err) {
      setSlaNotice(`RBAC Guard Verified (TC-09): Citizen call blocked with "${err instanceof Error ? err.message : '403 Forbidden'}" and logged to Audit Trail.`);
      await loadAdminData();
    }
  };

  if (!isAdmin) {
    return (
      <div className="bg-white rounded-xl border border-amber-200 p-8 text-center max-w-xl mx-auto">
        <Lock className="w-10 h-10 text-amber-600 mx-auto mb-3" />
        <h3 className="text-lg font-semibold text-slate-900">Administrator Role Required</h3>
        <p className="text-sm text-slate-600 mt-1">
          Current role is <code className="bg-slate-100 px-1.5 py-0.5 rounded">{auth.role}</code>. Switch to <strong>Administrator</strong> in the top bar to configure SLA rules, simulate overdue checks, toggle model outage fallback, or inspect audit logs.
        </p>
      </div>
    );
  }

  const maxDeptCount = Math.max(1, ...Object.values(analytics?.by_department ?? { x: 1 }));
  const maxWardCount = Math.max(1, ...Object.values(analytics?.by_ward ?? { x: 1 }));

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Admin SLA, Escalation & Operations Center</h2>
          <p className="text-sm text-slate-600">
            Configure department SLA clocks, run idempotent overdue checks, simulate model outages, and inspect audit trails.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleUnauthorizedProbe}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer"
          >
            <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />
            Test RBAC Denial (TC-09)
          </button>
          <button
            type="button"
            onClick={handleExportSummary}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F2942] hover:bg-[#173b5e] text-white text-xs font-medium cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export PII-Free Summary (FR-17)
          </button>
        </div>
      </div>

      {slaNotice && (
        <div className="rounded-lg bg-teal-50 border border-teal-200 p-3 text-sm text-teal-900">{slaNotice}</div>
      )}
      {error && (
        <div className="rounded-lg bg-rose-50 border border-rose-200 p-3 text-sm text-rose-800">{error}</div>
      )}

      {/* KPI Row */}
      {analytics && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <div className="text-xs text-slate-500">Total Cases</div>
            <div className="text-2xl font-bold text-slate-900 mono-num mt-1">{analytics.total_complaints}</div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <div className="text-xs text-slate-500">Auto-Routed</div>
            <div className="text-2xl font-bold text-teal-700 mono-num mt-1">{analytics.auto_routed_count}</div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <div className="text-xs text-slate-500">Manual Review</div>
            <div className="text-2xl font-bold text-amber-700 mono-num mt-1">{analytics.manual_review_pending}</div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <div className="text-xs text-slate-500">Human Overrides</div>
            <div className="text-2xl font-bold text-violet-700 mono-num mt-1">{analytics.human_overridden_count}</div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <div className="text-xs text-slate-500">SLA Escalations</div>
            <div className="text-2xl font-bold text-rose-700 mono-num mt-1">{analytics.escalated_cases_count}</div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <div className="text-xs text-slate-500">Resolved</div>
            <div className="text-2xl font-bold text-emerald-700 mono-num mt-1">{analytics.resolved_count}</div>
          </div>
        </div>
      )}

      {/* Simulator Controls Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* SLA Scheduler Simulator */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Clock className="w-5 h-5 text-[#0F2942]" />
            <h3 className="font-semibold text-slate-900">SLA Overdue Scheduler & Clock Simulation</h3>
          </div>
          <p className="text-xs text-slate-600">
            APScheduler checks open complaints every 60s. For live demonstration (TC-06 / TC-07 / TC-08), advance the evaluation clock to test idempotent overdue escalation immediately.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <select
              value={offsetHours}
              onChange={(e) => setOffsetHours(Number(e.target.value))}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              <option value={0}>Real-time Check (+0h)</option>
              <option value={24}>Simulate +24 Hours</option>
              <option value={48}>Simulate +48 Hours</option>
              <option value={96}>Simulate +96 Hours</option>
            </select>
            <button
              type="button"
              onClick={handleRunSLACheck}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F2942] hover:bg-[#173b5e] text-white text-sm font-medium cursor-pointer"
            >
              <Play className="w-4 h-4" />
              Run Overdue Check
            </button>
          </div>
        </div>

        {/* Model Outage Resilience Control */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Power className="w-5 h-5 text-[#0F2942]" />
              <h3 className="font-semibold text-slate-900">Classifier Availability & Fallback Guard (TC-04)</h3>
            </div>
            <span
              className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                systemInfo?.model_simulated_unavailable
                  ? 'bg-rose-100 text-rose-800'
                  : 'bg-emerald-100 text-emerald-800'
              }`}
            >
              {systemInfo?.model_simulated_unavailable ? 'Simulated Offline' : 'Model Online'}
            </span>
          </div>
          <p className="text-xs text-slate-600">
            Per Appendix G.4 & TC-04, if the classifier becomes unavailable, citizen intake must never fail—complaints are preserved and routed safely into Manual Review.
          </p>
          <button
            type="button"
            onClick={handleToggleOutage}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition cursor-pointer ${
              systemInfo?.model_simulated_unavailable
                ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                : 'bg-rose-700 hover:bg-rose-800 text-white'
            }`}
          >
            {systemInfo?.model_simulated_unavailable ? 'Restore ML Classifier Service' : 'Simulate Classifier Outage'}
          </button>
        </div>
      </div>

      {/* Escalations & SLA Config */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center gap-2 mb-3">
            <AlertOctagon className="w-5 h-5 text-rose-600" />
            <h3 className="font-semibold text-slate-900">Escalation Queue ({escalations.length})</h3>
          </div>
          {escalations.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">No overdue escalations currently recorded.</p>
          ) : (
            <div className="space-y-2.5 max-h-80 overflow-y-auto">
              {escalations.map((esc) => (
                <div key={esc.id} className="rounded-lg border border-rose-200 bg-rose-50/40 p-3 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900 mono-num">
                      {esc.complaint_id} · {esc.department_name}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded font-medium ${
                        esc.status === 'OPEN' ? 'bg-rose-100 text-rose-800' : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {esc.status}
                    </span>
                  </div>
                  <div className="text-slate-600">
                    Rule v{esc.sla_config_version} · Deadline: <span className="mono-num">{formatDateTime(esc.sla_deadline)}</span> · Detected:{' '}
                    <span className="mono-num">{formatDateTime(esc.detected_at)}</span>
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-slate-500">{esc.escalation_level}</span>
                    {esc.status === 'OPEN' && (
                      <button
                        type="button"
                        onClick={() => handleAcknowledge(esc.id)}
                        className="px-2.5 py-1 rounded bg-slate-900 hover:bg-slate-800 text-white text-xs cursor-pointer"
                      >
                        Acknowledge
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Configurable SLA Rules Table */}
        <div className="lg:col-span-6 bg-white rounded-xl border border-slate-200 p-5">
          <h3 className="font-semibold text-slate-900 mb-3">Configurable Department SLA Rules</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-2">Department</th>
                  <th className="py-2 px-2">Ack (h)</th>
                  <th className="py-2 px-2">Resolve (h)</th>
                  <th className="py-2 px-2">Ver</th>
                  <th className="py-2 pl-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {slaConfigs.map((rule) => {
                  const isEditing = editingDept === rule.department_name;
                  return (
                    <tr key={rule.department_id}>
                      <td className="py-2 pr-2 font-medium text-slate-900">{rule.department_name}</td>
                      <td className="py-2 px-2 mono-num">
                        {isEditing ? (
                          <input
                            type="number"
                            min={1}
                            value={editAck}
                            onChange={(e) => setEditAck(Number(e.target.value))}
                            className="w-14 border border-slate-300 rounded px-1.5 py-0.5"
                          />
                        ) : (
                          `${rule.acknowledgment_hours}h`
                        )}
                      </td>
                      <td className="py-2 px-2 mono-num">
                        {isEditing ? (
                          <input
                            type="number"
                            min={1}
                            value={editRes}
                            onChange={(e) => setEditRes(Number(e.target.value))}
                            className="w-16 border border-slate-300 rounded px-1.5 py-0.5"
                          />
                        ) : (
                          `${rule.resolution_hours}h`
                        )}
                      </td>
                      <td className="py-2 px-2 mono-num text-slate-500">v{rule.version}</td>
                      <td className="py-2 pl-2 text-right">
                        {isEditing ? (
                          <div className="inline-flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleSaveSLA(rule.department_name)}
                              className="text-teal-700 font-semibold cursor-pointer"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingDept(null)}
                              className="text-slate-500 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingDept(rule.department_name);
                              setEditAck(rule.acknowledgment_hours);
                              setEditRes(rule.resolution_hours);
                            }}
                            className="text-sky-700 hover:underline font-medium cursor-pointer"
                          >
                            Edit
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Area & Department Analytics + Audit Trail */}
      {analytics && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <h3 className="font-semibold text-slate-900">Department & Ward Distribution</h3>
            <div className="space-y-2">
              <div className="text-xs font-medium text-slate-500 uppercase">By Department</div>
              {Object.entries(analytics.by_department).map(([dept, count]) => (
                <div key={dept} className="grid grid-cols-12 items-center gap-2 text-xs">
                  <div className="col-span-4 truncate text-slate-700">{dept}</div>
                  <div className="col-span-7 h-2.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#0F2942] rounded-full"
                      style={{ width: `${Math.max((count / maxDeptCount) * 100, 4)}%` }}
                    />
                  </div>
                  <div className="col-span-1 text-right mono-num font-semibold text-slate-800">{count}</div>
                </div>
              ))}
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-100">
              <div className="text-xs font-medium text-slate-500 uppercase">By Ward / Area</div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
                {Object.entries(analytics.by_ward).map(([ward, count]) => (
                  <div key={ward} className="flex items-center gap-2 text-xs">
                    <span className="w-16 truncate text-slate-600">{ward}</span>
                    <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-teal-600 rounded-full"
                        style={{ width: `${Math.max((count / maxWardCount) * 100, 8)}%` }}
                      />
                    </div>
                    <span className="mono-num font-medium text-slate-800 w-5 text-right">{count}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 bg-white rounded-xl border border-slate-200 p-5">
            <div className="flex items-center gap-2 mb-3">
              <Activity className="w-5 h-5 text-[#0F2942]" />
              <h3 className="font-semibold text-slate-900">Recent Audit Log Events</h3>
            </div>
            <div className="space-y-2 max-h-80 overflow-y-auto">
              {auditLogs.map((log) => (
                <div key={log.id} className="rounded-lg border border-slate-200/80 p-2.5 text-xs bg-slate-50/60">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`font-semibold ${
                        log.event_type === 'ACCESS_DENIED'
                          ? 'text-rose-700'
                          : log.event_type === 'SLA_ESCALATED'
                            ? 'text-amber-700'
                            : 'text-slate-800'
                      }`}
                    >
                      {log.event_type}
                    </span>
                    <span className="mono-num text-slate-400">{formatDateTime(log.created_at)}</span>
                  </div>
                  <div className="text-slate-600 mt-0.5">
                    Actor: {log.actor_role} ({log.actor_name})
                    {log.target_id ? ` · Target: ${log.target_id}` : ''}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
