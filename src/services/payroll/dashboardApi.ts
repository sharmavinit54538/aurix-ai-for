/**
 * Canonical Enterprise Payroll Dashboard API Service.
 *
 * Single source of truth for `/dashboard/payroll`:
 * - Primary endpoint: `GET /api/v1/payroll/dashboard` (declared in `openapi.json`)
 * - Supplementary verified OpenAPI hydration (only when fields are omitted by primary payload):
 *   - `GET /api/v2/payroll/cycles/{cycleId}`
 *   - `GET /api/v2/payroll/runs`
 *   - `GET /api/v2/payroll/runs/{runId}/validation`
 *   - `GET /api/v2/payroll/runs/{runId}/approval`
 *   - `GET /api/v2/payroll/payment-batches` & `/api/v2/payroll/payment-batches/summary`
 *   - `GET /api/v2/payroll/statutory/summary`
 *   - `GET /api/v2/payroll/reports/department_payroll`
 *   - `GET /api/v1/payroll/admin/payslips`
 *   - `GET /api/v1/payroll/security/audit`
 *
 * Rules:
 * - Zero synthetic/mock fallback data and zero silent 404 swallowing on primary calls.
 * - Normalizes rupees vs `_paise` minor currency units exactly once.
 * - Distinguishes confirmed paid settlements from cycle headcount and finalized status.
 * - Never counts failed calculation runs as failed bank payments.
 * - Never hardcodes pending approvals as 0 or 1.
 */

import apiInstance from "@/api/apiInstance";
import { addPaise, toPaise, toRupees } from "@/features/payroll/utils/money";
import { paymentApi } from "@/features/payroll/api/paymentApi";
import { statutoryApi } from "@/features/payroll/api/statutoryApi";
import { extractData, isRequestCanceled, MONTH_NAMES, resolveDashboardHttpError } from "./utils";
import {
  pickFirst,
  toNullableNumber,
  toNullableString,
} from "./normalizers/payslipHelpers";
import type {
  PayrollActivityLogItem,
  PayrollApprovalSummary,
  PayrollComplianceObligation,
  PayrollComplianceSummary,
  PayrollDashboardAlert,
  PayrollDashboardData,
  PayrollDashboardReadinessItem,
  PayrollDashboardSectionError,
  PayrollDashboardSectionKey,
  PayrollDeadlineItem,
  PayrollDepartmentBreakdownItem,
  PayrollPaymentSummary,
  PayrollPayslipSummary,
  PayrollPeriod,
  PayrollRun,
  PayrollSummaryMetrics,
  PayrollTrendPoint,
  PayrollValidationIssue,
} from "./types";

type RawRecord = Record<string, unknown>;

export interface GetPayrollDashboardOptions {
  cycleId?: string;
  periodId?: string;
  month?: number;
  year?: number;
  signal?: AbortSignal;
  hydrateSections?: boolean;
  forceRefresh?: boolean;
}

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
} as const;

const CACHE_TTL_MS = 10_000;
const responseCache = new Map<string, { expiresAt: number; data: PayrollDashboardData }>();
const inFlightRequests = new Map<string, Promise<PayrollDashboardData>>();

// Audit log cache - separate longer TTL to prevent repeated fetches on 500 errors
const AUDIT_LOG_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const auditLogCache = new Map<string, { expiresAt: number; data: PayrollActivityLogItem[] }>();
let auditLogInFlight: Promise<PayrollActivityLogItem[]> | null = null;

export function invalidatePayrollDashboardCache(): void {
  responseCache.clear();
}

function getCachedAuditLogs(cycleId?: string): PayrollActivityLogItem[] | null {
  const key = cycleId || "global";
  const cached = auditLogCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }
  return null;
}

function setCachedAuditLogs(cycleId: string | undefined, data: PayrollActivityLogItem[]): void {
  const key = cycleId || "global";
  auditLogCache.set(key, {
    expiresAt: Date.now() + AUDIT_LOG_CACHE_TTL_MS,
    data,
  });
}

function asObj(val: unknown): RawRecord | null {
  return val && typeof val === "object" && !Array.isArray(val) ? (val as RawRecord) : null;
}

function resolveMoney(
  obj: RawRecord | null | undefined,
  rupeeKeys: string[],
  paiseKeys: string[] = []
): number | null {
  if (!obj) return null;
  for (const key of rupeeKeys) {
    const parsed = toNullableNumber(obj[key]);
    if (parsed !== null) return parsed;
  }
  for (const key of paiseKeys) {
    const paise = toNullableNumber(obj[key]);
    if (paise !== null) return paise / 100;
  }
  return null;
}

function normalizePeriodEntity(raw: unknown): PayrollPeriod | null {
  const obj = asObj(raw);
  if (!obj) return null;
  const periodMonth = toNullableNumber(pickFirst(obj.periodMonth, obj.period_month, obj.month));
  const periodYear = toNullableNumber(pickFirst(obj.periodYear, obj.period_year, obj.year));
  const rawName = toNullableString(pickFirst(obj.name, obj.periodName, obj.period_name));
  const name =
    rawName ||
    (periodMonth && periodYear && periodMonth >= 1 && periodMonth <= 12
      ? `${MONTH_NAMES[periodMonth]} ${periodYear}`
      : "Payroll Cycle");
  const status = String(pickFirst(obj.status, obj.is_locked ? "Locked" : "Draft"));

  return {
    id: String(pickFirst(obj.id, obj.cycleId, obj.cycle_id, obj.periodId, obj.period_id, "")),
    name,
    month: periodMonth ? String(periodMonth) : undefined,
    year: periodYear ?? undefined,
    periodMonth: periodMonth ?? undefined,
    periodYear: periodYear ?? undefined,
    startDate: String(pickFirst(obj.startDate, obj.start_date, "")),
    endDate: String(pickFirst(obj.endDate, obj.end_date, "")),
    payDate: toNullableString(pickFirst(obj.payDate, obj.pay_date, obj.payment_date)) ?? undefined,
    status,
    isCurrent: Boolean(pickFirst(obj.isCurrent, obj.is_current, false)),
    isLocked: Boolean(
      pickFirst(obj.isLocked, obj.is_locked, false) ||
        ["locked", "closed", "finalized"].includes(status.toLowerCase())
    ),
    totalEmployees: toNullableNumber(
      pickFirst(obj.totalEmployees, obj.total_employees, obj.employeeCount, obj.employee_count)
    ),
    employeeCount: toNullableNumber(
      pickFirst(obj.employeeCount, obj.employee_count, obj.totalEmployees, obj.total_employees)
    ),
    totalGrossPay: resolveMoney(
      obj,
      ["totalGrossPay", "total_gross_pay"],
      ["totalGrossPayPaise", "total_gross_pay_paise"]
    ),
    totalNetPay: resolveMoney(
      obj,
      ["totalNetPay", "total_net_pay"],
      ["totalNetPayPaise", "total_net_pay_paise"]
    ),
    runId: toNullableString(pickFirst(obj.runId, obj.run_id)),
    remarks: toNullableString(obj.remarks),
    createdAt: toNullableString(pickFirst(obj.createdAt, obj.created_at)),
    updatedAt: toNullableString(pickFirst(obj.updatedAt, obj.updated_at)),
  };
}

function normalizeValidationIssueItem(raw: unknown): PayrollValidationIssue {
  const r = asObj(raw) ?? {};
  const issueStatus = toNullableString(r.status);
  const resolved =
    r.resolved !== undefined
      ? Boolean(r.resolved)
      : issueStatus
        ? ["resolved", "superseded", "dismissed"].includes(issueStatus.toLowerCase())
        : false;
  return {
    id: String(pickFirst(r.id, r.issueId, r.issue_id, "")),
    employeeId: toNullableString(pickFirst(r.employeeId, r.employee_id)) ?? undefined,
    employeeName: toNullableString(pickFirst(r.employeeName, r.employee_name)) ?? undefined,
    department: toNullableString(r.department) ?? undefined,
    severity: String(pickFirst(r.severity, "warning")),
    category: toNullableString(r.category) ?? undefined,
    component: toNullableString(r.component) ?? undefined,
    code: toNullableString(r.code) ?? undefined,
    message: toNullableString(pickFirst(r.message, r.description)) ?? undefined,
    description: toNullableString(pickFirst(r.description, r.message)) ?? undefined,
    blocking: r.blocking !== undefined ? Boolean(r.blocking) : undefined,
    status: issueStatus ?? undefined,
    resolved,
    source: toNullableString(r.source) ?? undefined,
    resolution: toNullableString(r.resolution) ?? undefined,
    detectedAt: toNullableString(pickFirst(r.detectedAt, r.detected_at)) ?? undefined,
  };
}

function normalizeRunItem(raw: unknown): PayrollRun {
  const r = asObj(raw) ?? {};
  const grossPayroll = resolveMoney(
    r,
    ["grossPayroll", "gross_payroll", "totalGross", "total_gross"],
    ["grossPayrollPaise", "gross_payroll_paise", "totalGrossPaise", "total_gross_paise"]
  );
  const employerContributions = resolveMoney(
    r,
    ["employerContributions", "employer_contributions", "employerContribution", "employer_contribution"],
    ["employerContributionsPaise", "employer_contributions_paise"]
  );
  const explicitCost = resolveMoney(
    r,
    ["employerCost", "employer_cost", "totalPayrollCost", "total_payroll_cost"],
    ["employerCostPaise", "employer_cost_paise", "totalPayrollCostPaise", "total_payroll_cost_paise"]
  );
  return {
    id: String(pickFirst(r.id, r.runId, r.run_id, "")),
    runNumber: toNullableString(pickFirst(r.runNumber, r.run_number)),
    runType: toNullableString(pickFirst(r.runType, r.run_type, r.cycleType, r.cycle_type)),
    periodId: String(pickFirst(r.periodId, r.period_id, r.cycleId, r.cycle_id, "")),
    periodName: toNullableString(pickFirst(r.periodName, r.period_name, r.cycleName, r.cycle_name)) ?? undefined,
    status: String(pickFirst(r.status, r.run_status, "Unknown")),
    paymentStatus: toNullableString(pickFirst(r.paymentStatus, r.payment_status)),
    employeeCount: toNullableNumber(pickFirst(r.employeeCount, r.employee_count, r.totalEmployees, r.total_employees)),
    grossPayroll,
    totalDeductions: resolveMoney(
      r,
      ["totalDeductions", "total_deductions"],
      ["totalDeductionsPaise", "total_deductions_paise"]
    ),
    netPayroll: resolveMoney(
      r,
      ["netPayroll", "net_payroll", "totalNet", "total_net"],
      ["netPayrollPaise", "net_payroll_paise", "totalNetPaise", "total_net_paise"]
    ),
    employerCost: explicitCost,
    employerContributions,
    runDate: toNullableString(pickFirst(r.runDate, r.run_date, r.processedAt, r.processed_at, r.createdAt, r.created_at)),
    createdAt: toNullableString(pickFirst(r.createdAt, r.created_at)),
    updatedAt: toNullableString(pickFirst(r.updatedAt, r.updated_at)),
  };
}

function normalizePaymentSummaryBlock(raw: unknown): PayrollPaymentSummary | null {
  const p = asObj(raw);
  if (!p) return null;
  return {
    totalPayableAmount: resolveMoney(
      p,
      ["totalPayableAmount", "total_payable_amount", "payableAmount", "payable_amount"],
      ["totalPayableAmountPaise", "total_payable_amount_paise", "payable_amount_paise"]
    ),
    paidAmount: resolveMoney(
      p,
      ["paidAmount", "paid_amount", "totalPaidAmount", "total_paid_amount"],
      ["paidAmountPaise", "paid_amount_paise", "totalPaidAmountPaise", "total_paid_amount_paise"]
    ),
    outstandingAmount: resolveMoney(
      p,
      ["outstandingAmount", "outstanding_amount", "pendingAmount", "pending_amount"],
      ["outstandingPaymentAmountPaise", "outstanding_payment_amount_paise", "outstandingAmountPaise", "outstanding_amount_paise"]
    ),
    failedAmount: resolveMoney(
      p,
      ["failedAmount", "failed_amount", "totalFailedAmount", "total_failed_amount"],
      ["totalFailedAmountPaise", "total_failed_amount_paise", "failedAmountPaise", "failed_amount_paise"]
    ),
    onHoldAmount: resolveMoney(
      p,
      ["onHoldAmount", "on_hold_amount", "heldAmount", "held_amount", "totalHeldAmount", "total_held_amount"],
      ["totalHeldAmountPaise", "total_held_amount_paise", "heldAmountPaise", "held_amount_paise"]
    ),
    processingAmount: resolveMoney(
      p,
      ["processingAmount", "processing_amount"],
      ["processingAmountPaise", "processing_amount_paise"]
    ),
    fullyPaidEmployees: toNullableNumber(
      pickFirst(p.fullyPaidEmployees, p.fully_paid_employees, p.paidEmployees, p.paid_employees, p.paidCount, p.paid_count)
    ),
    partiallyPaidEmployees: toNullableNumber(
      pickFirst(p.partiallyPaidEmployees, p.partially_paid_employees)
    ),
    failedPaymentCount: toNullableNumber(
      pickFirst(p.failedPaymentCount, p.failed_payment_count, p.failedCount, p.failed_count, p.failedBatches, p.failed_batches)
    ),
    pendingPaymentCount: toNullableNumber(
      pickFirst(p.pendingPaymentCount, p.pending_payment_count, p.pendingCount, p.pending_count)
    ),
    reconciliationStatus: toNullableString(
      pickFirst(p.reconciliationStatus, p.reconciliation_status, p.status)
    ),
    reconciliationPercentage: toNullableNumber(
      pickFirst(p.reconciliationPercentage, p.reconciliation_percentage)
    ),
    batchCount: toNullableNumber(pickFirst(p.batchCount, p.batch_count, p.totalBatches, p.total_batches)),
  };
}

function normalizeApprovalSummaryBlock(raw: unknown): PayrollApprovalSummary | null {
  const a = asObj(raw);
  if (!a) return null;
  const recentRaw = Array.isArray(a.recentActivity)
    ? a.recentActivity
    : Array.isArray(a.recent_activity)
      ? a.recent_activity
      : undefined;

  return {
    pendingCount: toNullableNumber(
      pickFirst(a.pendingCount, a.pending_count, a.pendingApprovalsCount, a.pending_approvals_count)
    ),
    approvedCount: toNullableNumber(pickFirst(a.approvedCount, a.approved_count)),
    rejectedCount: toNullableNumber(pickFirst(a.rejectedCount, a.rejected_count)),
    sentBackCount: toNullableNumber(pickFirst(a.sentBackCount, a.sent_back_count)),
    currentStage: toNullableString(pickFirst(a.currentStage, a.current_stage, a.stage)),
    approverRole: toNullableString(pickFirst(a.approverRole, a.approver_role)),
    pendingDurationHours: toNullableNumber(pickFirst(a.pendingDurationHours, a.pending_duration_hours)),
    recentActivity: recentRaw
      ?.map((entry) => asObj(entry))
      .filter((e): e is RawRecord => Boolean(e))
      .map((e) => ({
        actorName: toNullableString(pickFirst(e.actorName, e.actor_name, e.userName, e.user_name)),
        actorRole: toNullableString(pickFirst(e.actorRole, e.actor_role)),
        action: String(pickFirst(e.action, "Updated")),
        timestamp: toNullableString(pickFirst(e.timestamp, e.createdAt, e.created_at)),
        comments: toNullableString(pickFirst(e.comments, e.comment, e.reason)),
      })),
  };
}

function normalizeComplianceSummaryBlock(raw: unknown): PayrollComplianceSummary | null {
  const c = asObj(raw);
  if (!c) return null;
  const rawObligations = Array.isArray(c.obligations)
    ? c.obligations
    : Array.isArray(c.items)
      ? c.items
      : [];

  const obligations: PayrollComplianceObligation[] = rawObligations
    .map((row) => asObj(row))
    .filter((row): row is RawRecord => Boolean(row))
    .map((row) => {
      const empShare = resolveMoney(
        row,
        ["employeeContribution", "employee_contribution"],
        ["employeeContributionPaise", "employee_contribution_paise"]
      );
      const erShare = resolveMoney(
        row,
        ["employerContribution", "employer_contribution"],
        ["employerContributionPaise", "employer_contribution_paise"]
      );
      const total = resolveMoney(
        row,
        ["totalLiability", "total_liability", "total"],
        ["totalLiabilityPaise", "total_liability_paise", "totalPaise", "total_paise"]
      );
      return {
        component: String(pickFirst(row.component, row.code, row.type, "STATUTORY")),
        label: String(pickFirst(row.label, row.name, row.component, "Statutory Obligation")),
        employeeContribution: empShare,
        employerContribution: erShare,
        totalLiability: total,
        paymentStatus: toNullableString(pickFirst(row.paymentStatus, row.payment_status)),
        filingStatus: toNullableString(pickFirst(row.filingStatus, row.filing_status)),
        dueDate: toNullableString(pickFirst(row.dueDate, row.due_date)),
        overdue: row.overdue !== undefined ? Boolean(row.overdue) : null,
      };
    });

  return {
    financialYear: toNullableString(pickFirst(c.financialYear, c.financial_year)),
    overallStatus: toNullableString(pickFirst(c.overallStatus, c.overall_status)),
    obligations,
  };
}

function normalizePayslipSummaryBlock(raw: unknown): PayrollPayslipSummary | null {
  const p = asObj(raw);
  if (!p) return null;
  return {
    eligibleEmployees: toNullableNumber(pickFirst(p.eligibleEmployees, p.eligible_employees)),
    generatedCount: toNullableNumber(pickFirst(p.generatedCount, p.generated_count, p.generated)),
    pendingCount: toNullableNumber(pickFirst(p.pendingCount, p.pending_count, p.pending)),
    failedCount: toNullableNumber(pickFirst(p.failedCount, p.failed_count, p.failed)),
    publishedCount: toNullableNumber(pickFirst(p.publishedCount, p.published_count, p.published)),
    lastGeneratedAt: toNullableString(pickFirst(p.lastGeneratedAt, p.last_generated_at)),
  };
}

function normalizeDepartmentBreakdown(raw: unknown): PayrollDepartmentBreakdownItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => asObj(item))
    .filter((d): d is RawRecord => Boolean(d))
    .map((d) => {
      const deptName = toNullableString(
        pickFirst(d.departmentName, d.department_name, d.department, d.name)
      );
      const isUnassigned = !deptName || deptName.toLowerCase() === "unassigned";
      return {
        departmentId: toNullableString(pickFirst(d.departmentId, d.department_id)),
        departmentName: deptName || "Unassigned Department",
        employeeCount: toNullableNumber(pickFirst(d.employeeCount, d.employee_count, d.headcount)),
        grossPayroll: resolveMoney(d, ["grossPayroll", "gross_payroll", "gross"], ["grossPaise", "gross_paise"]),
        totalDeductions: resolveMoney(d, ["totalDeductions", "total_deductions", "deductions"], ["deductionsPaise", "deductions_paise"]),
        netPayroll: resolveMoney(d, ["netPayroll", "net_payroll", "netPay", "net_pay"], ["netPaise", "net_paise"]),
        employerContributions: resolveMoney(
          d,
          ["employerContributions", "employer_contributions", "employerContribution", "employer_contribution"],
          ["employerContributionsPaise", "employer_contributions_paise"]
        ),
        totalPayrollCost: resolveMoney(
          d,
          ["totalPayrollCost", "total_payroll_cost", "totalCost", "total_cost"],
          ["totalPayrollCostPaise", "total_payroll_cost_paise"]
        ),
        percentageShare: toNullableNumber(pickFirst(d.percentageShare, d.percentage_share, d.sharePercent, d.share_percent)),
        isUnassigned,
      };
    });
}

function normalizePayrollTrends(raw: unknown): PayrollTrendPoint[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => asObj(item))
    .filter((t): t is RawRecord => Boolean(t))
    .map((t) => {
      const month = toNullableNumber(pickFirst(t.month, t.periodMonth, t.period_month));
      const year = toNullableNumber(pickFirst(t.year, t.periodYear, t.period_year));
      const gross = resolveMoney(t, ["grossPayroll", "gross_payroll", "gross"], ["grossPaise", "gross_paise"]);
      const erContrib = resolveMoney(
        t,
        ["employerContributions", "employer_contributions", "employerContribution", "employer_contribution"],
        ["employerContributionsPaise", "employer_contributions_paise"]
      );
      const totalCost = resolveMoney(
        t,
        ["totalPayrollCost", "total_payroll_cost", "totalCost", "total_cost"],
        ["totalPayrollCostPaise", "total_payroll_cost_paise"]
      );
      const label =
        toNullableString(pickFirst(t.label, t.periodName, t.period_name, t.monthLabel, t.month_label)) ||
        (month && year && month >= 1 && month <= 12
          ? `${MONTH_NAMES[month].slice(0, 3)} ${String(year).slice(-2)}`
          : "—");

      return {
        periodId: toNullableString(pickFirst(t.periodId, t.period_id, t.cycleId, t.cycle_id)),
        label,
        month,
        year,
        grossPayroll: gross,
        netPayroll: resolveMoney(t, ["netPayroll", "net_payroll", "net"], ["netPaise", "net_paise"]),
        totalDeductions: resolveMoney(t, ["totalDeductions", "total_deductions", "deductions"], ["deductionsPaise", "deductions_paise"]),
        employerContributions: erContrib,
        totalPayrollCost:
          totalCost !== null
            ? totalCost
            : gross !== null && erContrib !== null
              ? toRupees(addPaise(toPaise(gross), toPaise(erContrib)))
              : null,
        runType: toNullableString(pickFirst(t.runType, t.run_type)),
      };
    });
}

function normalizeReadinessItems(raw: unknown): PayrollDashboardReadinessItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, idx) => {
      const r = asObj(item);
      if (!r) return null;
      const area = toNullableString(pickFirst(r.area, r.label, r.name, r.check));
      const label = toNullableString(pickFirst(r.label, r.area, r.name, r.title)) || `Check ${idx + 1}`;
      return {
        id: String(pickFirst(r.id, r.key, area || `readiness-${idx}`)),
        area: area ?? label,
        label,
        status: String(pickFirst(r.status, "Unavailable")),
        message: toNullableString(pickFirst(r.message, r.details, r.description)) ?? undefined,
        details: toNullableString(pickFirst(r.details, r.message)) ?? undefined,
        route: toNullableString(pickFirst(r.route, r.href, r.to)) ?? undefined,
      } as PayrollDashboardReadinessItem;
    })
    .filter((i): i is PayrollDashboardReadinessItem => Boolean(i));
}

function resolveRouteForReadinessArea(area: string): string | undefined {
  const lower = area.toLowerCase();
  if (lower.includes("salary") || lower.includes("structure") || lower.includes("compensation")) {
    return "/dashboard/payroll/compensation";
  }
  if (lower.includes("bank") || lower.includes("payment")) return "/dashboard/payroll/payments";
  if (lower.includes("attendance")) return "/dashboard/attendance";
  if (lower.includes("leave")) return "/dashboard/leaves";
  if (lower.includes("overtime") || lower.includes("variable") || lower.includes("adjustment") || lower.includes("loan")) {
    return "/dashboard/payroll/variable-inputs";
  }
  if (lower.includes("reimbursement") || lower.includes("expense")) return "/dashboard/resources/expenses";
  if (lower.includes("statutory") || lower.includes("tax") || lower.includes("tds") || lower.includes("pf")) {
    return "/dashboard/payroll/statutory";
  }
  if (lower.includes("employee")) return "/dashboard/workforce";
  return undefined;
}

/**
 * Normalize full `/api/v1/payroll/dashboard` payload into canonical `PayrollDashboardData`.
 * Rejects non-object/corrupted payloads and guarantees accurate financial disambiguation.
 */
export function normalizePayrollDashboardPayload(rawPayload: unknown): PayrollDashboardData {
  const d = asObj(rawPayload);
  if (!d) {
    throw new Error("Invalid payroll dashboard response schema from backend.");
  }

  const s = asObj(d.summary) ?? d;
  const period = normalizePeriodEntity(d.period ?? d.cycle);
  const paymentSummary = normalizePaymentSummaryBlock(d.paymentSummary ?? d.payment_summary);
  const approvalSummary = normalizeApprovalSummaryBlock(d.approvalSummary ?? d.approval_summary);
  const complianceSummary = normalizeComplianceSummaryBlock(d.complianceSummary ?? d.compliance_summary);
  const payslipSummary = normalizePayslipSummaryBlock(d.payslipSummary ?? d.payslip_summary);

  const grossPayroll = resolveMoney(
    s,
    ["grossPayroll", "gross_payroll", "totalGross", "total_gross"],
    ["grossPayrollPaise", "gross_payroll_paise", "totalGrossPaise", "total_gross_paise"]
  );
  const totalEarnings = resolveMoney(
    s,
    ["totalEarnings", "total_earnings", "grossPayroll", "gross_payroll"],
    ["totalEarningsPaise", "total_earnings_paise"]
  );
  const totalDeductions = resolveMoney(
    s,
    ["totalDeductions", "total_deductions"],
    ["totalDeductionsPaise", "total_deductions_paise"]
  );
  const netPayroll = resolveMoney(
    s,
    ["netPayroll", "net_payroll", "totalNet", "total_net", "totalNetPay", "total_net_pay"],
    ["netPayrollPaise", "net_payroll_paise", "totalNetPayPaise", "total_net_pay_paise"]
  );

  const explicitTotalCost = resolveMoney(
    s,
    ["totalPayrollCost", "total_payroll_cost"],
    ["totalPayrollCostPaise", "total_payroll_cost_paise"]
  );
  const explicitErContrib = resolveMoney(
    s,
    ["employerContributions", "employer_contributions", "employerContribution", "employer_contribution"],
    ["employerContributionsPaise", "employer_contributions_paise"]
  );
  const legacyEmployerCost = resolveMoney(
    s,
    ["employerCost", "employer_cost"],
    ["employerCostPaise", "employer_cost_paise"]
  );

  // Disambiguate Employer Contributions vs Total Payroll Cost without double-counting Gross
  let employerContributions: number | null = explicitErContrib;
  let totalPayrollCost: number | null = explicitTotalCost;

  if (employerContributions === null && legacyEmployerCost !== null) {
    if (explicitTotalCost !== null) {
      employerContributions = legacyEmployerCost;
    } else if (grossPayroll !== null && legacyEmployerCost > grossPayroll) {
      // Backend already packed (gross + employer contributions) inside `employerCost`
      totalPayrollCost = legacyEmployerCost;
      employerContributions = Math.max(
        0,
        toRupees(toPaise(legacyEmployerCost) - toPaise(grossPayroll))
      );
    } else {
      // Standard legacy contract: `employerCost` is employer statutory contributions only
      employerContributions = legacyEmployerCost;
    }
  }

  if (totalPayrollCost === null) {
    if (grossPayroll !== null && employerContributions !== null) {
      totalPayrollCost = toRupees(addPaise(toPaise(grossPayroll), toPaise(employerContributions)));
    } else if (explicitTotalCost !== null) {
      totalPayrollCost = explicitTotalCost;
    }
  }

  const employeeCount = toNullableNumber(
    pickFirst(
      s.totalEmployees,
      s.total_employees,
      s.employeeCount,
      s.employee_count,
      s.headcount,
      period?.employeeCount
    )
  );

  // STRICT: Never coerce paid count to cycle employeeCount
  const totalEmployeesPaid = toNullableNumber(
    pickFirst(
      s.totalEmployeesPaid,
      s.total_employees_paid,
      s.paidEmployees,
      s.paid_employees,
      paymentSummary?.fullyPaidEmployees
    )
  );

  const totalEmployeesPending = toNullableNumber(
    pickFirst(
      s.totalEmployeesPending,
      s.total_employees_pending,
      paymentSummary?.pendingPaymentCount
    )
  );

  // STRICT: Never hardcode pending payroll to 0 when status is Finalized
  const pendingPayrollAmount =
    resolveMoney(
      s,
      ["pendingPayrollAmount", "pending_payroll_amount", "outstandingPayrollAmount", "outstanding_payroll_amount"],
      ["pendingPayrollAmountPaise", "pending_payroll_amount_paise"]
    ) ?? paymentSummary?.outstandingAmount ?? null;

  const rawIssues = asObj(d.issues);
  const issuesErrors = Array.isArray(rawIssues?.errors)
    ? rawIssues.errors.map(normalizeValidationIssueItem).filter((i) => !i.resolved)
    : [];
  const issuesWarnings = Array.isArray(rawIssues?.warnings)
    ? rawIssues.warnings.map(normalizeValidationIssueItem).filter((i) => !i.resolved)
    : [];

  const summaryExceptions = toNullableNumber(
    pickFirst(s.payrollExceptionsCount, s.payroll_exceptions_count, s.exceptionsCount, s.exceptions_count)
  );
  const payrollExceptionsCount =
    summaryExceptions !== null
      ? summaryExceptions
      : rawIssues
        ? issuesErrors.length + issuesWarnings.length
        : null;

  // STRICT: Never infer failed payments from failed calculation runs
  const failedPaymentsCount = toNullableNumber(
    pickFirst(
      s.failedPaymentsCount,
      s.failed_payments_count,
      paymentSummary?.failedPaymentCount
    )
  );

  // STRICT: Never hardcode pending approvals as 0 or 1 from Review/Processing status
  const pendingApprovalsCount = toNullableNumber(
    pickFirst(
      s.pendingApprovalsCount,
      s.pending_approvals_count,
      approvalSummary?.pendingCount
    )
  );

  const backendAvgSalary = resolveMoney(
    s,
    ["averageSalary", "average_salary", "avgSalary", "avg_salary"],
    ["averageSalaryPaise", "average_salary_paise"]
  );
  const averageSalary =
    backendAvgSalary !== null
      ? backendAvgSalary
      : grossPayroll !== null && employeeCount !== null && employeeCount > 0
        ? toRupees(Math.round(toPaise(grossPayroll) / employeeCount))
        : null;

  const summary: PayrollSummaryMetrics = {
    employeeCount,
    totalEmployees: employeeCount,
    totalEmployeesPaid,
    totalEmployeesPending,
    grossPayroll,
    totalEarnings,
    totalDeductions,
    netPayroll,
    employerContributions,
    employerCost: employerContributions ?? legacyEmployerCost,
    totalPayrollCost,
    pendingPayrollAmount,
    payrollExceptionsCount,
    payrollErrorCount: rawIssues ? issuesErrors.length : toNullableNumber(pickFirst(s.errorsCount, s.errors_count)),
    payrollWarningCount: rawIssues ? issuesWarnings.length : toNullableNumber(pickFirst(s.warningsCount, s.warnings_count)),
    failedPaymentsCount,
    pendingApprovalsCount,
    averageSalary,
  };

  const recentRunsRaw = Array.isArray(d.recentRuns)
    ? d.recentRuns
    : Array.isArray(d.recent_runs)
      ? d.recent_runs
      : [];
  const recentRuns = recentRunsRaw
    .map(normalizeRunItem)
    .filter((r) => !["void", "superseded", "cancelled"].includes(String(r.status).toLowerCase()));

  const rawActiveRun = d.activeRun ?? d.active_run;
  const normalizedActiveRun = asObj(rawActiveRun) ? normalizeRunItem(rawActiveRun) : null;

  const readinessRaw = asObj(d.readiness);
  const readinessItems = normalizeReadinessItems(readinessRaw?.items ?? readinessRaw?.checks ?? (Array.isArray(d.readiness) ? d.readiness : [])).map((item) => ({
    ...item,
    route: item.route || resolveRouteForReadinessArea(item.area || item.label),
  }));

  const alertsRaw = Array.isArray(d.alerts) ? d.alerts : [];
  const alerts: PayrollDashboardAlert[] = alertsRaw
    .map((item) => asObj(item))
    .filter((a): a is RawRecord => Boolean(a))
    .map((a, idx) => ({
      id: String(pickFirst(a.id, `alert-${idx}`)),
      severity: String(pickFirst(a.severity, a.level, "warning")),
      title: String(pickFirst(a.title, a.message, "Payroll Alert")),
      message: toNullableString(pickFirst(a.message, a.description)),
      timestamp: toNullableString(pickFirst(a.timestamp, a.createdAt, a.created_at)),
      relatedEntity: toNullableString(pickFirst(a.relatedEntity, a.related_entity, a.entity)),
      route: toNullableString(pickFirst(a.route, a.href, a.to)),
    }));

  const deadlinesRaw = Array.isArray(d.upcomingDeadlines)
    ? d.upcomingDeadlines
    : Array.isArray(d.upcoming_deadlines)
      ? d.upcoming_deadlines
      : [];
  const upcomingDeadlines: PayrollDeadlineItem[] = deadlinesRaw
    .map((item) => asObj(item))
    .filter((dl): dl is RawRecord => Boolean(dl))
    .map((dl, idx) => ({
      id: String(pickFirst(dl.id, `deadline-${idx}`)),
      title: String(pickFirst(dl.title, dl.name, "Compliance Deadline")),
      dueDate: String(pickFirst(dl.dueDate, dl.due_date, "")),
      status: toNullableString(dl.status),
      category: toNullableString(dl.category),
      overdue: dl.overdue !== undefined ? Boolean(dl.overdue) : null,
      route: toNullableString(pickFirst(dl.route, dl.href, dl.to)),
    }));

  const activityRaw = Array.isArray(d.activityLogs)
    ? d.activityLogs
    : Array.isArray(d.activity_logs)
      ? d.activity_logs
      : [];
  const activityLogs: PayrollActivityLogItem[] = activityRaw
    .map((item) => asObj(item))
    .filter((log): log is RawRecord => Boolean(log))
    .map((log, idx) => ({
      id: String(pickFirst(log.id, `log-${idx}`)),
      actor: String(pickFirst(log.actor, log.actorName, log.actor_name, log.userName, log.user, "System")),
      action: String(pickFirst(log.action, log.event, "Payroll Action")),
      timestamp: toNullableString(pickFirst(log.timestamp, log.createdAt, log.created_at)),
      entityLabel: toNullableString(pickFirst(log.entityLabel, log.entity_label, log.target)),
      route: toNullableString(pickFirst(log.route, log.href, log.to)),
    }));

  return {
    period,
    activeRun: normalizedActiveRun,
    active_run: normalizedActiveRun,
    status: toNullableString(pickFirst(d.status, normalizedActiveRun?.status, period?.status)) ?? undefined,
    summary,
    readiness: readinessRaw || readinessItems.length > 0
      ? {
          isReady:
            readinessRaw?.isReady !== undefined
              ? Boolean(readinessRaw.isReady)
              : readinessRaw?.is_ready !== undefined
                ? Boolean(readinessRaw.is_ready)
                : readinessItems.every(
                    (i) => i.status.toLowerCase() === "ready" || i.status.toLowerCase() === "not applicable"
                  ),
          items: readinessItems,
        }
      : null,
    issues: rawIssues
      ? { errors: issuesErrors, warnings: issuesWarnings }
      : null,
    recentRuns,
    paymentSummary,
    approvalSummary,
    complianceSummary,
    payslipSummary,
    departmentBreakdown: normalizeDepartmentBreakdown(d.departmentBreakdown ?? d.department_breakdown),
    payrollTrends: normalizePayrollTrends(d.payrollTrends ?? d.payroll_trends),
    upcomingDeadlines,
    alerts,
    activityLogs,
    currency: toNullableString(d.currency) ?? "INR",
    lastUpdatedAt: toNullableString(pickFirst(d.lastUpdatedAt, d.last_updated_at, d.updatedAt, d.updated_at)),
  };
}

/**
 * Hydrate omitted operational dashboard sections exclusively from declared OpenAPI endpoints.
 * Individual endpoint errors are isolated in `sectionErrors` so healthy sections stay visible.
 */
async function hydrateOperationalSections(
  base: PayrollDashboardData,
  opts: GetPayrollDashboardOptions
): Promise<PayrollDashboardData> {
  const signal = opts.signal;
  const cycleId = opts.cycleId || opts.periodId || base.period?.id || undefined;
  const sectionErrors: Partial<Record<PayrollDashboardSectionKey, PayrollDashboardSectionError>> = {
    ...(base.sectionErrors ?? {}),
  };

  let period = base.period ?? null;
  let activeRun = base.activeRun ?? null;
  let recentRuns = base.recentRuns ?? [];
  let payrollTrends = base.payrollTrends ?? [];
  let paymentSummary = base.paymentSummary ?? null;
  let approvalSummary = base.approvalSummary ?? null;
  let complianceSummary = base.complianceSummary ?? null;
  let departmentBreakdown = base.departmentBreakdown ?? [];
  let payslipSummary = base.payslipSummary ?? null;
  let activityLogs = base.activityLogs ?? [];
  let issues = base.issues ?? null;

  const needCycleDetails = Boolean(
    cycleId && (!period || period.id !== cycleId || !period.startDate || !period.endDate)
  );
  const needRuns = recentRuns.length === 0 || payrollTrends.length === 0 || (!activeRun && Boolean(cycleId));
  const needPayments = !paymentSummary;
  const needCompliance = !complianceSummary;
  const needDepartments = departmentBreakdown.length === 0;
  const needPayslips = !payslipSummary;
  const needAuditLogs = activityLogs.length === 0;

  // Check audit log cache first
  const cachedAuditLogs = needAuditLogs ? getCachedAuditLogs(cycleId) : null;
  const shouldFetchAuditLogs = needAuditLogs && !cachedAuditLogs;

  const tasks = await Promise.allSettled([
    needCycleDetails && cycleId
      ? apiInstance.get(`/api/v2/payroll/cycles/${cycleId}`, { signal, headers: NO_STORE_HEADERS })
      : Promise.resolve(null),
    needRuns
      ? apiInstance.get("/api/v2/payroll/runs", { params: { limit: 12 }, signal, headers: NO_STORE_HEADERS })
      : Promise.resolve(null),
    needPayments
      ? Promise.all([
          paymentApi.getDashboardSummary(signal).catch(() => null),
          paymentApi.getPaymentBatches({ page: 1, limit: 50, periodId: cycleId }, signal),
        ])
      : Promise.resolve(null),
    needCompliance
      ? statutoryApi.getStatutorySummary(cycleId)
      : Promise.resolve(null),
    needDepartments
      ? apiInstance.get("/api/v2/payroll/reports/department_payroll", {
          params: cycleId ? { periodId: cycleId } : undefined,
          signal,
          headers: NO_STORE_HEADERS,
        })
      : Promise.resolve(null),
    needPayslips
      ? apiInstance.get("/api/v1/payroll/admin/payslips", {
          params: cycleId ? { periodId: cycleId, limit: 1 } : { limit: 1 },
          signal,
          headers: NO_STORE_HEADERS,
        })
      : Promise.resolve(null),
    shouldFetchAuditLogs
      ? (async () => {
          // Deduplicate in-flight audit log requests
          if (auditLogInFlight) {
            return auditLogInFlight;
          }
          const fetchAuditLogs = apiInstance.get("/api/v1/payroll/security/audit", {
            params: { limit: 10 },
            signal,
            headers: NO_STORE_HEADERS,
          }).then((res) => {
            auditLogInFlight = null;
            return extractData<PayrollActivityLogItem[]>(res);
          }).catch((err) => {
            auditLogInFlight = null;
            throw err;
          });
          auditLogInFlight = fetchAuditLogs;
          return fetchAuditLogs;
        })()
      : Promise.resolve(null),
  ]);

  if (signal?.aborted) {
    throw new DOMException("Aborted", "AbortError");
  }

  // 1. Cycle details
  if (tasks[0].status === "fulfilled" && tasks[0].value) {
    const cycleObj = normalizePeriodEntity(extractData(tasks[0].value));
    if (cycleObj) {
      period = period ? { ...period, ...cycleObj } : cycleObj;
    }
  }

  // 2. Runs history & trends (exclude superseded/void runs; match activeRun strictly by cycleId)
  if (needRuns) {
    if (tasks[1].status === "fulfilled" && tasks[1].value) {
      const payload = extractData<unknown>(tasks[1].value);
      const rawArr = Array.isArray(payload)
        ? payload
        : Array.isArray((payload as RawRecord)?.items)
          ? ((payload as RawRecord).items as unknown[])
          : [];
      const validRuns = rawArr
        .map(normalizeRunItem)
        .filter((r) => !["void", "superseded", "cancelled"].includes(String(r.status).toLowerCase()));

      if (recentRuns.length === 0) {
        recentRuns = validRuns;
      }
      if (!activeRun && cycleId) {
        activeRun = validRuns.find((r) => r.periodId === cycleId) ?? null;
      }
      if (payrollTrends.length === 0 && validRuns.length > 0) {
        // Chronological order without duplicating cycles (prefer non-superseded regular runs first)
        const byPeriod = new Map<string, PayrollRun>();
        for (const r of validRuns) {
          const key = r.periodId || r.periodName || r.id;
          if (!byPeriod.has(key)) byPeriod.set(key, r);
        }
        payrollTrends = Array.from(byPeriod.values())
          .reverse()
          .map((r) => ({
            periodId: r.periodId || null,
            label: r.periodName || (r.runDate ? new Date(r.runDate).toLocaleDateString("en-IN", { month: "short", year: "2-digit" }) : "—"),
            grossPayroll: r.grossPayroll ?? null,
            netPayroll: r.netPayroll ?? null,
            totalDeductions: r.totalDeductions ?? null,
            employerContributions: r.employerContributions ?? r.employerCost ?? null,
            totalPayrollCost:
              r.grossPayroll !== null && (r.employerContributions ?? r.employerCost) !== null
                ? toRupees(
                    addPaise(
                      toPaise(r.grossPayroll),
                      toPaise((r.employerContributions ?? r.employerCost) as number)
                    )
                  )
                : null,
            runType: r.runType ?? null,
          }));
      }
    } else if (tasks[1].status === "rejected" && !isRequestCanceled(tasks[1].reason)) {
      const info = resolveDashboardHttpError(tasks[1].reason);
      sectionErrors.recentRuns = { status: info.status, message: info.message };
    }
  }

  // 3. Payment summary reconciliation from actual batches
  if (needPayments) {
    if (tasks[2].status === "fulfilled" && tasks[2].value) {
      const [globalSum, batchesRes] = tasks[2].value;
      const items = batchesRes?.items ?? [];
      if (items.length > 0) {
        let totalPayablePaise = 0;
        let paidPaise = 0;
        let outstandingPaise = 0;
        let failedPaise = 0;
        let heldPaise = 0;
        let processingPaise = 0;
        let fullyPaid = 0;
        let failedCount = 0;
        let pendingCount = 0;
        let reconciledBatches = 0;

        for (const b of items) {
          totalPayablePaise += b.payableAmountPaise ?? 0;
          paidPaise += b.paidAmountPaise ?? 0;
          outstandingPaise += b.outstandingAmountPaise ?? 0;
          failedPaise += b.failedAmountPaise ?? 0;
          heldPaise += b.heldAmountPaise ?? 0;
          processingPaise += b.pendingAmountPaise ?? 0;
          fullyPaid += b.paidCount ?? 0;
          failedCount += b.failedCount ?? 0;
          pendingCount += b.pendingCount ?? 0;
          if (b.status === "reconciled" || b.status === "closed") reconciledBatches += 1;
        }

        paymentSummary = {
          totalPayableAmount: toRupees(totalPayablePaise),
          paidAmount: toRupees(paidPaise),
          outstandingAmount: toRupees(outstandingPaise),
          failedAmount: toRupees(failedPaise),
          onHoldAmount: toRupees(heldPaise),
          processingAmount: toRupees(processingPaise),
          fullyPaidEmployees: fullyPaid,
          partiallyPaidEmployees: null,
          failedPaymentCount: failedCount,
          pendingPaymentCount: pendingCount,
          reconciliationStatus:
            reconciledBatches === items.length
              ? "Reconciled"
              : reconciledBatches > 0
                ? "Partially Reconciled"
                : "Pending Reconciliation",
          reconciliationPercentage: Math.round((reconciledBatches / items.length) * 100),
          batchCount: items.length,
        };
      } else if (globalSum) {
        paymentSummary = {
          totalPayableAmount: toRupees(globalSum.totalPayableAmountPaise),
          paidAmount: toRupees(globalSum.totalPaidAmountPaise),
          outstandingAmount: toRupees(globalSum.outstandingPaymentAmountPaise),
          failedAmount: toRupees(globalSum.totalFailedAmountPaise),
          onHoldAmount: toRupees(globalSum.totalHeldAmountPaise),
          processingAmount: null,
          fullyPaidEmployees: null,
          partiallyPaidEmployees: null,
          failedPaymentCount: globalSum.failedBatches ?? null,
          pendingPaymentCount: globalSum.awaitingApprovalBatches ?? null,
          reconciliationStatus:
            globalSum.totalBatches > 0
              ? `${Math.round(globalSum.reconciliationPercentage)}% Reconciled`
              : "No Batches",
          reconciliationPercentage: globalSum.reconciliationPercentage,
          batchCount: globalSum.totalBatches,
        };
      }
    } else if (tasks[2].status === "rejected" && !isRequestCanceled(tasks[2].reason)) {
      const info = resolveDashboardHttpError(tasks[2].reason);
      sectionErrors.paymentSummary = { status: info.status, message: info.message };
    }
  }

  // 4. Statutory compliance summary (supports both camelCase & snake_case backend serializers)
  if (needCompliance) {
    if (tasks[3].status === "fulfilled" && tasks[3].value) {
      const stat = asObj(tasks[3].value);
      if (stat) {
        const obligations: PayrollComplianceObligation[] = [];
        const pf = asObj(stat.pfTotals ?? stat.pf_totals);
        if (pf) {
          const ee = resolveMoney(pf, ["employeeContribution", "employee_contribution"], ["totalEmployeePfPaise", "total_employee_pf_paise"]);
          const er = resolveMoney(pf, ["employerContribution", "employer_contribution"], ["totalEmployerPfPaise", "total_employer_pf_paise"]);
          obligations.push({
            component: "PF",
            label: "Provident Fund (EPF / EPS)",
            employeeContribution: ee,
            employerContribution: er,
            totalLiability:
              ee !== null || er !== null
                ? toRupees(addPaise(toPaise(ee ?? 0), toPaise(er ?? 0)))
                : null,
            paymentStatus: toNullableString(pickFirst(pf.paymentStatus, pf.payment_status)),
            filingStatus: toNullableString(pickFirst(pf.filingStatus, pf.filing_status)),
          });
        }
        const esi = asObj(stat.esiTotals ?? stat.esi_totals);
        if (esi) {
          const ee = resolveMoney(esi, ["employeeContribution", "employee_contribution"], ["totalEmployeeEsiPaise", "total_employee_esi_paise"]);
          const er = resolveMoney(esi, ["employerContribution", "employer_contribution"], ["totalEmployerEsiPaise", "total_employer_esi_paise"]);
          obligations.push({
            component: "ESI",
            label: "Employee State Insurance",
            employeeContribution: ee,
            employerContribution: er,
            totalLiability:
              ee !== null || er !== null
                ? toRupees(addPaise(toPaise(ee ?? 0), toPaise(er ?? 0)))
                : null,
            paymentStatus: toNullableString(pickFirst(esi.paymentStatus, esi.payment_status)),
            filingStatus: toNullableString(pickFirst(esi.filingStatus, esi.filing_status)),
          });
        }
        const pt = asObj(stat.ptTotals ?? stat.pt_totals);
        if (pt) {
          const ptAmt = resolveMoney(pt, ["employeeContribution", "employee_contribution", "totalPt", "total_pt"], ["totalPtPaise", "total_pt_paise"]);
          obligations.push({
            component: "PT",
            label: "Professional Tax",
            employeeContribution: ptAmt,
            employerContribution: null,
            totalLiability: ptAmt,
            paymentStatus: toNullableString(pickFirst(pt.paymentStatus, pt.payment_status)),
            filingStatus: toNullableString(pickFirst(pt.filingStatus, pt.filing_status)),
          });
        }
        const tds = asObj(stat.tdsTotals ?? stat.tds_totals);
        if (tds) {
          const tdsAmt = resolveMoney(tds, ["employeeContribution", "employee_contribution", "totalTds", "total_tds"], ["totalTdsPaise", "total_tds_paise"]);
          obligations.push({
            component: "TDS",
            label: "Income Tax Deducted (TDS)",
            employeeContribution: tdsAmt,
            employerContribution: null,
            totalLiability: tdsAmt,
            paymentStatus: toNullableString(pickFirst(tds.paymentStatus, tds.payment_status)),
            filingStatus: toNullableString(pickFirst(tds.filingStatus, tds.filing_status)),
          });
        }
        complianceSummary = {
          financialYear: toNullableString(pickFirst(stat.financialYear, stat.financial_year)),
          overallStatus: toNullableString(pickFirst(stat.overallStatus, stat.overall_status)),
          obligations,
        };
      }
    } else if (tasks[3].status === "rejected" && !isRequestCanceled(tasks[3].reason)) {
      const info = resolveDashboardHttpError(tasks[3].reason);
      sectionErrors.complianceSummary = { status: info.status, message: info.message };
    }
  }

  // 5. Department breakdown
  if (needDepartments) {
    if (tasks[4].status === "fulfilled" && tasks[4].value) {
      const rep = asObj(extractData<unknown>(tasks[4].value));
      const rows = Array.isArray(rep?.rows)
        ? rep.rows
        : Array.isArray(rep?.items)
          ? rep.items
          : Array.isArray(rep)
            ? (rep as unknown[])
            : [];
      departmentBreakdown = normalizeDepartmentBreakdown(rows);
    } else if (tasks[4].status === "rejected" && !isRequestCanceled(tasks[4].reason)) {
      const info = resolveDashboardHttpError(tasks[4].reason);
      sectionErrors.departmentBreakdown = { status: info.status, message: info.message };
    }
  }

  // 6. Payslips summary
  if (needPayslips) {
    if (tasks[5].status === "fulfilled" && tasks[5].value) {
      const pData = asObj(extractData<unknown>(tasks[5].value));
      if (pData) {
        payslipSummary = normalizePayslipSummaryBlock(pData.summary ?? pData);
      }
    } else if (tasks[5].status === "rejected" && !isRequestCanceled(tasks[5].reason)) {
      const info = resolveDashboardHttpError(tasks[5].reason);
      sectionErrors.payslipSummary = { status: info.status, message: info.message };
    }
  }

  // 7. Audit logs
  if (needAuditLogs) {
    // Use cached audit logs if available
    if (cachedAuditLogs) {
      activityLogs = cachedAuditLogs;
    } else if (shouldFetchAuditLogs) {
      if (tasks[6].status === "fulfilled" && tasks[6].value) {
        const auditData = extractData<unknown>(tasks[6].value);
        const list = Array.isArray(auditData)
          ? auditData
          : Array.isArray((auditData as RawRecord)?.items)
            ? ((auditData as RawRecord).items as unknown[])
            : [];
        const fetchedLogs = list
          .map((entry) => asObj(entry))
          .filter((e): e is RawRecord => Boolean(e))
          .map((e, idx) => ({
            id: String(pickFirst(e.id, `audit-${idx}`)),
            actor: String(pickFirst(e.actorName, e.actor_name, e.userName, e.user_name, e.actor, "System")),
            action: String(pickFirst(e.action, e.event, "Payroll Audit Event")),
            timestamp: toNullableString(pickFirst(e.timestamp, e.createdAt, e.created_at)),
            entityLabel: toNullableString(pickFirst(e.entityLabel, e.entity_label, e.resource)),
          }));
        activityLogs = fetchedLogs;
        // Cache the fetched audit logs
        setCachedAuditLogs(cycleId, fetchedLogs);
      } else if (tasks[6].status === "rejected" && !isRequestCanceled(tasks[6].reason)) {
        const info = resolveDashboardHttpError(tasks[6].reason);
        // Don't retry on 500 errors - cache an empty result to prevent repeated fetches
        if (info.status === 500) {
          setCachedAuditLogs(cycleId, []);
        }
        sectionErrors.activityLogs = { status: info.status, message: info.message };
      }
    }
  }

  // 8. Run-level Approval & Validation details when activeRun is resolved
  if (activeRun?.id && (!approvalSummary || !issues)) {
    const runId = activeRun.id;
    const [valTask, appTask] = await Promise.allSettled([
      !issues
        ? apiInstance.get(`/api/v2/payroll/runs/${runId}/validation`, { signal, headers: NO_STORE_HEADERS })
        : Promise.resolve(null),
      !approvalSummary
        ? apiInstance.get(`/api/v2/payroll/runs/${runId}/approval`, { signal, headers: NO_STORE_HEADERS })
        : Promise.resolve(null),
    ]);

    if (valTask.status === "fulfilled" && valTask.value) {
      const v = asObj(extractData<unknown>(valTask.value));
      const allIssues = Array.isArray(v?.issues) ? v.issues.map(normalizeValidationIssueItem).filter((i) => !i.resolved) : [];
      issues = {
        errors: allIssues.filter((i) => ["error", "critical", "fatal"].includes(i.severity.toLowerCase()) || i.blocking),
        warnings: allIssues.filter((i) => !["error", "critical", "fatal"].includes(i.severity.toLowerCase()) && !i.blocking),
      };
    }

    if (appTask.status === "fulfilled" && appTask.value) {
      const a = asObj(extractData<unknown>(appTask.value));
      if (a) {
        approvalSummary = normalizeApprovalSummaryBlock(a.approval ?? a);
      }
    } else if (appTask.status === "rejected" && !isRequestCanceled(appTask.reason)) {
      const info = resolveDashboardHttpError(appTask.reason);
      sectionErrors.approvalSummary = { status: info.status, message: info.message };
    }
  }

  // Reconcile top summary KPI fields with settled payment/approval/validation metrics when primary left them null
  const reconciledSummary: PayrollSummaryMetrics = {
    ...base.summary,
    totalEmployeesPaid: base.summary.totalEmployeesPaid ?? paymentSummary?.fullyPaidEmployees ?? null,
    totalEmployeesPending: base.summary.totalEmployeesPending ?? paymentSummary?.pendingPaymentCount ?? null,
    pendingPayrollAmount: base.summary.pendingPayrollAmount ?? paymentSummary?.outstandingAmount ?? null,
    failedPaymentsCount: base.summary.failedPaymentsCount ?? paymentSummary?.failedPaymentCount ?? null,
    pendingApprovalsCount: base.summary.pendingApprovalsCount ?? approvalSummary?.pendingCount ?? null,
    payrollExceptionsCount:
      base.summary.payrollExceptionsCount ??
      (issues ? issues.errors.length + issues.warnings.length : null),
    payrollErrorCount: base.summary.payrollErrorCount ?? (issues ? issues.errors.length : null),
    payrollWarningCount: base.summary.payrollWarningCount ?? (issues ? issues.warnings.length : null),
  };

  return {
    ...base,
    period,
    activeRun,
    active_run: activeRun,
    summary: reconciledSummary,
    issues,
    recentRuns,
    payrollTrends,
    paymentSummary,
    approvalSummary,
    complianceSummary,
    departmentBreakdown,
    payslipSummary,
    activityLogs,
    sectionErrors: Object.keys(sectionErrors).length > 0 ? sectionErrors : undefined,
  };
}

/**
 * Fetch normalized enterprise payroll dashboard data via canonical `GET /api/v1/payroll/dashboard`.
 */
export async function getDashboard(
  monthOrOptions?: number | GetPayrollDashboardOptions,
  yearArg?: number
): Promise<PayrollDashboardData> {
  const opts: GetPayrollDashboardOptions =
    typeof monthOrOptions === "object" && monthOrOptions !== null
      ? monthOrOptions
      : { month: monthOrOptions, year: yearArg };

  const params: Record<string, string | number> = {};
  const cycleId = opts.cycleId || opts.periodId;
  if (cycleId) {
    params.cycle_id = cycleId;
    params.periodId = cycleId;
  }
  if (opts.month) params.month = opts.month;
  if (opts.year) params.year = opts.year;

  const cacheKey = JSON.stringify({
    cycleId: cycleId || "",
    month: opts.month || "",
    year: opts.year || "",
    hydrate: Boolean(opts.hydrateSections),
  });

  if (!opts.forceRefresh) {
    const cached = responseCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }
    const pending = inFlightRequests.get(cacheKey);
    if (pending && !opts.signal) {
      return pending;
    }
  }

  const executeFetch = async (): Promise<PayrollDashboardData> => {
    // Strictly canonical declared endpoint (`GET /api/v1/payroll/dashboard`)
    const res = await apiInstance.get("/api/v1/payroll/dashboard", {
      params: Object.keys(params).length > 0 ? params : undefined,
      signal: opts.signal,
      headers: NO_STORE_HEADERS,
      skipCache: true,
    });

    const unwrapped = extractData(res);
    const normalized = normalizePayrollDashboardPayload(unwrapped);
    const finalData = opts.hydrateSections
      ? await hydrateOperationalSections(normalized, opts)
      : normalized;

    responseCache.set(cacheKey, {
      expiresAt: Date.now() + CACHE_TTL_MS,
      data: finalData,
    });
    return finalData;
  };

  if (opts.signal) {
    return executeFetch();
  }

  const promise = executeFetch().finally(() => {
    inFlightRequests.delete(cacheKey);
  });
  inFlightRequests.set(cacheKey, promise);
  return promise;
}
