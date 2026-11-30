import { api } from "@/api/client";
import { normalizeRole } from "@/lib/roles";
import type {
  ApprovalCategory,
  AttendanceDistributionSlice,
  AttendanceTrendPoint,
  AuthorizedTeamMember,
  DateRangePreset,
  ManagerApprovalItem,
  ManagerDashboardFilters,
  ManagerNotificationItem,
  ManagerProfileSummary,
  ManagerSummaryMetrics,
  ManagerTimesheetItem,
  ShiftViolationItem,
  TeamActivityItem,
  TeamAttendanceOverviewData,
  TeamAttendanceRow,
  TeamAttendanceStatus,
  TeamCalendarEventItem,
  TeamExitItem,
  TeamLeaveItem,
  TeamLeavesOverviewData,
  TeamLifecycleOverviewData,
  TeamOnboardingItem,
  TeamPerformanceGoalItem,
  TeamPerformanceOverviewData,
  TeamPerformanceReviewItem,
  TeamRosterOverviewData,
  TeamShiftAssignmentItem,
  TeamTimesheetsOverviewData,
} from "@/store/managerDashboard/managerDashboardTypes";
import { sumEntryHours } from "@/lib/hrms/timesheet-helpers";

export function formatLocalDateISO(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function resolveDateRangeForPreset(
  preset: DateRangePreset,
  customStart?: string,
  customEnd?: string,
): { startDate: string; endDate: string } {
  const now = new Date();
  const today = formatLocalDateISO(now);

  if (preset === "today") {
    return { startDate: today, endDate: today };
  }

  if (preset === "week") {
    const start = new Date(now);
    const day = start.getDay();
    const diffToMonday = day === 0 ? -6 : 1 - day;
    start.setDate(start.getDate() + diffToMonday);
    return { startDate: formatLocalDateISO(start), endDate: today };
  }

  if (preset === "month") {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    return { startDate: formatLocalDateISO(start), endDate: today };
  }

  if (preset === "last_month") {
    const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const end = new Date(now.getFullYear(), now.getMonth(), 0);
    return { startDate: formatLocalDateISO(start), endDate: formatLocalDateISO(end) };
  }

  return {
    startDate: customStart || today,
    endDate: customEnd || today,
  };
}

function unwrapPayload<T = any>(res: unknown): T {
  if (!res || typeof res !== "object") return res as T;
  const obj = res as Record<string, any>;
  if ("success" in obj && obj.success === false) {
    throw new Error(String(obj.message || "Request failed"));
  }
  if (obj.data !== undefined && obj.data !== null) {
    const inner = obj.data;
    if (inner && typeof inner === "object" && !Array.isArray(inner) && "success" in inner) {
      if (inner.success === false) {
        throw new Error(String(inner.message || "Request failed"));
      }
      if ("data" in inner) return inner.data as T;
    }
    return inner as T;
  }
  return obj as T;
}

function extractArray(res: unknown, candidateKeys: string[] = []): any[] {
  const payload = unwrapPayload<any>(res);
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== "object") return [];
  for (const key of [
    ...candidateKeys,
    "items",
    "records",
    "rows",
    "employees",
    "team",
    "data",
    "results",
    "events",
    "holidays",
    "meetings",
    "leaves",
    "timesheets",
    "exits",
    "goals",
    "reviews",
    "kpis",
    "violations",
    "notifications",
    "activities",
  ]) {
    if (Array.isArray(payload[key])) return payload[key];
  }
  return [];
}

function normalizeTeamMember(raw: any): AuthorizedTeamMember {
  return {
    id: String(raw?.id ?? raw?.employee_id ?? raw?._id ?? ""),
    employeeCode: String(raw?.employee_id ?? raw?.employee_code ?? raw?.employeeCode ?? raw?.code ?? raw?.id ?? ""),
    name: String(
      raw?.full_name ??
        raw?.fullName ??
        raw?.name ??
        raw?.employee_name ??
        "Team Member",
    ),
    email: String(raw?.email ?? ""),
    designation: String(raw?.designation ?? raw?.job_title ?? raw?.role_title ?? "Team Member"),
    department: String(raw?.department ?? raw?.department_name ?? "General"),
    status: String(raw?.status ?? raw?.employment_status ?? "active").toLowerCase(),
    avatarUrl: raw?.avatar_url ?? raw?.avatarUrl,
    shiftName: raw?.shift_name ?? raw?.shiftName ?? raw?.assigned_shift ?? raw?.shift?.name,
    location: raw?.location ?? raw?.work_location ?? raw?.branch,
    joiningDate: raw?.joining_date ?? raw?.joiningDate ?? raw?.date_of_joining,
    managerId: raw?.manager_id ? String(raw.manager_id) : undefined,
  };
}

export interface TeamScope {
  memberIds: Set<string>;
  employeeCodes: Set<string>;
  memberNames: Set<string>;
  membersById: Map<string, AuthorizedTeamMember>;
  selectedTeam: string;
}

export function buildTeamScope(
  members: AuthorizedTeamMember[],
  selectedTeam = "all",
): TeamScope {
  const activeMembers =
    selectedTeam && selectedTeam !== "all"
      ? members.filter((m) => m.department === selectedTeam)
      : members;

  const memberIds = new Set<string>();
  const employeeCodes = new Set<string>();
  const memberNames = new Set<string>();
  const membersById = new Map<string, AuthorizedTeamMember>();

  for (const m of activeMembers) {
    if (m.id) {
      memberIds.add(m.id);
      membersById.set(m.id, m);
    }
    if (m.employeeCode) {
      employeeCodes.add(m.employeeCode);
      membersById.set(m.employeeCode, m);
    }
    if (m.name) {
      memberNames.add(m.name.trim().toLowerCase());
    }
  }

  return { memberIds, employeeCodes, memberNames, membersById, selectedTeam };
}

function belongsToAuthorizedTeam(record: any, scope: TeamScope): boolean {
  // If we have an authoritative roster from /managers/team, enforce strict membership.
  const hasScope = scope.memberIds.size > 0 || scope.employeeCodes.size > 0;
  if (!hasScope) {
    return scope.selectedTeam === "all";
  }

  const candidateIds = [
    record?.employee_id,
    record?.employeeId,
    record?.user_id,
    record?.userId,
    record?.owner_id,
    record?.ownerId,
    record?.id,
  ]
    .filter(Boolean)
    .map(String);

  for (const cid of candidateIds) {
    if (scope.memberIds.has(cid) || scope.employeeCodes.has(cid)) {
      return true;
    }
  }

  const empName = String(
    record?.employee_name ??
      record?.employeeName ??
      record?.full_name ??
      record?.fullName ??
      record?.name ??
      "",
  )
    .trim()
    .toLowerCase();

  if (empName && scope.memberNames.has(empName)) {
    return true;
  }

  return false;
}

function filterQuery(filters: ManagerDashboardFilters): string {
  const params = new URLSearchParams();
  if (filters.startDate) params.set("start_date", filters.startDate);
  if (filters.endDate) params.set("end_date", filters.endDate);
  if (filters.team && filters.team !== "all") params.set("department", filters.team);
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

function normalizeAttendanceStatus(raw: any): TeamAttendanceStatus {
  const s = String(raw?.status ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (s === "present" || s === "checked_in" || s === "on_time") return "present";
  if (s === "late" || s === "late_arrival") return "late";
  if (s === "absent") return "absent";
  if (s === "on_leave" || s === "leave") return "on_leave";
  if (s === "half_day") return "half_day";
  if (s === "wfh" || s === "work_from_home" || s === "remote") return "wfh";
  if (s === "early_checkout" || s === "early_leaving") return "early_checkout";
  if (s === "not_checked_in" || s === "pending" || s === "scheduled" || s === "unmarked") {
    return "not_checked_in";
  }
  const hasCheckIn = Boolean(raw?.check_in_time || raw?.checkInTime || raw?.punch_in);
  return hasCheckIn ? "present" : "not_checked_in";
}

function calcPendingDays(dateStr: string): number | null {
  if (!dateStr) return null;
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return null;
  const diff = Math.floor((Date.now() - parsed.getTime()) / (1000 * 60 * 60 * 24));
  return diff >= 0 ? diff : 0;
}

function toSafeNumber(val: unknown): number | null {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val === "string" && val.trim() !== "") {
    const parsed = Number(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

/** Endpoints such as /exits, /leaves/employees, and /global-notifications/activity are HR/Admin scoped. */
export function canAccessHrAdminEndpoints(role?: string | null): boolean {
  const normalized = normalizeRole(role);
  return normalized === "hr_admin" || normalized === "super_admin";
}

function getHttpStatusFromReason(reason: unknown): number | undefined {
  if (!reason || typeof reason !== "object") return undefined;
  const err = reason as { status?: number; response?: { status?: number } };
  return err.status ?? err.response?.status;
}

function isForbiddenReason(reason: unknown): boolean {
  return getHttpStatusFromReason(reason) === 403;
}

export const managerDashboardApi = {
  async fetchSharedPendingSources(filters: ManagerDashboardFilters): Promise<{
    pendingLeavesResult: PromiseSettledResult<any>;
    pendingTimesheetsResult: PromiseSettledResult<any>;
  }> {
    const qs = filterQuery(filters);
    const [pendingLeavesResult, pendingTimesheetsResult] = await Promise.allSettled([
      api.get<any>("/leaves/pending", { headers: { "x-skip-cache": "true" } }),
      api.get<any>(`/timesheets/pending${qs}`, { headers: { "x-skip-cache": "true" } }),
    ]);
    return { pendingLeavesResult, pendingTimesheetsResult };
  },

  async fetchProfile(sessionFallback: Partial<ManagerProfileSummary>): Promise<ManagerProfileSummary> {
    try {
      const res = await api.get<any>("/managers/profile", { headers: { "x-skip-cache": "true" } });
      const data = unwrapPayload<any>(res) || {};
      return {
        id: String(data.id ?? sessionFallback.id ?? ""),
        name: String(data.full_name ?? data.fullName ?? data.name ?? sessionFallback.name ?? "Manager"),
        email: String(data.email ?? sessionFallback.email ?? ""),
        designation: String(data.designation ?? data.title ?? sessionFallback.designation ?? "Team Manager"),
        department: String(data.department ?? data.department_name ?? sessionFallback.department ?? "Reporting Team"),
        teamName: String(data.team_name ?? data.department ?? sessionFallback.teamName ?? "Authorized Team"),
        companyName: String(data.company_name ?? sessionFallback.companyName ?? "OFC360"),
      };
    } catch {
      return {
        id: String(sessionFallback.id ?? ""),
        name: String(sessionFallback.name ?? "Manager"),
        email: String(sessionFallback.email ?? ""),
        designation: String(sessionFallback.designation ?? "Team Manager"),
        department: String(sessionFallback.department ?? "Reporting Team"),
        teamName: String(sessionFallback.teamName ?? "Authorized Team"),
        companyName: String(sessionFallback.companyName ?? "OFC360"),
      };
    }
  },

  async fetchSummary(filters: ManagerDashboardFilters): Promise<ManagerSummaryMetrics> {
    const qs = filterQuery(filters);
    const res = await api.get<any>(`/managers/dashboard${qs}`, {
      headers: { "x-skip-cache": "true" },
    });
    const data = unwrapPayload<any>(res) || {};
    return {
      directReportsCount: toSafeNumber(data.direct_reports_count ?? data.directReportsCount),
      teamAttendanceRate: toSafeNumber(data.team_attendance_rate ?? data.teamAttendanceRate),
      pendingLeaveApprovals: toSafeNumber(data.pending_leave_approvals ?? data.pendingLeaveApprovals),
      upcomingReviews: toSafeNumber(data.upcoming_reviews ?? data.upcomingReviews),
      teamProductivityScore: toSafeNumber(data.team_productivity_score ?? data.teamProductivityScore),
    };
  },

  async fetchAuthorizedTeam(): Promise<AuthorizedTeamMember[]> {
    const res = await api.get<any>("/managers/team?page=1&limit=200", {
      headers: { "x-skip-cache": "true" },
    });
    const list = extractArray(res, ["items", "team", "members"]);
    return list.map(normalizeTeamMember).filter((m) => m.id || m.name);
  },

  async fetchTeamAttendance(
    filters: ManagerDashboardFilters,
    scope: TeamScope,
  ): Promise<TeamAttendanceOverviewData> {
    const qs = filterQuery(filters);
    const [teamRes, summaryRes, analyticsRes, trendRes, lateRes, earlyRes, missingRes] =
      await Promise.allSettled([
        api.get<any>(`/attendance/team${qs}`, { headers: { "x-skip-cache": "true" } }),
        api.get<any>(`/attendance/summary${qs}`, { headers: { "x-skip-cache": "true" } }),
        api.get<any>(`/attendance/analytics${qs}`, { headers: { "x-skip-cache": "true" } }),
        api.get<any>(`/ai/attendance/trend${qs}`, { headers: { "x-skip-cache": "true" } }),
        api.get<any>(`/attendance/late${qs}`, { headers: { "x-skip-cache": "true" } }),
        api.get<any>(`/attendance/early-leaving${qs}`, { headers: { "x-skip-cache": "true" } }),
        api.get<any>(`/attendance/missing${qs}`, { headers: { "x-skip-cache": "true" } }),
      ]);

    const teamRejected = teamRes.status === "rejected" && summaryRes.status === "rejected";
    if (teamRejected) {
      const reason =
        teamRes.status === "rejected"
          ? (teamRes.reason as Error)?.message
          : (summaryRes.reason as Error)?.message;
      throw new Error(reason || "Failed to load team attendance data");
    }

    const rawTeamRows = teamRes.status === "fulfilled" ? extractArray(teamRes.value, ["records", "attendance"]) : [];
    const scopedRawRows =
      scope.memberIds.size > 0
        ? rawTeamRows.filter((row) => belongsToAuthorizedTeam(row, scope))
        : rawTeamRows;

    const lateIds = new Set(
      (lateRes.status === "fulfilled" ? extractArray(lateRes.value) : [])
        .filter((r) => belongsToAuthorizedTeam(r, scope))
        .map((r) => String(r.employee_id ?? r.employeeId ?? r.id ?? "")),
    );
    const earlyIds = new Set(
      (earlyRes.status === "fulfilled" ? extractArray(earlyRes.value) : [])
        .filter((r) => belongsToAuthorizedTeam(r, scope))
        .map((r) => String(r.employee_id ?? r.employeeId ?? r.id ?? "")),
    );
    const missingRows =
      missingRes.status === "fulfilled"
        ? extractArray(missingRes.value).filter((r) => belongsToAuthorizedTeam(r, scope))
        : [];

    const rows: TeamAttendanceRow[] = scopedRawRows.map((raw, idx) => {
      const empId = String(raw?.employee_id ?? raw?.employeeId ?? raw?.id ?? `att-${idx}`);
      const member = scope.membersById.get(empId);
      const status = normalizeAttendanceStatus(raw);
      const isLate = Boolean(raw?.is_late ?? raw?.isLate) || status === "late" || lateIds.has(empId);
      const isEarlyCheckout =
        Boolean(raw?.is_early_checkout ?? raw?.isEarlyCheckout) ||
        status === "early_checkout" ||
        earlyIds.has(empId);

      return {
        id: String(raw?.id ?? `${empId}-${idx}`),
        employeeId: empId,
        employeeCode: String(raw?.employee_code ?? member?.employeeCode ?? empId),
        name: String(
          raw?.employee_name ?? raw?.full_name ?? raw?.fullName ?? member?.name ?? "Employee",
        ),
        designation: String(raw?.designation ?? member?.designation ?? "Team Member"),
        department: String(raw?.department ?? member?.department ?? "General"),
        avatarUrl: raw?.avatar_url ?? member?.avatarUrl,
        shiftName: String(raw?.shift_name ?? raw?.shift ?? member?.shiftName ?? "Unassigned"),
        checkInTime: raw?.check_in_time ?? raw?.checkInTime ?? raw?.in_time ?? null,
        checkOutTime: raw?.check_out_time ?? raw?.checkOutTime ?? raw?.out_time ?? null,
        workingHours: toSafeNumber(raw?.working_hours ?? raw?.workingHours ?? raw?.hours_worked),
        status: isLate && status === "present" ? "late" : status,
        isLate,
        isEarlyCheckout,
      };
    });

    const summaryObj = summaryRes.status === "fulfilled" ? unwrapPayload<any>(summaryRes.value) || {} : {};
    const analyticsObj = analyticsRes.status === "fulfilled" ? unwrapPayload<any>(analyticsRes.value) || {} : {};

    const totalScheduled =
      scope.selectedTeam === "all"
        ? (toSafeNumber(summaryObj.total_scheduled ?? summaryObj.total ?? analyticsObj.total) ??
          (rows.length > 0 ? rows.length : scope.membersById.size))
        : (rows.length > 0 ? rows.length : Array.from(scope.membersById.values()).length);

    let present = 0;
    let late = 0;
    let absent = 0;
    let onLeave = 0;
    let wfh = 0;
    let earlyCheckout = 0;
    let notCheckedIn = 0;
    let hoursSum = 0;
    let hoursCount = 0;

    for (const r of rows) {
      if (r.status === "present") present += 1;
      else if (r.status === "late") {
        present += 1;
        late += 1;
      } else if (r.status === "wfh") {
        present += 1;
        wfh += 1;
      } else if (r.status === "absent") absent += 1;
      else if (r.status === "on_leave") onLeave += 1;
      else if (r.status === "early_checkout") {
        present += 1;
        earlyCheckout += 1;
      } else {
        notCheckedIn += 1;
      }
      if (r.isEarlyCheckout && r.status !== "early_checkout") earlyCheckout += 1;
      if (r.workingHours !== null && r.workingHours > 0) {
        hoursSum += r.workingHours;
        hoursCount += 1;
      }
    }

    if (rows.length === 0 && scope.selectedTeam === "all") {
      present = toSafeNumber(summaryObj.present ?? summaryObj.present_count) ?? 0;
      absent = toSafeNumber(summaryObj.absent ?? summaryObj.absent_count) ?? 0;
      onLeave = toSafeNumber(summaryObj.on_leave ?? summaryObj.onLeave ?? summaryObj.leave_count) ?? 0;
      late = toSafeNumber(summaryObj.late ?? summaryObj.late_count ?? lateIds.size) ?? 0;
      wfh = toSafeNumber(summaryObj.wfh ?? summaryObj.wfh_count) ?? 0;
      earlyCheckout = toSafeNumber(summaryObj.early_checkout ?? earlyIds.size) ?? 0;
      notCheckedIn =
        toSafeNumber(summaryObj.not_checked_in ?? summaryObj.pending) ??
        Math.max(0, totalScheduled - (present + absent + onLeave));
    } else if (missingRows.length > 0 && notCheckedIn === 0) {
      // Missing punches do NOT automatically mean absent before shift cutoff
      notCheckedIn = missingRows.length;
    }

    const avgWorkingHours =
      hoursCount > 0
        ? Number((hoursSum / hoursCount).toFixed(1))
        : toSafeNumber(summaryObj.average_working_hours ?? analyticsObj.average_working_hours);

    const attendancePercentage =
      totalScheduled > 0
        ? Number(((present / totalScheduled) * 100).toFixed(1))
        : toSafeNumber(summaryObj.attendance_rate ?? analyticsObj.attendance_rate);

    const rawDistribution: AttendanceDistributionSlice[] = [
      { name: "Present", key: "present", value: Math.max(0, present - late - wfh), color: "#10b981" },
      { name: "Late", key: "late", value: late, color: "#f59e0b" },
      { name: "WFH", key: "wfh", value: wfh, color: "#3b82f6" },
      { name: "On Leave", key: "on_leave", value: onLeave, color: "#6366f1" },
      { name: "Absent", key: "absent", value: absent, color: "#ef4444" },
      { name: "Not Checked In", key: "not_checked_in", value: notCheckedIn, color: "#94a3b8" },
    ];
    const distribution = rawDistribution.filter((d) => d.value > 0);

    const rawTrend =
      (trendRes.status === "fulfilled" ? extractArray(trendRes.value, ["trend", "trends", "series"]) : [])
        .length > 0
        ? extractArray(trendRes.status === "fulfilled" ? trendRes.value : [], ["trend", "trends", "series"])
        : extractArray(analyticsRes.status === "fulfilled" ? analyticsRes.value : [], [
            "trend",
            "daily",
            "weekly",
            "history",
          ]);

    const weeklyTrend: AttendanceTrendPoint[] = rawTrend.map((pt: any) => ({
      label: String(pt.day ?? pt.label ?? pt.date ?? ""),
      date: String(pt.date ?? ""),
      present: Number(pt.present ?? pt.present_count ?? 0),
      absent: Number(pt.absent ?? pt.absent_count ?? 0),
      late: Number(pt.late ?? pt.late_count ?? 0),
      onLeave: Number(pt.on_leave ?? pt.leave_count ?? 0),
    }));

    return {
      totalScheduled,
      present,
      absent,
      onLeave,
      late,
      earlyCheckout,
      notCheckedIn,
      wfh,
      avgWorkingHours,
      attendancePercentage,
      distribution,
      weeklyTrend,
      records: rows,
    };
  },

  async fetchApprovals(
    scope: TeamScope,
    options?: {
      role?: string | null;
      pendingLeavesResult?: PromiseSettledResult<any>;
      pendingTimesheetsResult?: PromiseSettledResult<any>;
    },
  ): Promise<{ items: ManagerApprovalItem[]; unsupportedCategories: string[] }> {
    const allowExits = canAccessHrAdminEndpoints(options?.role);
    const pendingLeavesPromise = options?.pendingLeavesResult
      ? Promise.resolve(options.pendingLeavesResult)
      : Promise.allSettled([
          api.get<any>("/leaves/pending", { headers: { "x-skip-cache": "true" } }),
        ]).then((r) => r[0]);
    const pendingTimesheetsPromise = options?.pendingTimesheetsResult
      ? Promise.resolve(options.pendingTimesheetsResult)
      : Promise.allSettled([
          api.get<any>("/timesheets/pending", { headers: { "x-skip-cache": "true" } }),
        ]).then((r) => r[0]);

    const exitsPromise: Promise<PromiseSettledResult<any> | null> = allowExits
      ? Promise.allSettled([
          api.get<any>("/exits", { headers: { "x-skip-cache": "true" } }),
        ]).then((r) => r[0])
      : Promise.resolve(null);

    const [leavesRes, timesheetsRes, exitsRes, otherRes] = await Promise.all([
      pendingLeavesPromise,
      pendingTimesheetsPromise,
      exitsPromise,
      Promise.allSettled([
        api.get<any>("/attendance/regularization", { headers: { "x-skip-cache": "true" } }),
        api.get<any>("/api/v2/travel", { headers: { "x-skip-cache": "true" } }),
      ]),
    ]);
    const [regRes, travelRes] = otherRes;

    const coreResults = [leavesRes, timesheetsRes, regRes];
    const allCoreFailedWithError = coreResults.every(
      (res) => res.status === "rejected" && !isForbiddenReason(res.reason),
    );
    if (allCoreFailedWithError) {
      throw new Error("Failed to load pending approvals from backend");
    }

    const items: ManagerApprovalItem[] = [];

    if (leavesRes.status === "fulfilled") {
      const list = extractArray(leavesRes.value, ["leaves", "requests"]);
      for (const r of list) {
        if (!belongsToAuthorizedTeam(r, scope)) continue;
        const status = String(r.status ?? "pending").toLowerCase();
        if (status !== "pending") continue;
        const reqDate = String(r.created_at ?? r.applied_at ?? r.start_date ?? "");
        const start = r.start_date ?? "";
        const end = r.end_date ?? "";
        const days = toSafeNumber(r.total_days ?? r.days);
        // Privacy guard: exclude sensitive medical text from general dashboard preview
        const safeLeaveType = String(r.leave_type ?? r.type ?? "Leave Request");
        items.push({
          id: String(r.id),
          category: "leave",
          employeeId: String(r.employee_id ?? ""),
          employeeName: String(r.employee_name ?? r.employee?.full_name ?? "Employee"),
          department: String(r.department ?? r.employee?.department ?? "Team"),
          requestDate: reqDate,
          title: `${safeLeaveType}${days ? ` (${days}d)` : ""}`,
          details: start && end ? `${start} to ${end}` : start || "Leave approval requested",
          pendingDays: calcPendingDays(reqDate),
          status,
          canApproveReject: Boolean(r.id),
          actionHref: "/dashboard/manager/leaves",
        });
      }
    }

    if (timesheetsRes.status === "fulfilled") {
      const list = extractArray(timesheetsRes.value, ["timesheets", "pending"]);
      for (const t of list) {
        if (!belongsToAuthorizedTeam(t, scope)) continue;
        const status = String(t.status ?? "pending").toLowerCase();
        if (status !== "pending" && status !== "submitted") continue;
        const reqDate = String(t.submitted_at ?? t.week_start_date ?? t.created_at ?? "");
        const totalHours =
          toSafeNumber(t.total_hours) ??
          (Array.isArray(t.entries)
            ? t.entries.reduce((acc: number, e: any) => acc + sumEntryHours(e), 0)
            : 0);
        items.push({
          id: String(t.id),
          category: "timesheet",
          employeeId: String(t.employee_id ?? ""),
          employeeName: String(t.employee_name ?? t.employee?.full_name ?? "Employee"),
          department: String(t.department ?? "Team"),
          requestDate: reqDate,
          title: `Weekly Timesheet (${totalHours}h)`,
          details: t.week_start_date ? `Week of ${t.week_start_date}` : "Weekly log awaiting review",
          pendingDays: calcPendingDays(reqDate),
          status,
          canApproveReject: Boolean(t.id),
          actionHref: "/dashboard/manager/timesheets",
        });
      }
    }

    if (exitsRes && exitsRes.status === "fulfilled") {
      const list = extractArray(exitsRes.value, ["exits"]);
      for (const e of list) {
        if (!belongsToAuthorizedTeam(e, scope)) continue;
        const mgrStatus = String(e.manager_approval_status ?? e.managerApprovalStatus ?? "").toLowerCase();
        const overallStatus = String(e.status ?? "").toLowerCase();
        if (mgrStatus === "pending" || overallStatus === "submitted" || overallStatus === "pending_manager") {
          const reqDate = String(e.resignation_date ?? e.created_at ?? "");
          items.push({
            id: String(e.id),
            category: "exit",
            employeeId: String(e.employee_id ?? ""),
            employeeName: String(e.employee_name ?? e.employee ?? "Employee"),
            department: String(e.department ?? "Team"),
            requestDate: reqDate,
            title: "Resignation Manager Approval",
            details: e.last_working_day ? `LWD: ${e.last_working_day}` : "Requires manager sign-off",
            pendingDays: calcPendingDays(reqDate),
            status: "pending",
            canApproveReject: Boolean(e.id),
            actionHref: "/dashboard/manager/offboarding",
          });
        }
      }
    }

    if (regRes.status === "fulfilled") {
      const list = extractArray(regRes.value, ["requests", "regularizations"]);
      for (const reg of list) {
        if (!belongsToAuthorizedTeam(reg, scope)) continue;
        const status = String(reg.status ?? "pending").toLowerCase();
        if (status !== "pending") continue;
        const reqDate = String(reg.date ?? reg.created_at ?? "");
        items.push({
          id: String(reg.id),
          category: "regularization",
          employeeId: String(reg.employee_id ?? ""),
          employeeName: String(reg.employee_name ?? "Employee"),
          department: String(reg.department ?? "Team"),
          requestDate: reqDate,
          title: "Attendance Regularization",
          details: String(reg.reason ?? reg.date ?? "Punch adjustment requested"),
          pendingDays: calcPendingDays(reqDate),
          status,
          canApproveReject: false,
          unsupportedActionNote: "Review endpoint missing in OpenAPI specification",
          actionHref: "/dashboard/manager/attendance",
        });
      }
    }

    if (travelRes.status === "fulfilled") {
      const list = extractArray(travelRes.value, ["travels", "requests"]);
      for (const tr of list) {
        if (!belongsToAuthorizedTeam(tr, scope)) continue;
        const status = String(tr.status ?? "pending").toLowerCase();
        if (status !== "pending") continue;
        const reqDate = String(tr.start_date ?? tr.created_at ?? "");
        items.push({
          id: String(tr.id),
          category: "travel",
          employeeId: String(tr.employee_id ?? ""),
          employeeName: String(tr.employee_name ?? "Employee"),
          department: String(tr.department ?? "Team"),
          requestDate: reqDate,
          title: `Travel: ${String(tr.destination ?? tr.purpose ?? "Trip Request")}`,
          details: tr.start_date ? `${tr.start_date}${tr.end_date ? ` - ${tr.end_date}` : ""}` : "Travel request",
          pendingDays: calcPendingDays(reqDate),
          status,
          canApproveReject: false,
          unsupportedActionNote: "Travel review endpoint missing in OpenAPI specification",
          actionHref: "/dashboard/manager/approvals",
        });
      }
    }

    const unsupportedCategories = [
      "Expense Claims (no /expenses endpoint in OpenAPI)",
      "Work-From-Home Requests (no /wfh endpoint in OpenAPI)",
      "Shift Change Requests (no /shifts/change-requests endpoint in OpenAPI)",
    ];
    if (!allowExits) {
      unsupportedCategories.push("Exit Clearances (GET /exits requires HR role)");
    }

    return {
      items,
      unsupportedCategories,
    };
  },

  async reviewApprovalItem(params: {
    id: string;
    category: ApprovalCategory;
    decision: "APPROVED" | "REJECTED";
    remarks?: string;
  }): Promise<void> {
    const { id, category, decision, remarks } = params;
    if (category === "leave") {
      await api.post(`/leaves/${id}/review`, {
        status: decision,
        rejection_reason: remarks || undefined,
      });
      return;
    }
    if (category === "timesheet") {
      await api.post(`/timesheets/${id}/review`, {
        status: decision,
        rejection_reason: remarks || undefined,
      });
      return;
    }
    if (category === "exit") {
      if (decision === "APPROVED") {
        await api.patch(`/exits/${id}/manager-approve`, { comments: remarks || "Approved by manager" });
      } else {
        await api.patch(`/exits/${id}/manager-reject`, { reason: remarks || "Rejected by manager" });
      }
      return;
    }
    throw new Error(`Review action is not supported by backend OpenAPI for ${category}`);
  },

  async fetchTimesheets(
    filters: ManagerDashboardFilters,
    scope: TeamScope,
    options?: {
      pendingTimesheetsResult?: PromiseSettledResult<any>;
    },
  ): Promise<TeamTimesheetsOverviewData> {
    const qs = filterQuery(filters);
    const pendingPromise = options?.pendingTimesheetsResult
      ? Promise.resolve(options.pendingTimesheetsResult)
      : Promise.allSettled([
          api.get<any>(`/timesheets/pending${qs}`, { headers: { "x-skip-cache": "true" } }),
        ]).then((r) => r[0]);

    const [pendingRes, historyArr] = await Promise.all([
      pendingPromise,
      Promise.allSettled([
        api.get<any>(`/timesheets/history${qs}`, { headers: { "x-skip-cache": "true" } }),
      ]),
    ]);
    const [historyRes] = historyArr;

    if (pendingRes.status === "rejected" && historyRes.status === "rejected") {
      throw new Error((pendingRes.reason as Error)?.message || "Failed to load team timesheets");
    }

    const mapItem = (raw: any, fallbackStatus: ManagerTimesheetItem["status"]): ManagerTimesheetItem => {
      const entries = Array.isArray(raw?.entries) ? raw.entries : [];
      const hoursFromEntries = entries.reduce((sum: number, e: any) => sum + sumEntryHours(e), 0);
      const totalHours = toSafeNumber(raw?.total_hours ?? raw?.totalHours) ?? hoursFromEntries;
      const rawStatus = String(raw?.status ?? fallbackStatus).toLowerCase();
      const status: ManagerTimesheetItem["status"] =
        rawStatus === "approved" ||
        rawStatus === "rejected" ||
        rawStatus === "draft" ||
        rawStatus === "submitted"
          ? rawStatus
          : "pending";
      return {
        id: String(raw?.id ?? ""),
        employeeId: String(raw?.employee_id ?? ""),
        employeeName: String(raw?.employee_name ?? raw?.employee?.full_name ?? "Employee"),
        department: String(raw?.department ?? raw?.employee?.department ?? "Team"),
        weekRange: String(raw?.week_range ?? raw?.week_start_date ?? "Current Week"),
        totalHours: Number(totalHours.toFixed(1)),
        status,
        submittedAt: String(raw?.submitted_at ?? raw?.updated_at ?? raw?.created_at ?? ""),
        entriesCount: entries.length,
      };
    };

    const rawPending =
      pendingRes.status === "fulfilled" ? extractArray(pendingRes.value, ["timesheets"]) : [];
    const rawHistory =
      historyRes.status === "fulfilled" ? extractArray(historyRes.value, ["timesheets", "history"]) : [];

    const scopedPending = rawPending
      .filter((t) => belongsToAuthorizedTeam(t, scope))
      .map((t) => mapItem(t, "pending"));
    const scopedHistory = rawHistory
      .filter((t) => belongsToAuthorizedTeam(t, scope))
      .map((t) => mapItem(t, "approved"));

    const projectTotals = new Map<string, number>();
    for (const raw of [...rawPending, ...rawHistory]) {
      if (!belongsToAuthorizedTeam(raw, scope)) continue;
      if (Array.isArray(raw?.entries)) {
        for (const e of raw.entries) {
          const projectName = String(e.project_name ?? e.project_id ?? "General");
          projectTotals.set(projectName, (projectTotals.get(projectName) ?? 0) + sumEntryHours(e));
        }
      }
    }

    const combined = [...scopedPending, ...scopedHistory];
    const approvedCount = combined.filter((i) => i.status === "approved").length;
    const rejectedCount = combined.filter((i) => i.status === "rejected").length;
    const totalHoursLogged = Number(
      combined.reduce((sum, i) => sum + i.totalHours, 0).toFixed(1),
    );

    return {
      pending: scopedPending,
      history: scopedHistory,
      totalHoursLogged,
      submittedCount: combined.length,
      pendingCount: scopedPending.length,
      approvedCount,
      rejectedCount,
      projectHoursChart: Array.from(projectTotals.entries()).map(([name, hours]) => ({
        name,
        hours: Number(hours.toFixed(1)),
      })),
    };
  },

  async fetchPerformance(
    filters: ManagerDashboardFilters,
    scope: TeamScope,
  ): Promise<TeamPerformanceOverviewData> {
    const qs = filterQuery(filters);
    const [teamRes, goalsRes, reviewsRes] = await Promise.allSettled([
      api.get<any>(`/performance/team${qs}`, { headers: { "x-skip-cache": "true" } }),
      api.get<any>(`/performance/goals${qs}`, { headers: { "x-skip-cache": "true" } }),
      api.get<any>(`/performance/reviews${qs}`, { headers: { "x-skip-cache": "true" } }),
    ]);

    if (
      teamRes.status === "rejected" &&
      goalsRes.status === "rejected" &&
      reviewsRes.status === "rejected"
    ) {
      throw new Error((teamRes.reason as Error)?.message || "Failed to load team performance");
    }

    const rawGoals = goalsRes.status === "fulfilled" ? extractArray(goalsRes.value, ["goals"]) : [];
    const goals: TeamPerformanceGoalItem[] = rawGoals
      .filter((g) => belongsToAuthorizedTeam(g, scope))
      .map((g, idx) => ({
        id: String(g.id ?? `goal-${idx}`),
        title: String(g.title ?? g.goal ?? "Untitled Goal"),
        ownerName: String(g.employee_name ?? g.owner_name ?? g.owner ?? "Team Member"),
        employeeId: String(g.employee_id ?? g.owner_id ?? ""),
        department: String(g.department ?? "Team"),
        progress: Number(g.progress ?? g.completion_percentage ?? 0),
        status: String(g.status ?? "in_progress").toLowerCase(),
        dueDate: String(g.due_date ?? g.target_date ?? ""),
      }));

    const rawReviews =
      reviewsRes.status === "fulfilled" ? extractArray(reviewsRes.value, ["reviews"]) : [];
    const reviews: TeamPerformanceReviewItem[] = rawReviews
      .filter((r) => belongsToAuthorizedTeam(r, scope))
      .map((r, idx) => ({
        id: String(r.id ?? `rev-${idx}`),
        employeeId: String(r.employee_id ?? ""),
        employeeName: String(r.employee_name ?? "Team Member"),
        department: String(r.department ?? "Team"),
        cycle: String(r.cycle ?? r.period ?? "Current Cycle"),
        status: String(r.status ?? "pending").toLowerCase(),
        rating: toSafeNumber(r.rating ?? r.score ?? r.final_rating),
        dueDate: String(r.due_date ?? ""),
      }));

    const teamPerfObj = teamRes.status === "fulfilled" ? unwrapPayload<any>(teamRes.value) || {} : {};
    const teamPerfItems = extractArray(teamRes.status === "fulfilled" ? teamRes.value : [], ["members", "employees"]);

    const ratingsList = reviews
      .filter((r) => r.rating !== null)
      .map((r) => ({
        employeeId: r.employeeId,
        name: r.employeeName,
        designation: scope.membersById.get(r.employeeId)?.designation ?? "Team Member",
        rating: r.rating as number,
      }));

    for (const m of teamPerfItems) {
      if (!belongsToAuthorizedTeam(m, scope)) continue;
      const rating = toSafeNumber(m.rating ?? m.score ?? m.performance_score);
      const empId = String(m.employee_id ?? m.id ?? "");
      if (rating !== null && !ratingsList.some((x) => x.employeeId === empId)) {
        ratingsList.push({
          employeeId: empId,
          name: String(m.employee_name ?? m.name ?? "Team Member"),
          designation: String(m.designation ?? scope.membersById.get(empId)?.designation ?? "Team Member"),
          rating,
        });
      }
    }

    const avgCompletionRate =
      goals.length > 0
        ? Number((goals.reduce((acc, g) => acc + g.progress, 0) / goals.length).toFixed(1))
        : toSafeNumber(teamPerfObj.goal_completion_rate ?? teamPerfObj.avg_goal_completion);

    const avgRating =
      ratingsList.length > 0
        ? Number((ratingsList.reduce((acc, r) => acc + r.rating, 0) / ratingsList.length).toFixed(2))
        : toSafeNumber(teamPerfObj.average_rating ?? teamPerfObj.avg_rating);

    const reviewsPendingCount = reviews.filter((r) => r.status === "pending" || r.status === "in_progress").length;
    const reviewsCompletedCount = reviews.filter((r) => r.status === "completed").length;
    const reviewsOverdueCount = reviews.filter((r) => r.status === "overdue").length;

    const statusCounts = new Map<string, number>();
    for (const g of goals) {
      const label = g.status.replace(/_/g, " ");
      statusCounts.set(label, (statusCounts.get(label) ?? 0) + 1);
    }

    return {
      avgCompletionRate,
      avgRating,
      reviewsPendingCount,
      reviewsCompletedCount,
      reviewsOverdueCount,
      goals,
      reviews,
      statusDistribution: Array.from(statusCounts.entries()).map(([name, value]) => ({ name, value })),
      performersWithRatings: [...ratingsList].sort((a, b) => b.rating - a.rating),
    };
  },

  async fetchLeaves(
    filters: ManagerDashboardFilters,
    scope: TeamScope,
    options?: {
      role?: string | null;
      pendingLeavesResult?: PromiseSettledResult<any>;
    },
  ): Promise<TeamLeavesOverviewData> {
    const qs = filterQuery(filters);
    const allowEmployeesDirectory = canAccessHrAdminEndpoints(options?.role);
    const pendingPromise = options?.pendingLeavesResult
      ? Promise.resolve(options.pendingLeavesResult)
      : Promise.allSettled([
          api.get<any>(`/leaves/pending`, { headers: { "x-skip-cache": "true" } }),
        ]).then((r) => r[0]);

    const employeesPromise: Promise<PromiseSettledResult<any> | null> = allowEmployeesDirectory
      ? Promise.allSettled([
          api.get<any>(`/leaves/employees${qs}`, { headers: { "x-skip-cache": "true" } }),
        ]).then((r) => r[0])
      : Promise.resolve(null);

    const [pendingRes, employeesRes, aiResults] = await Promise.all([
      pendingPromise,
      employeesPromise,
      Promise.allSettled([
        api.get<any>(`/ai/leave/team-availability${qs}`, { headers: { "x-skip-cache": "true" } }),
        api.get<any>(`/ai/leave/conflicts${qs}`, { headers: { "x-skip-cache": "true" } }),
        api.get<any>(`/ai/leave/trends${qs}`, { headers: { "x-skip-cache": "true" } }),
      ]),
    ]);
    const [availabilityRes, conflictsRes, trendsRes] = aiResults;

    const allLeaveSourcesRejected =
      pendingRes.status === "rejected" &&
      !isForbiddenReason(pendingRes.reason) &&
      (!employeesRes || (employeesRes.status === "rejected" && !isForbiddenReason(employeesRes.reason))) &&
      availabilityRes.status === "rejected";
    if (allLeaveSourcesRejected) {
      throw new Error((pendingRes.reason as Error)?.message || "Failed to load team leave summary");
    }

    const mapLeaveItem = (raw: any): TeamLeaveItem => ({
      id: String(raw?.id ?? ""),
      employeeId: String(raw?.employee_id ?? ""),
      employeeName: String(raw?.employee_name ?? raw?.employee?.full_name ?? "Employee"),
      department: String(raw?.department ?? raw?.employee?.department ?? "Team"),
      leaveType: String(raw?.leave_type ?? raw?.type ?? "Leave"),
      startDate: String(raw?.start_date ?? ""),
      endDate: String(raw?.end_date ?? ""),
      days: Number(raw?.total_days ?? raw?.days ?? 1),
      status: String(raw?.status ?? "pending").toLowerCase(),
    });

    const pendingRequests = (pendingRes.status === "fulfilled" ? extractArray(pendingRes.value, ["leaves"]) : [])
      .filter((r) => belongsToAuthorizedTeam(r, scope))
      .map(mapLeaveItem);

    const empLeaves = (employeesRes && employeesRes.status === "fulfilled" ? extractArray(employeesRes.value, ["leaves", "employees"]) : [])
      .filter((r) => belongsToAuthorizedTeam(r, scope))
      .map(mapLeaveItem);

    const todayISO = formatLocalDateISO(new Date());
    const approved = empLeaves.filter((l) => l.status === "approved");
    const onLeaveToday = approved.filter(
      (l) => l.startDate && l.endDate && l.startDate <= todayISO && l.endDate >= todayISO,
    );
    const upcomingAndActive = approved.filter((l) => !l.endDate || l.endDate >= todayISO);

    const availObj =
      availabilityRes.status === "fulfilled" ? unwrapPayload<any>(availabilityRes.value) || {} : {};
    const onLeaveTodayCount =
      toSafeNumber(availObj.on_leave_today ?? availObj.onLeaveToday) ?? onLeaveToday.length;

    const typeCounts = new Map<string, number>();
    for (const item of [...pendingRequests, ...approved]) {
      typeCounts.set(item.leaveType, (typeCounts.get(item.leaveType) ?? 0) + 1);
    }

    const rawConflicts =
      conflictsRes.status === "fulfilled" ? extractArray(conflictsRes.value, ["conflicts"]) : [];
    const conflicts = rawConflicts.map((c: any, i: number) => ({
      id: String(c.id ?? `conflict-${i}`),
      message: String(c.message ?? c.description ?? c.summary ?? "Leave coverage conflict detected"),
      severity: String(c.severity ?? "warning").toLowerCase(),
    }));

    const rawTrends =
      trendsRes.status === "fulfilled" ? extractArray(trendsRes.value, ["trends", "series"]) : [];
    const trendSeries = rawTrends.map((t: any) => ({
      label: String(t.month ?? t.label ?? t.period ?? ""),
      count: Number(t.count ?? t.leaves ?? t.total ?? 0),
    }));

    return {
      onLeaveTodayCount,
      upcomingLeavesCount: upcomingAndActive.length,
      pendingCount: pendingRequests.length,
      pendingRequests,
      upcomingAndActive,
      conflicts,
      typeDistribution: Array.from(typeCounts.entries()).map(([name, count]) => ({ name, count })),
      trendSeries,
    };
  },

  async fetchRoster(
    teamMembers: AuthorizedTeamMember[],
    filters: ManagerDashboardFilters,
    scope: TeamScope,
  ): Promise<TeamRosterOverviewData> {
    const qs = filterQuery(filters);
    const [violationsRes] = await Promise.allSettled([
      api.get<any>(`/ai/attendance/shift-violations${qs}`, { headers: { "x-skip-cache": "true" } }),
    ]);

    const filteredMembers =
      filters.team && filters.team !== "all"
        ? teamMembers.filter((m) => m.department === filters.team)
        : teamMembers;

    const assignedShifts: TeamShiftAssignmentItem[] = filteredMembers
      .filter((m) => m.shiftName)
      .map((m) => ({
        employeeId: m.id,
        employeeName: m.name,
        department: m.department,
        shiftName: m.shiftName as string,
        status: m.status,
      }));

    const shiftCounts = new Map<string, number>();
    for (const s of assignedShifts) {
      shiftCounts.set(s.shiftName, (shiftCounts.get(s.shiftName) ?? 0) + 1);
    }

    const rawViolations =
      violationsRes.status === "fulfilled"
        ? extractArray(violationsRes.value, ["violations"])
        : [];
    const violations: ShiftViolationItem[] = rawViolations
      .filter((v) => belongsToAuthorizedTeam(v, scope))
      .map((v: any, idx: number) => ({
        id: String(v.id ?? `sv-${idx}`),
        employeeName: String(v.employee_name ?? "Employee"),
        description: String(v.description ?? v.violation_type ?? "Shift schedule exception"),
        date: String(v.date ?? ""),
        severity: String(v.severity ?? "warning").toLowerCase(),
      }));

    return {
      assignedShifts,
      shiftDistribution: Array.from(shiftCounts.entries()).map(([shiftName, count]) => ({
        shiftName,
        count,
      })),
      violations,
      missingEndpointsNote:
        "Weekly roster calendar & shift swap approval endpoints are missing in OpenAPI; displaying team member shift metadata and AI shift violations.",
    };
  },

  async fetchLifecycle(
    teamMembers: AuthorizedTeamMember[],
    scope: TeamScope,
    options?: { role?: string | null },
  ): Promise<TeamLifecycleOverviewData> {
    const allowExits = canAccessHrAdminEndpoints(options?.role);
    const now = Date.now();
    const recentJoinerWindowMs = 90 * 24 * 60 * 60 * 1000;
    const recentMembers = teamMembers
      .filter((m) => {
        if (!m.joiningDate) return false;
        const ts = new Date(m.joiningDate).getTime();
        return !Number.isNaN(ts) && now - ts <= recentJoinerWindowMs;
      })
      .slice(0, 3);

    const exitsPromise: Promise<PromiseSettledResult<any> | null> = allowExits
      ? Promise.allSettled([
          api.get<any>("/exits", { headers: { "x-skip-cache": "true" } }),
        ]).then((r) => r[0])
      : Promise.resolve(null);

    const [exitsRes, onboardingResArr] = await Promise.all([
      exitsPromise,
      Promise.allSettled(
        recentMembers.map(async (m) => {
          const res = await api.get<any>(`/employees/${m.id}/onboarding-status`, {
            headers: { "x-skip-cache": "true" },
          });
          return { member: m, payload: unwrapPayload<any>(res) || {} };
        }),
      ),
    ]);
    const onboardingResults = { status: "fulfilled" as const, value: onboardingResArr };

    const newJoiners: TeamOnboardingItem[] = [];
    if (onboardingResults.status === "fulfilled") {
      for (const item of onboardingResults.value) {
        if (item.status === "fulfilled") {
          const { member, payload } = item.value;
          newJoiners.push({
            employeeId: member.id,
            name: member.name,
            designation: member.designation,
            department: member.department,
            joiningDate: member.joiningDate || "",
            status: String(payload.status ?? (payload.completed ? "completed" : "in_progress")),
            completionPercentage: toSafeNumber(payload.completion_percentage ?? payload.progress),
          });
        } else {
          // If onboarding-status fails for one member, skip silently or keep joiner info
        }
      }
    }
    if (newJoiners.length === 0 && recentMembers.length > 0) {
      for (const m of recentMembers) {
        newJoiners.push({
          employeeId: m.id,
          name: m.name,
          designation: m.designation,
          department: m.department,
          joiningDate: m.joiningDate || "",
          status: "recent_joiner",
          completionPercentage: null,
        });
      }
    }

    const activeExits: TeamExitItem[] = [];
    if (exitsRes && exitsRes.status === "fulfilled") {
      const list = extractArray(exitsRes.value, ["exits"]);
      for (const e of list) {
        if (!belongsToAuthorizedTeam(e, scope)) continue;
        // Strict RBAC stripping: never carry HR FnF / compensation fields into Manager state
        activeExits.push({
          id: String(e.id ?? ""),
          employeeId: String(e.employee_id ?? ""),
          employeeName: String(e.employee_name ?? e.employee ?? "Employee"),
          department: String(e.department ?? "Team"),
          resignationDate: String(e.resignation_date ?? e.resign_date ?? ""),
          lastWorkingDay: String(e.last_working_day ?? e.lastWorkingDay ?? ""),
          stage: String(e.stage ?? e.status ?? "under_review"),
          managerApprovalStatus: String(
            e.manager_approval_status ?? e.managerApprovalStatus ?? "pending",
          ).toLowerCase(),
          ktCompleted: Boolean(e.knowledge_transfer_completed ?? e.kt_completed ?? false),
        });
      }
    }

    return {
      newJoiners,
      activeExits,
      pendingExitApprovalsCount: activeExits.filter(
        (e) => e.managerApprovalStatus === "pending",
      ).length,
    };
  },

  async completeKnowledgeTransfer(exitId: string): Promise<void> {
    await api.patch(`/exits/${exitId}/knowledge-transfer-complete`, {});
  },

  async fetchCalendarEvents(scope: TeamScope): Promise<TeamCalendarEventItem[]> {
    const [eventsRes, holidaysRes, meetingsRes, birthdaysRes, anniversariesRes] =
      await Promise.allSettled([
        api.get<any>("/calendar/events", { headers: { "x-skip-cache": "true" } }),
        api.get<any>("/calendar/holidays", { headers: { "x-skip-cache": "true" } }),
        api.get<any>("/calendar/meetings", { headers: { "x-skip-cache": "true" } }),
        api.get<any>("/calendar/birthdays", { headers: { "x-skip-cache": "true" } }),
        api.get<any>("/calendar/anniversaries", { headers: { "x-skip-cache": "true" } }),
      ]);

    const events: TeamCalendarEventItem[] = [];

    if (holidaysRes.status === "fulfilled") {
      for (const h of extractArray(holidaysRes.value, ["holidays"])) {
        events.push({
          id: String(h.id ?? `hol-${events.length}`),
          title: String(h.holiday_name ?? h.name ?? "Holiday"),
          date: String(h.holiday_date ?? h.date ?? ""),
          category: "holiday",
          subtitle: String(h.holiday_type ?? h.type ?? "Public Holiday"),
        });
      }
    }

    if (meetingsRes.status === "fulfilled") {
      for (const m of extractArray(meetingsRes.value, ["meetings"])) {
        events.push({
          id: String(m.id ?? `mtg-${events.length}`),
          title: String(m.title ?? m.subject ?? "Team Meeting"),
          date: String(m.date ?? m.start_time ?? ""),
          category: "meeting",
          subtitle: String(m.organizer ?? m.location ?? "Scheduled meeting"),
        });
      }
    }

    if (birthdaysRes.status === "fulfilled") {
      for (const b of extractArray(birthdaysRes.value, ["birthdays"])) {
        if (!belongsToAuthorizedTeam(b, scope)) continue;
        events.push({
          id: String(b.id ?? `bday-${events.length}`),
          title: `${String(b.employee_name ?? b.name ?? "Team Member")}'s Birthday`,
          date: String(b.date ?? b.birthday_date ?? ""),
          category: "birthday",
          subtitle: String(b.department ?? "Team Celebration"),
        });
      }
    }

    if (anniversariesRes.status === "fulfilled") {
      for (const a of extractArray(anniversariesRes.value, ["anniversaries"])) {
        if (!belongsToAuthorizedTeam(a, scope)) continue;
        events.push({
          id: String(a.id ?? `ann-${events.length}`),
          title: `${String(a.employee_name ?? a.name ?? "Team Member")} Work Anniversary`,
          date: String(a.date ?? a.anniversary_date ?? ""),
          category: "anniversary",
          subtitle: a.years ? `${a.years} years` : "Work milestone",
        });
      }
    }

    if (eventsRes.status === "fulfilled") {
      for (const ev of extractArray(eventsRes.value, ["events"])) {
        events.push({
          id: String(ev.id ?? `ev-${events.length}`),
          title: String(ev.title ?? ev.name ?? "Event"),
          date: String(ev.date ?? ev.start_date ?? ""),
          category: "event",
          subtitle: String(ev.description ?? ev.type ?? "Scheduled event"),
        });
      }
    }

    return events
      .filter((e) => e.date)
      .sort((a, b) => a.date.localeCompare(b.date));
  },

  async fetchNotifications(): Promise<ManagerNotificationItem[]> {
    const res = await api.get<any>("/notifications?limit=15", {
      headers: { "x-skip-cache": "true" },
    });
    const list = extractArray(res, ["notifications"]);
    return list.map((n: any, idx: number) => ({
      id: String(n.id ?? `notif-${idx}`),
      title: String(n.title ?? "Notification"),
      body: String(n.body ?? n.message ?? ""),
      category: String(n.category ?? "general"),
      priority: String(n.priority ?? "normal").toLowerCase(),
      read: Boolean(n.is_read ?? n.read ?? false),
      createdAt: String(n.created_at ?? n.createdAt ?? ""),
    }));
  },

  async markNotificationRead(id: string): Promise<void> {
    await api.post(`/notifications/${id}/read`, {});
  },

  async archiveNotification(id: string): Promise<void> {
    await api.post(`/notifications/${id}/archive`, {});
  },

  async fetchRecentActivity(
    scope: TeamScope,
    options?: { role?: string | null },
  ): Promise<TeamActivityItem[]> {
    const allowGlobalActivity = canAccessHrAdminEndpoints(options?.role);
    const globalPromise: Promise<PromiseSettledResult<any> | null> = allowGlobalActivity
      ? Promise.allSettled([
          api.get<any>("/global-notifications/activity", { headers: { "x-skip-cache": "true" } }),
        ]).then((r) => r[0])
      : Promise.resolve(null);

    const [globalRes, profileResults] = await Promise.all([
      globalPromise,
      Promise.allSettled([
        api.get<any>("/profile/activity", { headers: { "x-skip-cache": "true" } }),
      ]),
    ]);
    const [profileRes] = profileResults;

    if ((!globalRes || globalRes.status === "rejected") && profileRes.status === "rejected") {
      return [];
    }

    const rawGlobal =
      globalRes && globalRes.status === "fulfilled"
        ? extractArray(globalRes.value, ["activities", "logs"])
        : [];
    const rawProfile =
      profileRes.status === "fulfilled" ? extractArray(profileRes.value, ["activities", "logs"]) : [];

    const combined = [...rawGlobal, ...rawProfile].filter((item) => {
      if (scope.memberIds.size === 0) return true;
      return belongsToAuthorizedTeam(item, scope) || Boolean(item.is_manager_action);
    });

    return combined.slice(0, 15).map((item: any, idx: number) => ({
      id: String(item.id ?? `act-${idx}`),
      actor: String(item.actor_name ?? item.employee_name ?? item.user_name ?? "Team Member"),
      action: String(item.action ?? item.event ?? item.title ?? "Updated record"),
      target: String(item.target ?? item.module ?? item.category ?? ""),
      timestamp: String(item.created_at ?? item.timestamp ?? ""),
      category: String(item.category ?? "general"),
    }));
  },
};
