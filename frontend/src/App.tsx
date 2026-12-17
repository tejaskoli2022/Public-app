import React, { useEffect, useState } from 'react';
import {
  ClipboardList,
  FlaskConical,
  Inbox,
  Landmark,
  Shield,
  SlidersHorizontal,
  UserCheck,
} from 'lucide-react';
import { api, type AuthContext } from './api';
import type { Role, SystemInfo } from './types';
import { CitizenPortal } from './components/CitizenPortal';
import { ReviewQueueView } from './components/ReviewQueueView';
import { DepartmentQueueView } from './components/DepartmentQueueView';
import { AdminDashboardView } from './components/AdminDashboardView';
import { EvaluationLabView } from './components/EvaluationLabView';

type TabKey = 'citizen' | 'review' | 'departments' | 'admin' | 'evaluation';

const ROLE_DEFAULTS: Record<Role, { label: string; actor: string }> = {
  citizen: { label: 'Citizen', actor: 'citizen-portal' },
  operator: { label: 'Intake Operator', actor: 'intake-op-01' },
  department_staff: { label: 'Department Staff', actor: 'dept-officer-01' },
  admin: { label: 'Administrator', actor: 'admin-chief-01' },
};

export function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('citizen');
  const [role, setRole] = useState<Role>('admin');
  const [systemInfo, setSystemInfo] = useState<SystemInfo | null>(null);
  const [reviewCount, setReviewCount] = useState<number>(0);

  const auth: AuthContext = {
    role,
    actor: ROLE_DEFAULTS[role].actor,
  };

  const refreshSystemState = async () => {
    try {
      const info = await api.getSystemInfo(auth);
      setSystemInfo(info);
    } catch {
      // ignore initial boot hiccups
    }
    if (role === 'operator' || role === 'admin') {
      try {
        const rq = await api.listReviewQueue(auth);
        setReviewCount(rq.length);
      } catch {
        setReviewCount(0);
      }
    }
  };

  useEffect(() => {
    refreshSystemState();
  }, [role]);

  const handleRoleChange = (nextRole: Role) => {
    setRole(nextRole);
  };

  const tabs: { key: TabKey; label: string; icon: React.ReactNode; badge?: number }[] = [
    { key: 'citizen', label: 'Citizen Portal', icon: <Landmark className="w-4 h-4" /> },
    {
      key: 'review',
      label: 'Manual Review Queue',
      icon: <Inbox className="w-4 h-4" />,
      badge: reviewCount > 0 ? reviewCount : undefined,
    },
    { key: 'departments', label: 'Department Queues', icon: <ClipboardList className="w-4 h-4" /> },
    { key: 'admin', label: 'Admin & SLA Center', icon: <SlidersHorizontal className="w-4 h-4" /> },
    { key: 'evaluation', label: 'ML Evaluation Lab', icon: <FlaskConical className="w-4 h-4" /> },
  ];

  const departments = systemInfo?.departments ?? [
    'Roads',
    'Water Supply',
    'Electricity',
    'Sanitation',
    'Drainage',
    'Public Health',
    'Others',
  ];

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Header */}
      <header className="bg-[#0F2942] text-white border-b border-slate-800 sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-teal-500/20 border border-teal-400/30 flex items-center justify-center">
              <Shield className="w-5 h-5 text-teal-300" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-bold tracking-tight">
                Public Grievance Auto-Routing System
              </h1>
              <p className="text-xs text-slate-300">
                NLP Confidence Triage · Manual Fallback · SLA Auto-Escalation (Team 11)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Live Model Pill */}
            <div
              className={`px-3 py-1 rounded-full text-xs font-medium border flex items-center gap-1.5 ${
                systemInfo?.model_simulated_unavailable
                  ? 'bg-rose-950/70 border-rose-400/50 text-rose-200'
                  : 'bg-teal-950/70 border-teal-400/40 text-teal-200'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  systemInfo?.model_simulated_unavailable ? 'bg-rose-400' : 'bg-teal-400'
                }`}
              />
              {systemInfo?.model_simulated_unavailable
                ? 'Model Offline (Manual Fallback)'
                : `ML Online · τ=${systemInfo ? (systemInfo.confidence_threshold * 100).toFixed(0) : 65}%`}
            </div>

            {/* Active Role Switcher */}
            <div className="flex items-center gap-2 bg-white/10 rounded-lg px-2.5 py-1 border border-white/15">
              <UserCheck className="w-3.5 h-3.5 text-teal-300" />
              <label htmlFor="role-select" className="text-xs text-slate-200">
                Role:
              </label>
              <select
                id="role-select"
                value={role}
                onChange={(e) => handleRoleChange(e.target.value as Role)}
                className="bg-transparent text-xs font-semibold text-white focus:outline-none cursor-pointer"
              >
                {Object.entries(ROLE_DEFAULTS).map(([k, v]) => (
                  <option key={k} value={k} className="text-slate-900">
                    {v.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="bg-white text-slate-700 border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 flex overflow-x-auto gap-1">
            {tabs.map((tab) => {
              const active = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 whitespace-nowrap transition cursor-pointer ${
                    active
                      ? 'border-[#0F2942] text-[#0F2942] font-semibold'
                      : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                  {tab.badge !== undefined && (
                    <span className="px-1.5 py-0.5 text-[11px] rounded-full bg-amber-100 text-amber-800 font-bold mono-num">
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
        {activeTab === 'citizen' && (
          <CitizenPortal
            auth={auth}
            systemInfo={systemInfo}
            onComplaintCreated={refreshSystemState}
          />
        )}
        {activeTab === 'review' && (
          <ReviewQueueView
            auth={auth}
            departments={departments}
            onUpdated={refreshSystemState}
          />
        )}
        {activeTab === 'departments' && (
          <DepartmentQueueView
            auth={auth}
            departments={departments}
            onUpdated={refreshSystemState}
          />
        )}
        {activeTab === 'admin' && (
          <AdminDashboardView
            auth={auth}
            systemInfo={systemInfo}
            onSystemChanged={refreshSystemState}
          />
        )}
        {activeTab === 'evaluation' && <EvaluationLabView auth={auth} />}
      </main>

      {/* Academic Disclaimer Footer */}
      <footer className="border-t border-slate-200 bg-white py-3 px-4 sm:px-6 text-xs text-slate-500">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <span>
            {systemInfo?.disclaimer ??
              'Standalone academic demonstrator with configurable SLA rules. Not connected to live CPGRAMS or municipal portals.'}
          </span>
          <span className="mono-num">
            {systemInfo ? `${systemInfo.model_name} (${systemInfo.model_version})` : 'Loading model info...'}
          </span>
        </div>
      </footer>
    </div>
  );
}

export default App;
