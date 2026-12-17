import type {
  AnalyticsSummary,
  AuditLogItem,
  CitizenTracking,
  ComplaintDetail,
  EscalationItem,
  EvaluationReport,
  Role,
  SLAConfigItem,
  SystemInfo,
  TestMatrixReport,
} from './types';

export interface AuthContext {
  role: Role;
  actor: string;
}

async function request<T>(path: string, auth: AuthContext, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Role': auth.role,
    'X-Actor': auth.actor,
    ...(options.headers as Record<string, string> | undefined),
  };

  const res = await fetch(path, { ...options, headers });
  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (!res.ok) {
    const detail =
      typeof data === 'object' && data !== null && 'detail' in data
        ? String((data as { detail: unknown }).detail)
        : `HTTP ${res.status}`;
    throw new Error(detail);
  }
  return data as T;
}

export const api = {
  getSystemInfo: (auth: AuthContext) => request<SystemInfo>('/api/system/info', auth),
  submitComplaint: (
    auth: AuthContext,
    payload: { complaint_text: string; area_or_ward: string | null; source_channel: string }
  ) =>
    request<ComplaintDetail>('/api/complaints', auth, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  trackComplaint: (auth: AuthContext, complaintId: string) =>
    request<CitizenTracking>(`/api/complaints/${encodeURIComponent(complaintId)}/track`, auth),
  listComplaints: (
    auth: AuthContext,
    params?: { department?: string; status?: string; route_status?: string; escalated_only?: boolean }
  ) => {
    const qs = new URLSearchParams();
    if (params?.department) qs.set('department', params.department);
    if (params?.status) qs.set('status', params.status);
    if (params?.route_status) qs.set('route_status', params.route_status);
    if (params?.escalated_only) qs.set('escalated_only', 'true');
    const query = qs.toString() ? `?${qs.toString()}` : '';
    return request<ComplaintDetail[]>(`/api/complaints${query}`, auth);
  },
  listReviewQueue: (auth: AuthContext) => request<ComplaintDetail[]>('/api/review-queue', auth),
  reviewComplaint: (
    auth: AuthContext,
    complaintId: string,
    payload: { department_name: string; action: 'CONFIRM' | 'OVERRIDE'; reason: string }
  ) =>
    request<ComplaintDetail>(`/api/complaints/${encodeURIComponent(complaintId)}/review`, auth, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateComplaintStatus: (
    auth: AuthContext,
    complaintId: string,
    payload: { new_status: string; note: string; reassign_department?: string | null }
  ) =>
    request<ComplaintDetail>(`/api/complaints/${encodeURIComponent(complaintId)}/status`, auth, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getSLAConfigs: (auth: AuthContext) => request<SLAConfigItem[]>('/api/admin/sla', auth),
  updateSLAConfig: (
    auth: AuthContext,
    payload: { department_name: string; acknowledgment_hours: number; resolution_hours: number }
  ) =>
    request<SLAConfigItem>('/api/admin/sla', auth, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  runSLACheck: (auth: AuthContext, offsetHours: number) =>
    request<{
      checked_at: string;
      evaluated_open_cases: number;
      new_escalations_created: number;
      already_escalated_skipped: number;
      escalated_complaint_ids: string[];
      simulated_offset_hours: number;
    }>('/api/admin/sla/run-check', auth, {
      method: 'POST',
      body: JSON.stringify({ offset_hours: offsetHours }),
    }),
  listEscalations: (auth: AuthContext) => request<EscalationItem[]>('/api/admin/escalations', auth),
  acknowledgeEscalation: (auth: AuthContext, id: number) =>
    request<{ id: number; status: string }>(`/api/admin/escalations/${id}/acknowledge`, auth, {
      method: 'POST',
    }),
  toggleModelOutage: (auth: AuthContext, unavailable: boolean) =>
    request<{ model_simulated_unavailable: boolean }>('/api/admin/model/outage', auth, {
      method: 'POST',
      body: JSON.stringify({ unavailable }),
    }),
  getAuditLogs: (auth: AuthContext, limit = 60) =>
    request<AuditLogItem[]>(`/api/admin/audit-logs?limit=${limit}`, auth),
  getAnalytics: (auth: AuthContext) => request<AnalyticsSummary>('/api/admin/analytics', auth),
  exportSummary: (auth: AuthContext) => request<Record<string, unknown>>('/api/admin/export-summary', auth),
  getEvaluationReport: (auth: AuthContext) => request<EvaluationReport>('/api/evaluation/report', auth),
  getTestMatrix: (auth: AuthContext) => request<TestMatrixReport>('/api/evaluation/test-matrix', auth),
};
