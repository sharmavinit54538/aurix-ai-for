import { api } from "@/api/client";
import type {
  ApprovalSuggestionItem,
  LeaveAssistantCharts,
  LeaveAssistantDashboardData,
  LeaveAssistantKpiItem,
  LeaveAssistantSummary,
  LeaveChatHistoryItem,
  LeaveChatResponse,
  LeaveEligibilityRequest,
  LeaveEligibilityResult,
  LeaveForecastItem,
  LeaveTypeDistributionItem,
} from "@/store/leaveAssistant/leaveAssistantTypes";

function unwrapPayload<T = any>(res: any): T {
  if (res && typeof res === "object" && "success" in res) {
    if (res.success === false) {
      throw new Error(res.message || "Leave Assistant API request failed.");
    }
    return (res.data ?? res) as T;
  }
  return res as T;
}

export function normalizeLeaveAssistantData(data: any): LeaveAssistantDashboardData {
  if (!data || typeof data !== "object") {
    return {
      has_data: false,
      scope: "self",
      role: "employee",
      can_approve: false,
      can_view_team: false,
      lastUpdated: null,
      summary: undefined,
      kpi: [],
      kpis: [],
      charts: { leaveForecast: [], leaveTypeDistribution: [] },
      forecast: [],
      distribution: [],
      leaveForecast: [],
      leaveTypeDistribution: [],
      balances: [],
      comp_off_available_days: 0,
      policies: [],
      settings: {
        leave_year_start_month: 1,
        allow_half_day_leave: true,
        allow_negative_balance: false,
        require_manager_approval: true,
        max_consecutive_leave_days: 30,
        carry_forward_enabled: true,
        carry_forward_limit: 10,
        leave_encashment_enabled: false,
        working_days: [],
        weekly_offs: [],
        configured: false,
      },
      upcoming_leaves: [],
      upcoming_holidays: [],
      pending_suggestions: [],
      conflicts: [],
      team_availability: null,
      utilization_analytics: null,
      trends: [],
      chat_history: [],
      ai_provider_available: false,
    };
  }

  const rawSummary =
    data.summary && typeof data.summary === "object" ? data.summary : data;

  const pendingRequests =
    rawSummary.pending_leave_requests ??
    rawSummary.pendingRequests ??
    rawSummary.pendingApprovals ??
    null;

  const approvalSuggestions =
    rawSummary.approval_suggestions_count ??
    rawSummary.approvalSuggestions ??
    null;

  const conflictsDetected =
    rawSummary.leave_conflicts_count ??
    rawSummary.conflictsDetected ??
    null;

  const teamAvail =
    rawSummary.team_availability_percentage ??
    rawSummary.teamAvailability ??
    null;

  const summary: LeaveAssistantSummary | undefined =
    pendingRequests !== null ||
    approvalSuggestions !== null ||
    conflictsDetected !== null ||
    teamAvail !== null
      ? {
          totalRequests:
            rawSummary.totalRequests != null
              ? Number(rawSummary.totalRequests)
              : undefined,
          pendingRequests:
            pendingRequests != null ? Number(pendingRequests) : null,
          approvedRequests:
            rawSummary.approvedRequests != null
              ? Number(rawSummary.approvedRequests)
              : null,
          rejectedRequests:
            rawSummary.rejectedRequests != null
              ? Number(rawSummary.rejectedRequests)
              : null,
          approvalSuggestions:
            approvalSuggestions != null ? Number(approvalSuggestions) : null,
          conflictsDetected:
            conflictsDetected != null ? Number(conflictsDetected) : null,
          teamAvailability:
            teamAvail != null
              ? typeof teamAvail === "number"
                ? `${teamAvail}%`
                : String(teamAvail)
              : null,
          averageApprovalTimeHours:
            rawSummary.averageApprovalTimeHours != null
              ? Number(rawSummary.averageApprovalTimeHours)
              : null,
          employeesOnLeaveToday:
            rawSummary.employeesOnLeaveToday != null
              ? Number(rawSummary.employeesOnLeaveToday)
              : null,
          lastAnalysis:
            rawSummary.last_analysis ??
            rawSummary.lastAnalysis ??
            data.lastUpdated ??
            null,
        }
      : undefined;

  const rawKpis: LeaveAssistantKpiItem[] = Array.isArray(data.kpis)
    ? data.kpis
    : Array.isArray(data.kpi)
      ? data.kpi
      : [];

  const rawForecast =
    data.forecast ?? data.charts?.leaveForecast ?? data.leaveForecast ?? [];
  const leaveForecast: LeaveForecastItem[] = Array.isArray(rawForecast)
    ? rawForecast.map((item: any, idx: number) => ({
        w:
          item.w ??
          item.week ??
          item.period_label ??
          item.period ??
          `W${idx + 1}`,
        leaves: Number(
          item.leaves ??
            item.expected_leave_days ??
            item.req ??
            item.requests ??
            item.count ??
            0,
        ),
        req: Number(item.req ?? item.scheduled_requests ?? item.requests ?? 0),
        conf: Number(item.conf ?? item.conflicts_count ?? item.conflicts ?? 0),
        period_label: item.period_label ?? item.w,
        expected_leave_days: Number(
          item.expected_leave_days ?? item.leaves ?? 0,
        ),
        peak_risk_level: item.peak_risk_level,
        affected_department: item.affected_department ?? null,
      }))
    : [];

  const rawDist =
    data.distribution ??
    data.charts?.leaveTypeDistribution ??
    data.leaveTypeDistribution ??
    [];
  const leaveTypeDistribution: LeaveTypeDistributionItem[] = Array.isArray(
    rawDist,
  )
    ? rawDist.map((item: any) => ({
        t: item.t ?? item.type ?? item.leave_type ?? item.label ?? "General",
        days: Number(
          item.days ?? item.days_taken ?? item.count ?? item.pct ?? 0,
        ),
        type: item.type ?? item.leave_type ?? item.t ?? "General",
        leave_type: item.leave_type ?? item.t ?? "General",
        count: Number(item.count ?? 0),
        percentage: Number(item.percentage ?? item.pct ?? 0),
        pct: Number(item.pct ?? item.percentage ?? 0),
        days_taken: Number(item.days_taken ?? item.days ?? 0),
      }))
    : [];

  const charts: LeaveAssistantCharts = {
    leaveForecast,
    leaveTypeDistribution,
  };

  return {
    has_data: Boolean(data.has_data),
    scope: data.scope ?? "self",
    role: data.role ?? "employee",
    can_approve: Boolean(data.can_approve),
    can_view_team: Boolean(data.can_view_team),
    lastUpdated: data.lastUpdated ?? summary?.lastAnalysis ?? null,
    summary,
    kpi: rawKpis,
    kpis: rawKpis,
    charts,
    forecast: leaveForecast,
    distribution: leaveTypeDistribution,
    leaveForecast,
    leaveTypeDistribution,
    balances: Array.isArray(data.balances) ? data.balances : [],
    comp_off_available_days: Number(data.comp_off_available_days ?? 0),
    policies: Array.isArray(data.policies) ? data.policies : [],
    settings: data.settings ?? {
      leave_year_start_month: 1,
      allow_half_day_leave: true,
      allow_negative_balance: false,
      require_manager_approval: true,
      max_consecutive_leave_days: 30,
      carry_forward_enabled: true,
      carry_forward_limit: 10,
      leave_encashment_enabled: false,
      working_days: [],
      weekly_offs: [],
      configured: false,
    },
    upcoming_leaves: Array.isArray(data.upcoming_leaves)
      ? data.upcoming_leaves
      : [],
    upcoming_holidays: Array.isArray(data.upcoming_holidays)
      ? data.upcoming_holidays
      : [],
    pending_suggestions: Array.isArray(data.pending_suggestions)
      ? data.pending_suggestions
      : [],
    conflicts: Array.isArray(data.conflicts) ? data.conflicts : [],
    team_availability: data.team_availability ?? null,
    utilization_analytics: data.utilization_analytics ?? null,
    trends: Array.isArray(data.trends) ? data.trends : [],
    chat_history: Array.isArray(data.chat_history) ? data.chat_history : [],
    ai_provider_available: Boolean(data.ai_provider_available),
  };
}

export const leaveAssistantApi = {
  async getDashboard(): Promise<LeaveAssistantDashboardData> {
    const res = await api.get<any>("/api/v1/ai/leave-assistant", {
      headers: { "x-skip-cache": "true" },
    });
    const payload = unwrapPayload<any>(res);
    return normalizeLeaveAssistantData(payload);
  },

  async checkEligibility(
    payload: LeaveEligibilityRequest,
  ): Promise<LeaveEligibilityResult> {
    const res = await api.post<any>("/api/v1/ai/leave-assistant/eligibility", payload);
    return unwrapPayload<LeaveEligibilityResult>(res);
  },

  async askQuestion(query: string): Promise<LeaveChatResponse> {
    const res = await api.post<any>("/api/v1/ai/leave-assistant/chat", {
      query,
    });
    const data = unwrapPayload<LeaveChatResponse>(res);
    if (!data?.answer || !data.answer.trim()) {
      throw new Error("Leave assistant returned an empty answer.");
    }
    return data;
  },

  async getHistory(
    page = 1,
    limit = 20,
  ): Promise<{ total: number; items: LeaveChatHistoryItem[] }> {
    const res = await api.get<any>("/api/v1/ai/leave-assistant/history", {
      params: { page, limit },
    });
    const data = unwrapPayload<any>(res);
    return {
      total: Number(data?.total ?? 0),
      items: Array.isArray(data?.items) ? data.items : [],
    };
  },

  async analyzeLeaveRequest(
    leaveRequestId: string,
  ): Promise<ApprovalSuggestionItem> {
    const res = await api.post<any>("/api/v1/ai/leave/analyze", {
      leave_request_id: leaveRequestId,
    });
    return unwrapPayload<ApprovalSuggestionItem>(res);
  },

  async applyLeave(payload: {
    leave_type: string;
    start_date: string;
    end_date: string;
    reason: string;
  }): Promise<any> {
    const res = await api.post<any>("/api/v1/leaves/apply", payload);
    return unwrapPayload<any>(res);
  },

  async reviewLeave(
    leaveId: string,
    payload: { status: "APPROVED" | "REJECTED"; rejection_reason?: string },
  ): Promise<any> {
    const res = await api.post<any>(`/api/v1/leaves/${leaveId}/review`, payload);
    return unwrapPayload<any>(res);
  },
};

export default leaveAssistantApi;
