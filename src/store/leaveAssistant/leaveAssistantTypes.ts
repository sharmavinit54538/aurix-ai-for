export interface LeaveAssistantKpiItem {
  key?: string;
  label: string;
  score: number | string | null;
  value?: number | string | null;
  trend?: number | null;
  hint?: string;
  icon?: string;
  invert?: boolean;
  available?: boolean;
}

export interface LeaveForecastItem {
  w: string;
  leaves: number;
  req?: number;
  conf?: number;
  period_label?: string;
  expected_leave_days?: number;
  peak_risk_level?: string;
  affected_department?: string | null;
}

export interface LeaveTypeDistributionItem {
  t: string;
  days: number;
  type?: string;
  leave_type?: string;
  count?: number;
  percentage?: number;
  pct?: number;
  days_taken?: number;
}

export interface LeaveAssistantSummary {
  totalRequests?: number;
  pendingRequests: number | null;
  approvedRequests?: number | null;
  rejectedRequests?: number | null;
  approvalSuggestions: number | null;
  conflictsDetected: number | null;
  teamAvailability: string | number | null;
  averageApprovalTimeHours?: number | null;
  employeesOnLeaveToday?: number | null;
  lastAnalysis?: string | null;
}

export interface LeaveBalanceCardItem {
  leave_type: string;
  allocated_days: number;
  carried_forward_days: number;
  used_days: number;
  pending_days: number;
  remaining_days: number;
  carry_forward: boolean;
  configured_in_db: boolean;
}

export interface LeavePolicyRuleItem {
  id?: string | null;
  name: string;
  leave_type: string;
  days_allowed: number;
  min_advance_notice_days: number;
  max_team_absent_pct: number;
  check_holiday_roster_clash: boolean;
  sandwich_rule_enabled: boolean;
  auto_approve_enabled: boolean;
  max_auto_approve_days: number;
  description?: string | null;
}

export interface LeaveCompanySettingsSummary {
  leave_year_start_month: number;
  allow_half_day_leave: boolean;
  allow_negative_balance: boolean;
  require_manager_approval: boolean;
  max_consecutive_leave_days: number;
  carry_forward_enabled: boolean;
  carry_forward_limit: number;
  leave_encashment_enabled: boolean;
  working_days: string[];
  weekly_offs: string[];
  configured: boolean;
}

export interface LeaveHolidayItem {
  id?: string | null;
  name: string;
  holiday_date: string;
  day_of_week: string;
  holiday_type: string;
}

export interface UpcomingLeaveItem {
  id: string;
  employee_id: string;
  employee_name: string;
  department: string;
  leave_type: string;
  start_date: string;
  end_date: string;
  total_days: number;
  status: string;
}

export interface ApprovalSuggestionItem {
  leave_request_id: string;
  employee_id: string;
  employee_name: string;
  department: string;
  leave_type: string;
  start_date: string;
  end_date: string;
  total_days: number;
  recommendation: "APPROVE" | "REJECT" | "DISCUSS" | "MANUAL_REVIEW" | string;
  confidence_score?: number | null;
  reason: string;
  leave_balance_remaining?: number | null;
  team_availability_pct?: number | null;
}

export interface LeaveConflictItem {
  id: string;
  conflict_type: string;
  severity: "HIGH" | "MEDIUM" | "LOW" | string;
  affected_employees: string[];
  description: string;
  suggested_resolution: string;
}

export interface DepartmentAvailabilityBreakdown {
  department: string;
  headcount: number;
  on_leave?: number;
  available_pct: number;
}

export interface ShiftAvailabilityBreakdown {
  shift: string;
  headcount?: number;
  on_leave?: number;
  available_pct: number;
}

export interface TeamAvailabilitySummary {
  total_employees: number;
  available_count: number;
  on_leave_count: number;
  availability_percentage: number | null;
  department_breakdown: DepartmentAvailabilityBreakdown[];
  shift_breakdown: ShiftAvailabilityBreakdown[];
}

export interface LeaveAnalyticsSummary {
  overall_availability_rate: number | null;
  peak_months: string[];
  avg_duration_days: number | null;
  average_approval_time_hours?: number | null;
  type_distribution: Record<string, unknown>[];
}

export interface LeaveChatHistoryItem {
  id: string;
  prompt: string;
  response: string;
  model_name?: string | null;
  tokens_used: number;
  created_at: string;
}

export interface LeaveEligibilityRequest {
  leave_type: string;
  start_date: string;
  end_date: string;
  is_half_day?: boolean;
}

export interface LeaveEligibilityResult {
  eligible: boolean;
  leave_type: string;
  start_date: string;
  end_date: string;
  requested_calendar_days: number;
  working_days_count: number;
  available_balance: number;
  pending_reserved_days: number;
  remaining_after_request: number;
  requires_manager_approval: boolean;
  manager_on_leave: boolean;
  team_overlap_count: number;
  holidays_in_range: LeaveHolidayItem[];
  weekly_offs_in_range: string[];
  violations: string[];
  warnings: string[];
  ai_note?: string | null;
}

export interface LeaveChatResponse {
  id: string;
  query: string;
  answer: string;
  model: string;
  tokens_used: number;
  created_at: string;
  grounded_policies_count: number;
  grounded_holidays_count: number;
}

export interface LeaveAssistantCharts {
  leaveForecast: LeaveForecastItem[];
  leaveTypeDistribution: LeaveTypeDistributionItem[];
}

export interface LeaveAssistantDashboardData {
  has_data: boolean;
  scope: "company" | "team" | "self" | string;
  role: string;
  can_approve: boolean;
  can_view_team: boolean;
  lastUpdated: string | null;
  summary?: LeaveAssistantSummary;
  kpi?: LeaveAssistantKpiItem[];
  kpis?: LeaveAssistantKpiItem[];
  charts?: LeaveAssistantCharts;
  forecast: LeaveForecastItem[];
  distribution: LeaveTypeDistributionItem[];
  leaveForecast?: LeaveForecastItem[];
  leaveTypeDistribution?: LeaveTypeDistributionItem[];
  balances: LeaveBalanceCardItem[];
  comp_off_available_days: number;
  policies: LeavePolicyRuleItem[];
  settings: LeaveCompanySettingsSummary;
  upcoming_leaves: UpcomingLeaveItem[];
  upcoming_holidays: LeaveHolidayItem[];
  pending_suggestions: ApprovalSuggestionItem[];
  conflicts: LeaveConflictItem[];
  team_availability: TeamAvailabilitySummary | null;
  utilization_analytics: LeaveAnalyticsSummary | null;
  trends: Array<{ label: string; leave_count: number; days_sum: number }>;
  chat_history: LeaveChatHistoryItem[];
  ai_provider_available: boolean;
}

export interface LeaveAssistantState {
  loading: boolean;
  error: string | null;
  data: LeaveAssistantDashboardData | null;
  checkingEligibility: boolean;
  eligibilityResult: LeaveEligibilityResult | null;
  eligibilityError: string | null;
  askingChat: boolean;
  chatError: string | null;
  submittingAction: boolean;
  actionError: string | null;
  analyzingRequestId: string | null;
}
