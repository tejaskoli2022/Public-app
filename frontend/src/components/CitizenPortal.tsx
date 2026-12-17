import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileSearch,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { api, type AuthContext } from '../api';
import type { CitizenTracking, ComplaintDetail, SystemInfo } from '../types';
import { EscalationBadge, RouteBadge, StatusBadge, formatDateTime } from './StatusBadges';

interface CitizenPortalProps {
  auth: AuthContext;
  systemInfo: SystemInfo | null;
  onComplaintCreated: () => void;
}

const SAMPLE_COMPLAINTS: { label: string; text: string; ward: string }[] = [
  {
    label: 'High-Confidence: Roads',
    text: 'There is a deep pothole near the government primary school entrance on MG Road causing scooters to skid.',
    ward: 'Ward 03',
  },
  {
    label: 'High-Confidence: Water Supply',
    text: 'Tap water has not reached our lane in Shastri Nagar since yesterday morning and pressure is zero.',
    ward: 'Ward 05',
  },
  {
    label: 'Low-Confidence (Triggers Review)',
    text: 'Rotting trash pile outside the clinic gate needs urgent removal.',
    ward: 'Ward 04',
  },
  {
    label: 'PII Auto-Redaction Demo',
    text: 'Streetlight beside the central bus stand stays off; call me on 9876543210 or mail citizen@example.com.',
    ward: 'Ward 01',
  },
];

export const CitizenPortal: React.FC<CitizenPortalProps> = ({
  auth,
  systemInfo,
  onComplaintCreated,
}) => {
  const [complaintText, setComplaintText] = useState('');
  const [ward, setWard] = useState('');
  const [channel, setChannel] = useState('Web Portal');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<ComplaintDetail | null>(null);

  const [trackId, setTrackId] = useState('GRV-2026-0001');
  const [tracking, setTracking] = useState<CitizenTracking | null>(null);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [trackingLoading, setTrackingLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setSubmitting(true);
    try {
      const created = await api.submitComplaint(auth, {
        complaint_text: complaintText,
        area_or_ward: ward || null,
        source_channel: channel,
      });
      setReceipt(created);
      setTrackId(created.complaint_id);
      setComplaintText('');
      onComplaintCreated();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTrack = async (e?: React.FormEvent, overrideId?: string) => {
    if (e) e.preventDefault();
    const idToFetch = (overrideId ?? trackId).trim();
    if (!idToFetch) return;
    setTrackError(null);
    setTrackingLoading(true);
    try {
      const res = await api.trackComplaint(auth, idToFetch);
      setTracking(res);
    } catch (err) {
      setTracking(null);
      setTrackError(err instanceof Error ? err.message : 'Could not fetch grievance status.');
    } finally {
      setTrackingLoading(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left: Submit Complaint Form */}
      <div className="lg:col-span-7 space-y-5">
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-6">
          <div className="flex items-start justify-between gap-4 mb-4">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Submit Public Grievance</h2>
              <p className="text-sm text-slate-600 mt-0.5">
                Describe one primary civic issue in plain language. Direct personal identifiers (phone numbers, emails) are automatically redacted before storage and ML inference.
              </p>
            </div>
          </div>

          {/* Preset demo buttons for easy live presentation */}
          <div className="mb-4">
            <div className="text-xs font-medium text-slate-500 uppercase tracking-wider mb-2 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-teal-600" />
              Presentation Sample Presets
            </div>
            <div className="flex flex-wrap gap-2">
              {SAMPLE_COMPLAINTS.map((sample) => (
                <button
                  key={sample.label}
                  type="button"
                  onClick={() => {
                    setComplaintText(sample.text);
                    setWard(sample.ward);
                    setSubmitError(null);
                  }}
                  className="text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 transition cursor-pointer"
                >
                  {sample.label}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="complaint-text" className="block text-sm font-medium text-slate-700 mb-1.5">
                Grievance Description <span className="text-rose-600">*</span>
              </label>
              <textarea
                id="complaint-text"
                rows={4}
                value={complaintText}
                onChange={(e) => setComplaintText(e.target.value)}
                placeholder="Example: Water has not reached our lane since yesterday morning near Gandhi Chowk..."
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600"
              />
              <div className="flex justify-between text-xs text-slate-500 mt-1">
                <span>Avoid unrelated multiple requests in a single submission.</span>
                <span className="mono-num">{complaintText.length} / 2000</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="ward-select" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Area / Ward (Optional)
                </label>
                <select
                  id="ward-select"
                  value={ward}
                  onChange={(e) => setWard(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600"
                >
                  <option value="">Select Ward (Optional)</option>
                  {(systemInfo?.wards ?? []).map((w) => (
                    <option key={w} value={w}>
                      {w}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="channel-select" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Intake Channel
                </label>
                <select
                  id="channel-select"
                  value={channel}
                  onChange={(e) => setChannel(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600"
                >
                  <option value="Web Portal">Web Portal</option>
                  <option value="Mobile App">Mobile App</option>
                  <option value="Helpline Transcript">Helpline Transcript</option>
                  <option value="Kiosk">Citizen Kiosk</option>
                </select>
              </div>
            </div>

            {submitError && (
              <div className="rounded-lg bg-rose-50 border border-rose-200 p-3 flex items-start gap-2.5 text-sm text-rose-800">
                <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                <div>{submitError}</div>
              </div>
            )}

            <div className="flex items-center justify-between pt-1">
              <div className="flex items-center gap-1.5 text-xs text-slate-500">
                <ShieldCheck className="w-4 h-4 text-teal-600" />
                <span>
                  Confidence threshold τ ={' '}
                  <strong className="mono-num">
                    {systemInfo ? `${(systemInfo.confidence_threshold * 100).toFixed(0)}%` : '65%'}
                  </strong>
                </span>
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0F2942] hover:bg-[#173b5e] disabled:opacity-60 text-white text-sm font-medium transition cursor-pointer"
              >
                <Send className="w-4 h-4" />
                {submitting ? 'Classifying & Routing...' : 'Submit Grievance'}
              </button>
            </div>
          </form>
        </div>

        {/* Receipt Card after submission */}
        {receipt && (
          <div className="bg-white rounded-xl border-2 border-teal-200 shadow-xs p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-teal-600" />
                <div>
                  <div className="text-xs font-medium text-slate-500 uppercase">Receipt Issued</div>
                  <div className="text-lg font-bold text-slate-900 mono-num">{receipt.complaint_id}</div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <RouteBadge routeStatus={receipt.route_status} />
                <StatusBadge status={receipt.status} />
              </div>
            </div>

            <div className="mt-4 space-y-3 text-sm">
              <div className="bg-slate-50 rounded-lg p-3 border border-slate-200/80">
                <div className="text-xs text-slate-500 mb-1">Stored Complaint Text (PII-Sanitized)</div>
                <p className="text-slate-800">{receipt.complaint_text}</p>
                {receipt.pii_redacted_fields.length > 0 && (
                  <div className="mt-1.5 text-xs text-teal-700 font-medium">
                    PII Redacted: {receipt.pii_redacted_fields.join(', ')}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-lg border border-slate-200 p-3">
                  <div className="text-xs text-slate-500">Assigned Department</div>
                  <div className="font-semibold text-slate-900 mt-0.5">
                    {receipt.assigned_department ?? 'Pending Manual Review'}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 p-3">
                  <div className="text-xs text-slate-500">Model Confidence</div>
                  <div className="font-semibold text-slate-900 mt-0.5 mono-num">
                    {receipt.latest_routing?.confidence_score != null
                      ? `${(receipt.latest_routing.confidence_score * 100).toFixed(1)}% (τ=${(
                          (receipt.latest_routing.threshold_used ?? 0.65) * 100
                        ).toFixed(0)}%)`
                      : 'Model Unavailable (Fallback)'}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 p-3">
                  <div className="text-xs text-slate-500">Configured SLA Target</div>
                  <div className="font-semibold text-slate-900 mt-0.5 mono-num">
                    {receipt.sla_deadline ? formatDateTime(receipt.sla_deadline) : 'Starts upon routing'}
                  </div>
                </div>
              </div>

              {receipt.latest_routing?.reason && (
                <p className="text-xs text-slate-600">
                  <strong>Routing Note:</strong> {receipt.latest_routing.reason} A confidence score is a statistical estimate, not a guarantee of resolution merit.
                </p>
              )}

              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => handleTrack(undefined, receipt.complaint_id)}
                  className="text-xs font-medium text-teal-700 hover:text-teal-800 underline cursor-pointer"
                >
                  Load {receipt.complaint_id} in Status Tracker →
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Right: Citizen Tracking Panel */}
      <div className="lg:col-span-5">
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-6">
          <div className="flex items-center gap-2 mb-1">
            <FileSearch className="w-5 h-5 text-[#0F2942]" />
            <h2 className="text-lg font-semibold text-slate-900">Track Grievance Status</h2>
          </div>
          <p className="text-sm text-slate-600 mb-4">
            Enter a Reference ID (e.g., <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">GRV-2026-0001</code> or <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">GRV-2026-0002</code>) to inspect its live state and SLA timeline.
          </p>

          <form onSubmit={(e) => handleTrack(e)} className="flex gap-2 mb-4">
            <input
              type="text"
              value={trackId}
              onChange={(e) => setTrackId(e.target.value)}
              placeholder="GRV-2026-0001"
              className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm mono-num focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600"
            />
            <button
              type="submit"
              disabled={trackingLoading}
              className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium transition cursor-pointer"
            >
              {trackingLoading ? 'Checking...' : 'Track'}
            </button>
          </form>

          {trackError && (
            <div className="rounded-lg bg-rose-50 border border-rose-200 p-3 text-sm text-rose-800 mb-4">
              {trackError}
            </div>
          )}

          {tracking ? (
            <div className="space-y-4">
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <span className="font-bold text-slate-900 mono-num">{tracking.complaint_id}</span>
                  <div className="flex flex-wrap gap-1.5">
                    <StatusBadge status={tracking.status} />
                    <RouteBadge routeStatus={tracking.route_status} />
                    <EscalationBadge escalated={tracking.is_escalated} />
                  </div>
                </div>
                <p className="text-sm text-slate-700 mb-3">{tracking.complaint_text}</p>
                <div className="grid grid-cols-2 gap-2 text-xs text-slate-600">
                  <div>
                    <span className="text-slate-400">Department:</span>{' '}
                    <strong className="text-slate-800">{tracking.assigned_department ?? 'In Manual Review'}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400">Area:</span>{' '}
                    <strong className="text-slate-800">{tracking.area_or_ward ?? 'Not specified'}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400">Submitted:</span>{' '}
                    <strong className="text-slate-800 mono-num">{formatDateTime(tracking.created_at)}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400">SLA Target:</span>{' '}
                    <strong className="text-slate-800 mono-num">
                      {tracking.sla_deadline ? formatDateTime(tracking.sla_deadline) : 'Pending route'}
                    </strong>
                  </div>
                </div>
              </div>

              <div>
                <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2.5">
                  Approved Status Timeline
                </h3>
                <ol className="relative border-l border-slate-200 ml-2.5 space-y-3">
                  {tracking.status_timeline.map((step, idx) => (
                    <li key={idx} className="ml-5">
                      <span className="absolute -left-2 flex h-4 w-4 items-center justify-center rounded-full bg-teal-600 ring-4 ring-white" />
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900">{step.status}</span>
                        <span className="text-xs text-slate-500 mono-num">{formatDateTime(step.timestamp)}</span>
                      </div>
                      <p className="text-xs text-slate-600 mt-0.5">{step.summary}</p>
                    </li>
                  ))}
                </ol>
              </div>

              <div className="rounded-lg bg-slate-50 border border-slate-200/70 p-3 text-xs text-slate-600 flex items-start gap-2">
                <Clock className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                <span>{tracking.status_meanings[tracking.status]}</span>
              </div>
            </div>
          ) : (
            <div className="text-center py-10 border border-dashed border-slate-200 rounded-lg text-sm text-slate-500">
              Click <strong>Track</strong> to view live complaint status, department assignment, and SLA deadline.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
