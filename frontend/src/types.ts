export type Role = 'citizen' | 'operator' | 'department_staff' | 'admin';

export interface TopTerm {
  term: string;
  tfidf: number;
  impact: number;
}

export interface RoutingDecision {
  id: number;
  model_version: string;
  predicted_department: string | null;
  assigned_department: string | null;
  confidence_score: number | null;
  class_scores: Record<string, number>;
  top_terms: TopTerm[];
  threshold_used: number | null;
  decision: string;
  actor_role: string;
  actor_name: string;
  reason: string | null;
  created_at: string;
}

export interface StatusHistoryItem {
  id: number;
  old_status: string | null;
  new_status: string;
  actor_role: string;
  actor_name: string;
  note: string | null;
  created_at: string;
}

export interface EscalationItem {
  id: number;
  complaint_id: string;
  complaint_status?: string;
  area_or_ward?: string | null;
  department_name: string;
  sla_config_version: number;
  sla_deadline: string;
  detected_at: string;
  escalation_level: string;
  status: string;
  note: string | null;
}

export interface ComplaintDetail {
  complaint_id: string;
  complaint_text: string;
  pii_redacted_fields: string[];
  area_or_ward: string | null;
  source_channel: string;
  status: 'Received' | 'Routed' | 'In Progress' | 'Resolved';
  route_status: 'Auto-Routed' | 'Manual Review' | 'Human-Reviewed';
  assigned_department: string | null;
  sla_config_version: number | null;
  sla_deadline: string | null;
  is_escalated: boolean;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
  latest_routing: RoutingDecision | null;
  routing_decisions: RoutingDecision[];
  status_history: StatusHistoryItem[];
  escalations: EscalationItem[];
}

export interface CitizenTracking {
  complaint_id: string;
  complaint_text: string;
  area_or_ward: string | null;
  status: 'Received' | 'Routed' | 'In Progress' | 'Resolved';
  route_status: string;
  assigned_department: string | null;
  sla_deadline: string | null;
  is_escalated: boolean;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
  status_meanings: Record<string, string>;
  status_timeline: { status: string; timestamp: string; summary: string }[];
}

export interface SystemInfo {
  project_title: string;
  team: string;
  model_loaded: boolean;
  model_name: string;
  model_version: string;
  confidence_threshold: number;
  model_simulated_unavailable: boolean;
  departments: string[];
  wards: string[];
  disclaimer: string;
}

export interface SLAConfigItem {
  department_id: number;
  department_name: string;
  acknowledgment_hours: number;
  resolution_hours: number;
  version: number;
  updated_by: string;
  updated_at: string;
}

export interface AuditLogItem {
  id: number;
  event_type: string;
  actor_role: string;
  actor_name: string;
  target_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export interface AnalyticsSummary {
  total_complaints: number;
  auto_routed_count: number;
  manual_review_pending: number;
  human_reviewed_count: number;
  human_overridden_count: number;
  escalated_cases_count: number;
  resolved_count: number;
  by_status: Record<string, number>;
  by_route_status: Record<string, number>;
  by_department: Record<string, number>;
  by_ward: Record<string, number>;
}

export interface EvaluationReport {
  model_version: string;
  generated_at: string;
  random_seed: number;
  software_versions: Record<string, string>;
  dataset_summary: {
    total_records: number;
    train_count: number;
    validation_count: number;
    test_count: number;
    split_ratio: string;
    departments: string[];
    class_distribution: Record<string, number>;
    provenance_note: string;
  };
  selected_model: {
    name: string;
    calibration_note: string;
    selected_threshold: number;
    threshold_selection_policy: string;
    selected_test_operating_point: ThresholdSweepPoint;
  };
  model_comparison: {
    model_name: string;
    is_selected: boolean;
    validation_macro_f1: number;
    validation_accuracy: number;
    test_accuracy: number;
    test_macro_precision: number;
    test_macro_recall: number;
    test_macro_f1: number;
    test_weighted_f1: number;
    test_log_loss: number | null;
    test_support: number;
  }[];
  selected_model_per_department: {
    department: string;
    precision: number;
    recall: number;
    f1: number;
    support: number;
  }[];
  selected_model_confusion_matrix: {
    labels: string[];
    matrix: number[][];
  };
  validation_threshold_sweep: ThresholdSweepPoint[];
  test_threshold_sweep: ThresholdSweepPoint[];
  sample_heldout_cases: {
    low_confidence_review: {
      complaint_id: string;
      complaint_text: string;
      true_department: string;
      predicted_department: string;
      confidence: number;
      routed_to: string;
      correct_prediction: boolean;
    }[];
    high_confidence_auto_routed: {
      complaint_id: string;
      complaint_text: string;
      true_department: string;
      predicted_department: string;
      confidence: number;
      routed_to: string;
      correct_prediction: boolean;
    }[];
  };
}

export interface ThresholdSweepPoint {
  threshold: number;
  total_evaluated: number;
  auto_routed_count: number;
  manual_review_count: number;
  coverage: number;
  review_share: number;
  auto_routed_errors: number;
  selective_risk: number | null;
  auto_accuracy: number | null;
}

export interface TestMatrixReport {
  executed_at?: string;
  exit_code?: number;
  summary?: string;
  status?: string;
  cases: {
    id: string;
    scenario: string;
    setup: string;
    expected_behavior: string;
    test_function: string;
    status: string;
  }[];
}
