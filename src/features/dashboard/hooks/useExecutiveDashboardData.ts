import { useState, useCallback, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiInstance } from "@/api";
import { documentsApi } from "@/features/documents/api/documentsApi";
import { expensesApi } from "@/services/expensesApi";
import { approveLeave, getPendingApprovals, rejectLeave } from "@/services/leavesApi";
import { attendanceApi } from "@/services/attendanceApi";
import { formatRelativeTime } from "@/lib/notification-utils";
import type { ApprovalItem, CalendarEvent } from "../types/executiveDashboardTypes";

export type ApprovalTab =
  | "Leave"
  | "Attendance"
  | "Recruitment"
  | "Onboarding"
  | "Exit"
  | "Assets"
  | "Documents"
  | "Expenses";

export interface PayrollStatusItem {
  label: string;
  value: string | number;
  color: string;
  bg: string;
}

export interface MonthlyPayrollPoint {
  month: string;
  cost: number;
}

export interface PayrollOverviewData {
  totalCostFormatted: string;
  payrollStatus: PayrollStatusItem[];
  monthlySalaryCostChart: MonthlyPayrollPoint[];
}

export interface DepartmentDistributionItem {
  name: string;
  count: number;
  percentage: number;
  color: string;
}

export interface JobBarItem {
  label: string;
  count: number;
  fullLabel: string;
}

export interface ExecutiveKpiDetails {
  headcount: {
    value: number;
    change: string | null;
    changeType: "up" | "down" | "neutral";
    trend: Array<{ date: string; value: number }>;
    hasTrend: boolean;
    link: string;
  };
  openings: {
    value: number;
    change: string | null;
    changeType: "up" | "down" | "neutral";
    bars: JobBarItem[];
    hasBars: boolean;
    link: string;
  };
  departments: {
    value: number;
    distribution: DepartmentDistributionItem[];
    hasDistribution: boolean;
    link: string;
  };
  payroll: {
    valueFormatted: string;
    rawValue: number;
    history: MonthlyPayrollPoint[];
    hasHistory: boolean;
    statusCounts: { processed: number; pending: number; paid: number };
    link: string;
  };
  assets: {
    value: number;
    assignedCount: number;
    availableCount: number;
    repairCount: number;
    assignedPercent: number;
    availablePercent: number;
    hasStatusData: boolean;
    link: string;
  };
  exits: {
    value: number;
    statusCounts: { pending: number; inProgress: number; completed: number };
    timeline: Array<{ date: string; count: number }>;
    hasTimeline: boolean;
    link: string;
  };
}

export interface DashboardLiveData {
  loading: boolean;
  error: string | null;
  totalEmployees: number;
  totalDepartments: number;
  totalJobs: number;
  totalAssets: number;
  totalExits: number;
  totalPayrollCost: number;
  kpiDetails: ExecutiveKpiDetails;
  kpiCards: Array<{
    id: string;
    label: string;
    value: string | number;
    change: string;
    changeType: "up" | "down" | "neutral";
    accent: string;
    bgAccent: string;
    spark: Array<{ v: number }>;
    link: string;
  }>;
  deptPerformance: Array<{
    name: string;
    headcount: number;
    attendance: number;
    productivity: number;
    openPositions: number;
    color: string;
    bgColor: string;
  }>;
  activityFeed: Array<{
    id: string;
    type: "employee" | "candidate" | "leave" | "asset" | "exit" | "payroll" | "document" | "alert";
    icon: string;
    text: string;
    user: string;
    time: string;
    color: string;
  }>;
  activeJobsList: Array<{
    id: string;
    title: string;
    dept: string;
    applicants: number;
    status: string;
    posted: string;
  }>;
  payrollOverview: PayrollOverviewData;
  approvals: Record<ApprovalTab, ApprovalItem[]>;
  processingApprovalId: string | null;
  handleApprovalDecision: (
    tab: ApprovalTab,
    item: ApprovalItem,
    decision: "approved" | "rejected",
  ) => Promise<void>;
  recruitment: {
    pipeline: Array<{ stage: string; count: number }>;
    interviewsToday: Array<{ id: string; candidate: string; role: string; type: string; time: string }>;
  };
  attendanceAnalytics: {
    weekly: Array<{ day: string; present: number; late: number }>;
    byDepartment: Array<{ name: string; value: number }>;
  };
  assetStats: Array<{ label: string; value: number; icon: string }>;
  onboardingStages: Array<{ label: string; count: number }>;
  exitStages: Array<{ label: string; count: number; icon: string }>;
  documentsOverview: {
    missing: number;
    pending: number;
    expiring: number;
    total: number;
    recent: Array<{ id: string; name: string; uploadDate: string; status: string }>;
  };
  aiCommandCenter: {
    metrics: Array<{ label: string; value: string | number; change?: string }>;
    recent: Array<{ action: string; detail: string; time: string }>;
  };
  executiveAnalytics: {
    headcountGrowth: Array<{ month: string; headcount: number }>;
    attritionRate: Array<{ month: string; rate: number }>;
    genderDiversity: Array<{ name: string; value: number }>;
    salaryDistribution: Array<{ band: string; employees: number }>;
    deptDistribution: Array<{ dept: string; employees: number }>;
  };
  calendarEvents: CalendarEvent[];
  companyScores: Array<{ label: string; value: number; max: number; description: string }>;
  refetch: () => void;
}

export function formatIndianCurrency(amount: number): string {
  if (amount == null || isNaN(amount) || amount === 0) return "₹0";
  if (Math.abs(amount) >= 10000000) {
    const cr = amount / 10000000;
    return `₹${cr % 1 === 0 ? cr.toFixed(0) : cr.toFixed(2)} Cr`;
  }
  if (Math.abs(amount) >= 100000) {
    const lk = amount / 100000;
    return `₹${lk % 1 === 0 ? lk.toFixed(0) : lk.toFixed(2)} L`;
  }
  return `₹${Math.round(amount).toLocaleString("en-IN")}`;
}

const DEPT_CHART_COLORS = [
  "#8b5cf6",
  "#3b82f6",
  "#10b981",
  "#f59e0b",
  "#06b6d4",
  "#ec4899",
  "#6366f1",
  "#14b8a6",
];

function unwrapArray(res: PromiseSettledResult<any>): any[] {
  if (res.status !== "fulfilled") return [];
  const raw = res.value?.data?.data ?? res.value?.data ?? res.value;
  if (Array.isArray(raw)) return raw;
  if (Array.isArray(raw?.items)) return raw.items;
  if (Array.isArray(raw?.data)) return raw.data;
  if (Array.isArray(raw?.results)) return raw.results;
  return [];
}

function unwrapObject(res: PromiseSettledResult<any>): Record<string, any> {
  if (res.status !== "fulfilled") return {};
  const raw = res.value?.data?.data ?? res.value?.data ?? res.value;
  return raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, any>) : {};
}

function mapCalendarType(rawType: unknown): CalendarEvent["type"] {
  const t = String(rawType ?? "").toLowerCase();
  if (t.includes("holiday")) return "holiday";
  if (t.includes("birthday")) return "birthday";
  if (t.includes("interview")) return "interview";
  if (t.includes("payroll") || t.includes("deadline")) return "payroll";
  if (t.includes("meeting")) return "meeting";
  return "event";
}

async function fetchExecutiveDashboardBundle() {
  const [
    deptsRes,
    hierRes,
    employeesRes,
    jobsRes,
    assetsRes,
    exitsRes,
    internalRes,
    payrollStructuresRes,
    payrollDashboardRes,
    pendingLeavesRes,
    regularizationRes,
    candidatesRes,
    interviewsRes,
    onboardingRes,
    pendingDocsRes,
    docSummaryRes,
    expiringDocsRes,
    expensesRes,
    weeklyAttendanceRes,
    attendanceAnalyticsRes,
    recruitmentDashRes,
    calendarDashRes,
    holidaysRes,
    auditLogsRes,
    analyticsDashRes,
    attritionRes,
    workforceAnalyticsRes,
    aiDashRes,
    complianceDashRes,
    healthDashRes,
  ] = await Promise.allSettled([
    apiInstance.get("/departments", { params: { limit: 100 } }),
    apiInstance.get("/hierarchy"),
    apiInstance.get("/employees", { params: { limit: 100 } }),
    apiInstance.get("/jobs", { params: { limit: 100 } }),
    apiInstance.get("/assets", { params: { limit: 100 } }),
    apiInstance.get("/exits", { params: { limit: 100 } }),
    apiInstance.get("/internal/dashboard"),
    apiInstance.get("/payroll/salary-structures"),
    apiInstance.get("/payroll/dashboard"),
    getPendingApprovals(),
    apiInstance.get("/attendance/regularization"),
    apiInstance.get("/recruitment/candidates", { params: { limit: 100 } }),
    apiInstance.get("/interviews", { params: { limit: 50 } }),
    apiInstance.get("/admin/employee-onboarding"),
    documentsApi.getEmployeeDocuments({ status: "PENDING", limit: 10, sort_by: "created_at", order: "desc" }),
    documentsApi.getDocumentSummary(),
    documentsApi.getExpiringDocuments(),
    expensesApi.getExpenses(),
    attendanceApi.getWeeklyAttendance(),
    attendanceApi.getAttendanceAnalytics(),
    apiInstance.get("/recruitment/dashboard"),
    apiInstance.get("/calendar/dashboard"),
    apiInstance.get("/calendar/holidays"),
    apiInstance.get("/settings/audit-logs", { params: { limit: 10 } }),
    apiInstance.get("/analytics/dashboard"),
    apiInstance.get("/analytics/attrition"),
    apiInstance.get("/analytics/workforce"),
    apiInstance.get("/ai/dashboard"),
    apiInstance.get("/ai/compliance/dashboard"),
    apiInstance.get("/ai/employee-health/dashboard"),
  ]);

  // Surface critical error only if all primary data endpoints failed
  const coreResults = [deptsRes, employeesRes, jobsRes, assetsRes, exitsRes, payrollDashboardRes];
  const allCoreRejected = coreResults.every((r) => r.status === "rejected");
  if (allCoreRejected) {
    const firstErr = coreResults[0].status === "rejected" ? coreResults[0].reason : null;
    throw new Error(firstErr?.message || "Failed to load executive dashboard data");
  }

  // 1. Departments & Distribution
  const deptsList = unwrapArray(deptsRes);
  const totalDepartments = deptsList.length;
  let sumHeadcount = 0;
  deptsList.forEach((d: any) => {
    const count = Number(d.employee_count ?? d.currentEmployeeCount ?? 0);
    if (count > 0) sumHeadcount += count;
  });

  const deptDistribution: DepartmentDistributionItem[] = [];
  deptsList.forEach((d: any, idx: number) => {
    const count = Number(d.employee_count ?? d.currentEmployeeCount ?? 0);
    if (count > 0) {
      deptDistribution.push({
        name: d.department_name ?? d.name ?? `Dept #${idx + 1}`,
        count,
        percentage: sumHeadcount > 0 ? Math.round((count / sumHeadcount) * 100) : 0,
        color: DEPT_CHART_COLORS[idx % DEPT_CHART_COLORS.length],
      });
    }
  });

  // 2. Employees & Headcount Trend
  const hierData = unwrapObject(hierRes);
  const employeesList = unwrapArray(employeesRes);
  const hierRawArr = unwrapArray(hierRes);
  const totalEmployeesFromApi =
    hierRawArr.length > 0
      ? hierRawArr.length
      : Number(
          hierData.total_nodes ??
            (Array.isArray(hierData.nodes) ? hierData.nodes.length : 0) ??
            0,
        ) ||
        employeesList.length ||
        sumHeadcount;

  const rawHistory = hierData.history ?? hierData.monthly_trend ?? hierData.trend ?? [];
  const headcountTrend: Array<{ date: string; value: number }> = Array.isArray(rawHistory)
    ? rawHistory
        .map((item: any) => ({
          date: String(item.month ?? item.date ?? item.period ?? ""),
          value: Number(item.headcount ?? item.count ?? item.value ?? 0),
        }))
        .filter((pt) => Boolean(pt.date))
    : [];

  let headcountChange: string | null = null;
  let headcountChangeType: "up" | "down" | "neutral" = "neutral";
  const rawChange = hierData.growth_mom ?? hierData.change_percentage ?? hierData.change;
  if (rawChange != null && rawChange !== "") {
    const num = Number(rawChange);
    if (!isNaN(num)) {
      headcountChange = `${num >= 0 ? "+" : ""}${num}%`;
      headcountChangeType = num > 0 ? "up" : num < 0 ? "down" : "neutral";
    } else {
      headcountChange = String(rawChange);
    }
  }

  // 3. Jobs / Active Openings
  const jobsList = unwrapArray(jobsRes);
  const openJobs = jobsList.filter((j: any) => {
    const st = String(j.status ?? "").toLowerCase();
    return !st || st === "open" || st === "active" || st === "published";
  });
  const totalJobs = openJobs.length > 0 ? openJobs.length : jobsList.length;

  const deptJobMap = new Map<string, number>();
  (openJobs.length > 0 ? openJobs : jobsList).forEach((j: any) => {
    const dept = String(j.department ?? j.department_name ?? "General").trim();
    deptJobMap.set(dept, (deptJobMap.get(dept) || 0) + 1);
  });

  const jobsBars: JobBarItem[] = Array.from(deptJobMap.entries())
    .slice(0, 6)
    .map(([fullLabel, count]) => ({
      label: fullLabel.length > 8 ? `${fullLabel.slice(0, 7)}…` : fullLabel,
      fullLabel,
      count,
    }));

  const activeJobsList = (openJobs.length > 0 ? openJobs : jobsList).slice(0, 5).map((j: any) => ({
    id: String(j.id ?? ""),
    title: String(j.title ?? j.job_title ?? "Job Opening"),
    dept: String(j.department ?? j.department_name ?? "General"),
    applicants: Number(j.applicant_count ?? j.applications_count ?? 0),
    status: String(j.status ?? "OPEN"),
    posted: j.created_at ? formatRelativeTime(String(j.created_at)) : "Active",
  }));

  const deptPerformance = deptsList.slice(0, 6).map((d: any, idx: number) => {
    const deptName = String(d.department_name ?? d.name ?? `Dept #${idx + 1}`);
    return {
      name: deptName,
      headcount: Number(d.employee_count ?? d.currentEmployeeCount ?? 0),
      attendance: Number(d.attendance_rate ?? d.attendance ?? 0),
      productivity: Number(d.productivity_rate ?? d.productivity ?? 0),
      openPositions: Number(d.open_positions ?? deptJobMap.get(deptName) ?? 0),
      color: DEPT_CHART_COLORS[idx % DEPT_CHART_COLORS.length],
      bgColor: "bg-slate-800/40",
    };
  });

  // 4. Assets Tracked
  const assetsList = unwrapArray(assetsRes);
  const totalAssets = assetsList.length;
  let assigned = 0;
  let available = 0;
  let repair = 0;
  let pendingReturn = 0;
  let warrantyAlerts = 0;
  const nowMs = Date.now();

  assetsList.forEach((a: any) => {
    const st = String(a.status ?? "").toLowerCase().trim();
    if (st === "pending_return" || st === "pending-return" || st === "return_requested") {
      pendingReturn++;
    } else if (st === "assigned" || st === "in_use" || a.assigned_to || a.assignedTo) {
      assigned++;
    } else if (st === "available" || st === "in_stock" || st === "unassigned") {
      available++;
    } else if (st === "under-repair" || st === "under_repair" || st === "repair" || st === "maintenance") {
      repair++;
    }
    const warRaw = a.warranty_expiry ?? a.warrantyExpiry;
    if (warRaw) {
      const diffDays = (new Date(warRaw).getTime() - nowMs) / (1000 * 60 * 60 * 24);
      if (diffDays <= 30) warrantyAlerts++;
    }
  });

  const assignedPercent = totalAssets > 0 ? Math.round((assigned / totalAssets) * 100) : 0;
  const availablePercent = totalAssets > 0 ? Math.round((available / totalAssets) * 100) : 0;
  const assetStats = [
    { label: "Total Assets", value: totalAssets, icon: "Package" },
    { label: "Assigned", value: assigned, icon: "UserCheck" },
    { label: "Available", value: available, icon: "CheckCircle2" },
    { label: "Under Repair", value: repair, icon: "Wrench" },
    { label: "Pending Return", value: pendingReturn, icon: "Clock" },
    { label: "Warranty Alerts", value: warrantyAlerts, icon: "AlertTriangle" },
  ];

  // 5. Exits & Offboarding
  const exitsList = unwrapArray(exitsRes);
  const totalExits = exitsList.length;
  let exitPending = 0;
  let exitInProgress = 0;
  let exitCompleted = 0;
  let exitNotice = 0;
  let exitInterview = 0;
  let exitAssetHandover = 0;
  let exitFnf = 0;
  const timelineMap = new Map<string, number>();

  exitsList.forEach((x: any) => {
    const st = String(x.status ?? x.stage ?? "").toUpperCase().trim();
    if (st === "PENDING" || st === "INITIATED" || st === "NEW" || st === "NOTICE_PERIOD") {
      exitPending++;
      exitNotice++;
    } else if (st === "EXIT_INTERVIEW") {
      exitInProgress++;
      exitInterview++;
    } else if (st === "ASSET_HANDOVER" || st === "CLEARANCE") {
      exitInProgress++;
      exitAssetHandover++;
    } else if (st === "FNF" || st === "SETTLEMENT") {
      exitInProgress++;
      exitFnf++;
    } else if (st === "IN_PROGRESS" || st === "PROCESSING") {
      exitInProgress++;
      exitNotice++;
    } else if (st === "COMPLETED" || st === "APPROVED" || st === "SETTLED" || st === "CLOSED") {
      exitCompleted++;
    } else {
      exitPending++;
      exitNotice++;
    }

    const rawDate = x.exit_date ?? x.created_at ?? x.resignation_date;
    if (rawDate) {
      const dateStr = String(rawDate).split("T")[0];
      const monthLabel = new Date(dateStr).toLocaleDateString("en-US", { month: "short" });
      if (monthLabel && monthLabel !== "Invalid Date") {
        timelineMap.set(monthLabel, (timelineMap.get(monthLabel) || 0) + 1);
      }
    }
  });

  const exitTimeline =
    timelineMap.size > 1
      ? Array.from(timelineMap.entries()).map(([date, count]) => ({ date, count }))
      : [];

  const exitStages = [
    { label: "Notice Period", count: exitNotice, icon: "Clock" },
    { label: "Exit Interview", count: exitInterview, icon: "MessageSquare" },
    { label: "Asset Handover", count: exitAssetHandover, icon: "Package" },
    { label: "FnF Settlement", count: exitFnf, icon: "CreditCard" },
    { label: "Completed", count: exitCompleted, icon: "CheckCircle2" },
  ];

  // 6. Activity Feed (Audit logs + Internal announcements/news)
  const auditItems = unwrapArray(auditLogsRes);
  const internalData = unwrapObject(internalRes);
  const activityFeed: DashboardLiveData["activityFeed"] = [];

  auditItems.slice(0, 6).forEach((log: any, idx: number) => {
    const action = String(log.action ?? log.event ?? "System update");
    const actor = String(log.actor_name ?? log.actor_email ?? log.performed_by ?? "System");
    const details = String(log.details ?? log.description ?? log.resource ?? "");
    activityFeed.push({
      id: String(log.id ?? `audit_${idx}`),
      type: action.toLowerCase().includes("payroll")
        ? "payroll"
        : action.toLowerCase().includes("asset")
          ? "asset"
          : action.toLowerCase().includes("doc")
            ? "document"
            : "employee",
      icon: action.toLowerCase().includes("payroll")
        ? "CreditCard"
        : action.toLowerCase().includes("asset")
          ? "Package"
          : action.toLowerCase().includes("doc")
            ? "FileCheck"
            : "UserPlus",
      text: details ? `${action} — ${details}` : action,
      user: actor,
      time: log.created_at || log.timestamp ? formatRelativeTime(String(log.created_at ?? log.timestamp)) : "Recently",
      color: "text-primary bg-primary/10",
    });
  });

  const announcements = Array.isArray(internalData.pinned_announcements ?? internalData.recent_announcements)
    ? (internalData.pinned_announcements ?? internalData.recent_announcements)
    : [];
  if (activityFeed.length === 0) {
    announcements.slice(0, 4).forEach((a: any, idx: number) => {
      activityFeed.push({
        id: String(a.id ?? `ann_${idx}`),
        type: "alert",
        icon: "FileText",
        text: String(a.title ?? "Announcement"),
        user: String(a.author_name ?? "HR Team"),
        time: a.created_at ? formatRelativeTime(String(a.created_at)) : "Recently",
        color: "text-amber-500 bg-amber-500/10",
      });
    });
  }

  // 7. Payroll Overview
  const structItems = unwrapArray(payrollStructuresRes);
  const calculatedGrossSum = structItems.reduce(
    (acc: number, item: any) =>
      acc + Number(item.gross_salary ?? item.base_salary ?? item.annual_ctc ?? 0),
    0,
  );
  const payrollDash = unwrapObject(payrollDashboardRes);
  const summaryData = (payrollDash.summary && typeof payrollDash.summary === "object"
    ? payrollDash.summary
    : payrollDash) as Record<string, any>;
  const rawRecentRuns: any[] = Array.isArray(payrollDash.recentRuns ?? payrollDash.recent_runs)
    ? (payrollDash.recentRuns ?? payrollDash.recent_runs)
    : [];

  const totalPayrollCost = Number(summaryData.total_gross ?? calculatedGrossSum ?? 0);
  const processedCount = Number(summaryData.processed_count ?? 0);
  const paidCount = Number(summaryData.paid_count ?? 0);
  const pendingCount = Number(summaryData.pending_count ?? 0);

  const payrollHistory: MonthlyPayrollPoint[] = rawRecentRuns
    .map((run: any): MonthlyPayrollPoint | null => {
      const month =
        run.periodName ??
        run.period_name ??
        (run.runDate ? new Date(run.runDate).toLocaleDateString("en-US", { month: "short" }) : "");
      const cost = Number(run.grossPayroll ?? run.gross_payroll ?? 0);
      return month && cost > 0 ? { month: String(month), cost: Number((cost / 100000).toFixed(2)) } : null;
    })
    .filter((pt): pt is MonthlyPayrollPoint => pt !== null);

  const payrollOverview: PayrollOverviewData = {
    totalCostFormatted: formatIndianCurrency(totalPayrollCost),
    payrollStatus: [
      { label: "Processed", value: processedCount, color: "text-emerald-500", bg: "bg-emerald-500/10" },
      { label: "Pending Approval", value: pendingCount, color: "text-amber-500", bg: "bg-amber-500/10" },
      { label: "Disbursed / Paid", value: paidCount, color: "text-blue-500", bg: "bg-blue-500/10" },
    ],
    monthlySalaryCostChart: payrollHistory,
  };

  // 8. Recruitment Funnel & Interviews Today
  const recDash = unwrapObject(recruitmentDashRes);
  const candidatesList = unwrapArray(candidatesRes);
  const interviewsList = unwrapArray(interviewsRes);
  const rawFunnel = Array.isArray(recDash.funnel ?? recDash.pipeline) ? (recDash.funnel ?? recDash.pipeline) : [];
  let pipeline: Array<{ stage: string; count: number }> = rawFunnel.map((s: any) => ({
    stage: String(s.stage ?? s.name ?? "Stage"),
    count: Number(s.count ?? s.value ?? 0),
  }));

  if (pipeline.length === 0 && candidatesList.length > 0) {
    const counts = { Applied: 0, Screened: 0, Interview: 0, Offered: 0, Hired: 0 };
    candidatesList.forEach((c: any) => {
      const st = String(c.stage ?? c.status ?? "applied").toLowerCase();
      if (st.includes("hired")) counts.Hired++;
      else if (st.includes("offer")) counts.Offered++;
      else if (st.includes("interview")) counts.Interview++;
      else if (st.includes("screen")) counts.Screened++;
      else counts.Applied++;
    });
    pipeline = Object.entries(counts).map(([stage, count]) => ({ stage, count }));
  }

  const todayIso = new Date().toISOString().split("T")[0];
  const interviewsToday = interviewsList
    .filter((iv: any) => {
      const dt = String(iv.scheduled_at ?? iv.scheduledAt ?? iv.date ?? "");
      return !dt || dt.startsWith(todayIso);
    })
    .slice(0, 5)
    .map((iv: any, idx: number) => {
      const dt = iv.scheduled_at ?? iv.scheduledAt ?? iv.date;
      const timeStr = dt
        ? new Date(dt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })
        : String(iv.time ?? "Scheduled");
      return {
        id: String(iv.id ?? `iv_${idx}`),
        candidate: String(iv.candidate_name ?? iv.candidateName ?? "Candidate"),
        role: String(iv.job_title ?? iv.jobTitle ?? iv.role ?? "Open Role"),
        type: String(iv.round_name ?? iv.type ?? "Interview"),
        time: timeStr,
      };
    });

  // 9. Attendance Analytics
  const weeklyRaw =
    weeklyAttendanceRes.status === "fulfilled" && Array.isArray(weeklyAttendanceRes.value?.weekly)
      ? weeklyAttendanceRes.value.weekly
      : [];
  const weeklyAttendance = weeklyRaw.map((item) => ({
    day: String(item.day || item.date || ""),
    present: Number(item.present ?? 0),
    late: Number(item.late ?? 0),
  }));
  const attAnalyticsObj =
    attendanceAnalyticsRes.status === "fulfilled" ? attendanceAnalyticsRes.value : null;
  const byDepartmentAttendance = deptPerformance
    .filter((d) => d.attendance > 0)
    .map((d) => ({ name: d.name, value: d.attendance }));
  if (byDepartmentAttendance.length === 0 && attAnalyticsObj && attAnalyticsObj.attendanceRate > 0) {
    byDepartmentAttendance.push({ name: "Company Avg", value: Math.round(attAnalyticsObj.attendanceRate) });
  }

  // 10. Onboarding Stages
  const onboardingList = unwrapArray(onboardingRes);
  const onboardingCounts = {
    "Pre-boarding": 0,
    "Docs Verification": 0,
    "IT & Asset Setup": 0,
    "Team Induction": 0,
    Completed: 0,
  };
  onboardingList.forEach((ob: any) => {
    const st = String(ob.status ?? ob.stage ?? "").toLowerCase();
    if (st.includes("complet") || ob.completed === true) onboardingCounts.Completed++;
    else if (st.includes("induct")) onboardingCounts["Team Induction"]++;
    else if (st.includes("asset") || st.includes("it")) onboardingCounts["IT & Asset Setup"]++;
    else if (st.includes("doc") || st.includes("verif")) onboardingCounts["Docs Verification"]++;
    else onboardingCounts["Pre-boarding"]++;
  });
  const onboardingStages = Object.entries(onboardingCounts).map(([label, count]) => ({ label, count }));

  // 11. Documents Center
  const docSummary =
    docSummaryRes.status === "fulfilled"
      ? docSummaryRes.value
      : { total: 0, verified: 0, pending: 0, rejected: 0, expiring: 0, expired: 0 };
  const expiringList = expiringDocsRes.status === "fulfilled" ? expiringDocsRes.value : [];
  const pendingDocsList = pendingDocsRes.status === "fulfilled" ? (pendingDocsRes.value.data ?? []) : [];
  const documentsOverview = {
    missing: docSummary.rejected,
    pending: docSummary.pending,
    expiring: docSummary.expiring || expiringList.length,
    total: docSummary.total,
    recent: pendingDocsList.slice(0, 4).map((d) => ({
      id: String(d.id),
      name: String(d.title || d.file_name || d.name || "Document"),
      uploadDate: d.created_at ? String(d.created_at).split("T")[0] : "Recent",
      status: String(d.status || "Pending"),
    })),
  };

  // 12. Approvals Hub (Real pending requests across modules)
  const pendingLeaves = pendingLeavesRes.status === "fulfilled" ? pendingLeavesRes.value : [];
  const regularizationList = unwrapArray(regularizationRes);
  const expensesList =
    expensesRes.status === "fulfilled" ? expensesRes.value.items : [];

  const approvals: Record<ApprovalTab, ApprovalItem[]> = {
    Leave: pendingLeaves.map((lv: any) => ({
      id: String(lv.id),
      name: String(lv.employee_name ?? lv.employeeName ?? "Employee"),
      department: String(lv.department ?? "General"),
      type: String(lv.leave_type ?? lv.leaveType ?? "Leave Request"),
      detail: `${lv.days ?? 1} Day(s) (${lv.start_date ?? ""} – ${lv.end_date ?? ""})`.trim(),
      requestedAt: lv.created_at ? formatRelativeTime(String(lv.created_at)) : "Pending",
      urgent: Boolean(lv.urgent),
    })),
    Attendance: regularizationList
      .filter((r: any) => String(r.status ?? "pending").toLowerCase() === "pending")
      .map((r: any, idx: number) => ({
        id: String(r.id ?? `att_${idx}`),
        name: String(r.employee_name ?? r.employeeName ?? "Employee"),
        department: String(r.department ?? "General"),
        type: String(r.type ?? "Regularization"),
        detail: String(r.reason ?? r.date ?? "Attendance adjustment"),
        requestedAt: r.created_at ? formatRelativeTime(String(r.created_at)) : "Pending",
      })),
    Recruitment: candidatesList
      .filter((c: any) => {
        const st = String(c.stage ?? c.status ?? "").toLowerCase();
        return st.includes("offer") || st.includes("approval");
      })
      .slice(0, 10)
      .map((c: any, idx: number) => ({
        id: String(c.id ?? `rec_${idx}`),
        name: String(c.full_name ?? c.name ?? "Candidate"),
        department: String(c.department ?? "Recruitment"),
        type: "Offer Review",
        detail: String(c.job_title ?? c.role ?? "Candidate stage pending"),
        requestedAt: c.created_at ? formatRelativeTime(String(c.created_at)) : "Pending",
      })),
    Onboarding: onboardingList
      .filter((ob: any) => String(ob.status ?? "").toLowerCase() !== "completed")
      .slice(0, 10)
      .map((ob: any, idx: number) => ({
        id: String(ob.id ?? ob.employee_id ?? `onb_${idx}`),
        name: String(ob.full_name ?? ob.employee_name ?? ob.name ?? "New Hire"),
        department: String(ob.department ?? "Onboarding"),
        type: String(ob.stage ?? "Onboarding Verification"),
        detail: String(ob.status ?? "In Progress"),
        requestedAt: ob.created_at ? formatRelativeTime(String(ob.created_at)) : "Active",
      })),
    Exit: exitsList
      .filter((x: any) => {
        const st = String(x.status ?? "").toUpperCase();
        return st === "PENDING" || st === "INITIATED" || st === "NEW";
      })
      .map((x: any) => ({
        id: String(x.id),
        name: String(x.employee_name ?? x.employeeName ?? "Employee"),
        department: String(x.department ?? "General"),
        type: "Exit Clearance",
        detail: x.last_working_day ? `LWD: ${String(x.last_working_day).split("T")[0]}` : "Pending review",
        requestedAt: x.created_at ? formatRelativeTime(String(x.created_at)) : "Pending",
      })),
    Assets: assetsList
      .filter((a: any) => {
        const st = String(a.status ?? "").toLowerCase();
        return st === "pending_return" || st === "pending-return" || st === "requested";
      })
      .map((a: any) => ({
        id: String(a.id),
        name: String(a.assigned_to_name ?? a.assignedTo ?? "Employee"),
        department: String(a.department ?? "IT Assets"),
        type: String(a.category ?? "Asset Request"),
        detail: String(a.name ?? a.asset_tag ?? "Asset"),
        requestedAt: a.updated_at ? formatRelativeTime(String(a.updated_at)) : "Pending",
      })),
    Documents: pendingDocsList.map((d) => ({
      id: String(d.id),
      name: String(d.employee_name ?? d.uploaded_by_name ?? "Employee"),
      department: String(d.category_group ?? "Documents"),
      type: String(d.document_type ?? d.category_name ?? "Document"),
      detail: String(d.title ?? d.file_name ?? "Verification Pending"),
      requestedAt: d.created_at ? formatRelativeTime(String(d.created_at)) : "Pending",
    })),
    Expenses: expensesList
      .filter((ex) => String(ex.status ?? "").toLowerCase() === "pending")
      .map((ex) => ({
        id: String(ex.id),
        name: String(ex.employee ?? "Employee"),
        department: String(ex.category ?? "Expenses"),
        type: String(ex.category ?? "Expense Claim"),
        detail: `${formatIndianCurrency(Number(ex.amount ?? 0))} · ${ex.description ?? ""}`.trim(),
        requestedAt: ex.submittedAt ? formatRelativeTime(String(ex.submittedAt)) : "Pending",
      })),
  };

  // 13. AI Command Center & Company Scores
  const aiDash = unwrapObject(aiDashRes);
  const complianceDash = unwrapObject(complianceDashRes);
  const healthDash = unwrapObject(healthDashRes);

  const aiMetrics: Array<{ label: string; value: string | number; change?: string }> = [
    { label: "Resumes Screened", value: Number(aiDash.resumes_screened ?? aiDash.screened_count ?? 0) },
    { label: "Policy Queries", value: Number(aiDash.policy_queries ?? aiDash.queries_count ?? 0) },
    { label: "Risk Alerts", value: Number(healthDash.high_risk_count ?? aiDash.risk_alerts ?? 0) },
    { label: "Hours Saved", value: `${Number(aiDash.hours_saved ?? 0)}h` },
  ];

  const aiRecentRaw = Array.isArray(aiDash.recent_activity ?? aiDash.activities)
    ? (aiDash.recent_activity ?? aiDash.activities)
    : [];
  const aiRecent = aiRecentRaw.slice(0, 4).map((r: any) => ({
    action: String(r.action ?? r.module ?? "AI Action"),
    detail: String(r.detail ?? r.summary ?? ""),
    time: r.timestamp ? formatRelativeTime(String(r.timestamp)) : "Recently",
  }));

  const analyticsDash = unwrapObject(analyticsDashRes);
  const attritionObj = unwrapObject(attritionRes);
  const workforceObj = unwrapObject(workforceAnalyticsRes);

  const rawAttritionList: any[] = Array.isArray(attritionObj.monthly ?? attritionObj.trend ?? attritionObj.items)
    ? (attritionObj.monthly ?? attritionObj.trend ?? attritionObj.items)
    : [];
  const attritionRate = rawAttritionList
    .map((item: any): { month: string; rate: number } => ({
      month: String(item.month ?? item.period ?? item.date ?? ""),
      rate: Number(item.rate ?? item.attrition_rate ?? item.value ?? 0),
    }))
    .filter((pt) => Boolean(pt.month));

  const rawGender = workforceObj.gender_diversity ?? analyticsDash.gender_diversity ?? [];
  const genderDiversity: Array<{ name: string; value: number }> = Array.isArray(rawGender)
    ? rawGender.map((g: any) => ({ name: String(g.name ?? g.gender ?? "Other"), value: Number(g.count ?? g.value ?? 0) }))
    : [];

  // Build salary distribution from real salary structures if available
  const salaryBuckets = { "0-6L": 0, "6-12L": 0, "12-20L": 0, "20L+": 0 };
  structItems.forEach((s: any) => {
    const annual = Number(s.annual_ctc ?? (Number(s.gross_salary ?? s.base_salary ?? 0) * 12));
    if (annual <= 0) return;
    if (annual < 600000) salaryBuckets["0-6L"]++;
    else if (annual < 1200000) salaryBuckets["6-12L"]++;
    else if (annual < 2000000) salaryBuckets["12-20L"]++;
    else salaryBuckets["20L+"]++;
  });
  const salaryDistribution = Object.values(salaryBuckets).some((v) => v > 0)
    ? Object.entries(salaryBuckets).map(([band, employees]) => ({ band, employees }))
    : [];

  const executiveAnalytics = {
    headcountGrowth: headcountTrend.map((pt) => ({ month: pt.date, headcount: pt.value })),
    attritionRate,
    genderDiversity,
    salaryDistribution,
    deptDistribution: deptDistribution.map((d) => ({ dept: d.name, employees: d.count })),
  };

  // 14. Company Calendar (Holidays + Calendar Dashboard Events)
  const calDash = unwrapObject(calendarDashRes);
  const holidaysList = unwrapArray(holidaysRes);
  const rawEvents = Array.isArray(calDash.events ?? calDash.upcoming ?? calDash.items)
    ? (calDash.events ?? calDash.upcoming ?? calDash.items)
    : [];
  const calendarEvents: CalendarEvent[] = [
    ...rawEvents.map((ev: any, idx: number) => ({
      id: String(ev.id ?? `ev_${idx}`),
      title: String(ev.title ?? ev.name ?? "Calendar Event"),
      date: String(ev.date ?? ev.start_date ?? todayIso),
      time: ev.time ? String(ev.time) : undefined,
      type: mapCalendarType(ev.type ?? ev.category),
    })),
    ...holidaysList.slice(0, 6).map((h: any, idx: number) => ({
      id: String(h.id ?? `hol_${idx}`),
      title: String(h.name ?? h.title ?? "Holiday"),
      date: String(h.date ?? todayIso),
      type: "holiday" as const,
    })),
  ]
    .filter((ev) => Boolean(ev.date))
    .slice(0, 8);

  const healthScore = Number(healthDash.wellness_score ?? healthDash.overall_score ?? analyticsDash.health_score ?? 0);
  const complianceScore = Number(complianceDash.compliance_score ?? complianceDash.overall_score ?? 0);
  const attendanceAvgScore = Math.round(Number(attAnalyticsObj?.attendanceRate ?? 0));
  const companyScores = [
    {
      label: "Workforce Health Index",
      value: healthScore,
      max: 100,
      description: healthScore > 0 ? "Derived from Employee Health analytics" : "No health index data yet",
    },
    {
      label: "Attendance Consistency",
      value: attendanceAvgScore,
      max: 100,
      description: attendanceAvgScore > 0 ? "Current attendance rate across active workforce" : "No attendance logs recorded yet",
    },
    {
      label: "Statutory Compliance Score",
      value: complianceScore,
      max: 100,
      description: complianceScore > 0 ? "Computed from Compliance Monitor checks" : "No compliance scans run yet",
    },
  ];

  return {
    totalEmployees: totalEmployeesFromApi,
    totalDepartments,
    totalJobs,
    totalAssets,
    totalExits,
    totalPayrollCost,
    headcountTrend,
    headcountChange,
    headcountChangeType,
    jobsBars,
    deptDistribution,
    payrollHistory,
    payrollStatusCounts: { processed: processedCount, pending: pendingCount, paid: paidCount },
    assetStatusCounts: { assigned, available, repair, assignedPercent, availablePercent },
    exitStatusCounts: { pending: exitPending, inProgress: exitInProgress, completed: exitCompleted },
    exitTimeline,
    deptPerformance,
    activityFeed,
    activeJobsList,
    payrollOverview,
    approvals,
    recruitment: { pipeline, interviewsToday },
    attendanceAnalytics: { weekly: weeklyAttendance, byDepartment: byDepartmentAttendance },
    assetStats,
    onboardingStages,
    exitStages,
    documentsOverview,
    aiCommandCenter: { metrics: aiMetrics, recent: aiRecent },
    executiveAnalytics,
    calendarEvents,
    companyScores,
  };
}

const EMPTY_APPROVALS: Record<ApprovalTab, ApprovalItem[]> = {
  Leave: [],
  Attendance: [],
  Recruitment: [],
  Onboarding: [],
  Exit: [],
  Assets: [],
  Documents: [],
  Expenses: [],
};

export function useExecutiveDashboardData(): DashboardLiveData {
  const queryClient = useQueryClient();
  const [processingApprovalId, setProcessingApprovalId] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ["executive-dashboard", "overview"],
    queryFn: fetchExecutiveDashboardBundle,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });

  const data = query.data;

  const refetch = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["executive-dashboard"] });
  }, [queryClient]);

  const handleApprovalDecision = useCallback(
    async (tab: ApprovalTab, item: ApprovalItem, decision: "approved" | "rejected") => {
      setProcessingApprovalId(item.id);
      try {
        if (tab === "Leave") {
          if (decision === "approved") await approveLeave(item.id);
          else await rejectLeave(item.id, "Rejected from dashboard");
        } else if (tab === "Documents") {
          if (decision === "approved") {
            await documentsApi.verifyDocument(item.id, "Verified from dashboard", item.detail, item.name);
          } else {
            await documentsApi.rejectDocument(item.id, "Rejected from dashboard", item.detail, item.name);
          }
        } else if (tab === "Expenses") {
          if (decision === "approved") await expensesApi.approveExpense(item.id);
          else await expensesApi.rejectExpense(item.id);
        } else if (tab === "Exit") {
          await apiInstance.post(`/exits/${item.id}/${decision === "approved" ? "approve" : "reject"}`, {});
        } else if (tab === "Attendance") {
          await apiInstance.post(`/attendance/regularization/${item.id}/${decision === "approved" ? "approve" : "reject"}`, {});
        } else {
          throw new Error(`Please review ${tab.toLowerCase()} requests in the ${tab} module.`);
        }

        await queryClient.invalidateQueries({ queryKey: ["executive-dashboard"] });
      } finally {
        setProcessingApprovalId(null);
      }
    },
    [queryClient],
  );

  const totalEmployees = data?.totalEmployees ?? 0;
  const totalDepartments = data?.totalDepartments ?? 0;
  const totalJobs = data?.totalJobs ?? 0;
  const totalAssets = data?.totalAssets ?? 0;
  const totalExits = data?.totalExits ?? 0;
  const totalPayrollCost = data?.totalPayrollCost ?? 0;

  const kpiDetails: ExecutiveKpiDetails = useMemo(
    () => ({
      headcount: {
        value: totalEmployees,
        change: data?.headcountChange ?? null,
        changeType: data?.headcountChangeType ?? "neutral",
        trend: data?.headcountTrend ?? [],
        hasTrend: (data?.headcountTrend?.length ?? 0) > 1,
        link: "/dashboard/employees",
      },
      openings: {
        value: totalJobs,
        change: null,
        changeType: "neutral",
        bars: data?.jobsBars ?? [],
        hasBars: (data?.jobsBars?.length ?? 0) > 0,
        link: "/dashboard/recruitment/jobs",
      },
      departments: {
        value: totalDepartments,
        distribution: data?.deptDistribution ?? [],
        hasDistribution: (data?.deptDistribution?.length ?? 0) > 0,
        link: "/dashboard/departments",
      },
      payroll: {
        valueFormatted: formatIndianCurrency(totalPayrollCost),
        rawValue: totalPayrollCost,
        history: data?.payrollHistory ?? [],
        hasHistory: (data?.payrollHistory?.length ?? 0) > 1,
        statusCounts: data?.payrollStatusCounts ?? { processed: 0, pending: 0, paid: 0 },
        link: "/dashboard/payroll",
      },
      assets: {
        value: totalAssets,
        assignedCount: data?.assetStatusCounts?.assigned ?? 0,
        availableCount: data?.assetStatusCounts?.available ?? 0,
        repairCount: data?.assetStatusCounts?.repair ?? 0,
        assignedPercent: data?.assetStatusCounts?.assignedPercent ?? 0,
        availablePercent: data?.assetStatusCounts?.availablePercent ?? 0,
        hasStatusData:
          totalAssets > 0 &&
          ((data?.assetStatusCounts?.assigned ?? 0) > 0 ||
            (data?.assetStatusCounts?.available ?? 0) > 0),
        link: "/dashboard/assets",
      },
      exits: {
        value: totalExits,
        statusCounts: data?.exitStatusCounts ?? { pending: 0, inProgress: 0, completed: 0 },
        timeline: data?.exitTimeline ?? [],
        hasTimeline: (data?.exitTimeline?.length ?? 0) > 1,
        link: "/dashboard/exit",
      },
    }),
    [data, totalEmployees, totalJobs, totalDepartments, totalPayrollCost, totalAssets, totalExits],
  );

  const kpiCards: DashboardLiveData["kpiCards"] = useMemo(
    () => [
      {
        id: "total_emp",
        label: "Total Headcount",
        value: totalEmployees,
        change: data?.headcountChange || "",
        changeType: data?.headcountChangeType ?? "neutral",
        accent: "text-emerald-500",
        bgAccent: "bg-emerald-500/10",
        spark: (data?.headcountTrend ?? []).map((pt) => ({ v: pt.value })),
        link: "/dashboard/employees",
      },
      {
        id: "active_jobs",
        label: "Active Openings",
        value: totalJobs,
        change: "",
        changeType: "neutral",
        accent: "text-blue-500",
        bgAccent: "bg-blue-500/10",
        spark: (data?.jobsBars ?? []).map((b) => ({ v: b.count })),
        link: "/dashboard/recruitment/jobs",
      },
      {
        id: "departments",
        label: "Departments",
        value: totalDepartments,
        change: "",
        changeType: "neutral",
        accent: "text-violet-500",
        bgAccent: "bg-violet-500/10",
        spark: (data?.deptDistribution ?? []).map((d) => ({ v: d.count })),
        link: "/dashboard/departments",
      },
      {
        id: "payroll_cost",
        label: "Monthly Payroll Cost",
        value: formatIndianCurrency(totalPayrollCost),
        change: "",
        changeType: "neutral",
        accent: "text-amber-500",
        bgAccent: "bg-amber-500/10",
        spark: (data?.payrollHistory ?? []).map((p) => ({ v: p.cost })),
        link: "/dashboard/payroll",
      },
      {
        id: "asset_count",
        label: "Assets Tracked",
        value: totalAssets,
        change:
          (data?.assetStatusCounts?.assignedPercent ?? 0) > 0
            ? `${data?.assetStatusCounts?.assignedPercent}% Assigned`
            : "",
        changeType: "neutral",
        accent: "text-cyan-500",
        bgAccent: "bg-cyan-500/10",
        spark: [],
        link: "/dashboard/assets",
      },
      {
        id: "exit_requests",
        label: "Offboarding & Exits",
        value: totalExits,
        change:
          (data?.exitStatusCounts?.pending ?? 0) > 0
            ? `${data?.exitStatusCounts?.pending} Pending`
            : "",
        changeType: (data?.exitStatusCounts?.pending ?? 0) > 0 ? "down" : "neutral",
        accent: "text-rose-500",
        bgAccent: "bg-rose-500/10",
        spark: (data?.exitTimeline ?? []).map((t) => ({ v: t.count })),
        link: "/dashboard/exit",
      },
    ],
    [data, totalEmployees, totalJobs, totalDepartments, totalPayrollCost, totalAssets, totalExits],
  );

  return {
    loading: query.isLoading,
    error: query.error instanceof Error ? query.error.message : null,
    totalEmployees,
    totalDepartments,
    totalJobs,
    totalAssets,
    totalExits,
    totalPayrollCost,
    kpiDetails,
    kpiCards,
    deptPerformance: data?.deptPerformance ?? [],
    activityFeed: data?.activityFeed ?? [],
    activeJobsList: data?.activeJobsList ?? [],
    payrollOverview: data?.payrollOverview ?? {
      totalCostFormatted: "₹0",
      payrollStatus: [
        { label: "Processed", value: 0, color: "text-emerald-500", bg: "bg-emerald-500/10" },
        { label: "Pending Approval", value: 0, color: "text-amber-500", bg: "bg-amber-500/10" },
        { label: "Disbursed / Paid", value: 0, color: "text-blue-500", bg: "bg-blue-500/10" },
      ],
      monthlySalaryCostChart: [],
    },
    approvals: data?.approvals ?? EMPTY_APPROVALS,
    processingApprovalId,
    handleApprovalDecision,
    recruitment: data?.recruitment ?? { pipeline: [], interviewsToday: [] },
    attendanceAnalytics: data?.attendanceAnalytics ?? { weekly: [], byDepartment: [] },
    assetStats: data?.assetStats ?? [],
    onboardingStages: data?.onboardingStages ?? [],
    exitStages: data?.exitStages ?? [],
    documentsOverview: data?.documentsOverview ?? {
      missing: 0,
      pending: 0,
      expiring: 0,
      total: 0,
      recent: [],
    },
    aiCommandCenter: data?.aiCommandCenter ?? { metrics: [], recent: [] },
    executiveAnalytics: data?.executiveAnalytics ?? {
      headcountGrowth: [],
      attritionRate: [],
      genderDiversity: [],
      salaryDistribution: [],
      deptDistribution: [],
    },
    calendarEvents: data?.calendarEvents ?? [],
    companyScores: data?.companyScores ?? [],
    refetch,
  };
}
