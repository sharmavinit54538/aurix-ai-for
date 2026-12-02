import apiInstance from "@/api/apiInstance";
import { generateIdempotencyKey } from "@/features/payroll/utils/idempotency";
import {
  getDashboard as canonicalGetDashboard,
  invalidatePayrollDashboardCache,
  type GetPayrollDashboardOptions,
} from "./payroll/dashboardApi";
import { normalizePayrollRunStatus } from "./payroll/normalizers/normalizeRunStatus";
import {
  normalizePayrollPayslipData,
  normalizePayslip,
  normalizePayslipHistoryItem,
} from "./payroll/normalizers/normalizePayslip";
import {
  formatPeriodLabel,
  pickFirst,
  resolveMonetaryField,
  toNullableNumber,
  toNullableString,
} from "./payroll/normalizers/payslipHelpers";
import type {
  PaymentBatch,
  PayrollDashboardData,
  PayrollEmployeeRecord,
  PayrollFinalizationData,
  PayrollPayslipData,
  PayrollPeriod,
  PayrollPreviewData,
  PayrollPreviewEmployee,
  PayrollReviewData,
  PayrollRun,
  PayrollRunStatus,
  PayrollRunStep,
  PayrollStatus,
  PayrollSummaryMetrics,
  PayrollValidationIssue,
  PayrollValidationSummary,
  PayslipHistoryItem,
  PayslipItem,
  SalaryComponent,
} from "./payroll/types";

export type {
  PaymentBatch,
  PayrollDashboardData,
  PayrollEmployeeRecord,
  PayrollFinalizationData,
  PayrollPayslipData,
  PayrollPeriod,
  PayrollPreviewData,
  PayrollPreviewEmployee,
  PayrollReviewData,
  PayrollRun,
  PayrollRunStatus,
  PayrollRunStep,
  PayrollStatus,
  PayrollSummaryMetrics,
  PayrollValidationIssue,
  PayrollValidationSummary,
  PayslipHistoryItem,
  PayslipItem,
  SalaryComponent,
};

function unwrapPayload<T = any>(res: any): T {
  if (res?.data?.data !== undefined) return res.data.data as T;
  return (res?.data ?? res) as T;
}

function normalizeSummary(raw: any): PayrollSummaryMetrics {
  const s = raw?.summary ?? raw ?? {};
  return {
    employeeCount: toNullableNumber(
      pickFirst(s.employeeCount, s.employee_count, s.total_employees, s.headcount)
    ),
    grossPayroll: resolveMonetaryField(
      pickFirst(s.grossPayroll, s.gross_payroll, s.total_gross),
      pickFirst(s.gross_payroll_paise, s.grossPayrollPaise)
    ),
    totalEarnings: resolveMonetaryField(
      pickFirst(s.totalEarnings, s.total_earnings, s.grossPayroll, s.gross_payroll),
      pickFirst(s.total_earnings_paise, s.totalEarningsPaise)
    ),
    totalDeductions: resolveMonetaryField(
      pickFirst(s.totalDeductions, s.total_deductions),
      pickFirst(s.total_deductions_paise, s.totalDeductionsPaise)
    ),
    netPayroll: resolveMonetaryField(
      pickFirst(s.netPayroll, s.net_payroll, s.total_net, s.total_net_pay),
      pickFirst(s.net_payroll_paise, s.netPayrollPaise)
    ),
    employerCost: resolveMonetaryField(
      pickFirst(s.employerCost, s.employer_cost, s.total_payroll_cost),
      pickFirst(s.employer_cost_paise, s.employerCostPaise)
    ),
  };
}

function normalizePeriod(raw: any): PayrollPeriod {
  const periodMonth = toNullableNumber(pickFirst(raw?.periodMonth, raw?.period_month, raw?.month));
  const periodYear = toNullableNumber(pickFirst(raw?.periodYear, raw?.period_year, raw?.year));
  return {
    id: String(pickFirst(raw?.id, raw?.cycleId, raw?.cycle_id, "")),
    name: formatPeriodLabel(raw?.name ?? raw?.period_name, periodMonth, periodYear),
    month: periodMonth ? String(periodMonth) : undefined,
    year: periodYear ?? undefined,
    periodMonth: periodMonth ?? undefined,
    periodYear: periodYear ?? undefined,
    startDate: String(pickFirst(raw?.startDate, raw?.start_date, "")),
    endDate: String(pickFirst(raw?.endDate, raw?.end_date, "")),
    payDate: toNullableString(pickFirst(raw?.payDate, raw?.pay_date)) ?? undefined,
    status: String(pickFirst(raw?.status, "Draft")),
    isCurrent: Boolean(pickFirst(raw?.isCurrent, raw?.is_current, false)),
    isLocked: Boolean(pickFirst(raw?.isLocked, raw?.is_locked, false)),
    attendanceLockedAt: toNullableString(pickFirst(raw?.attendanceLockedAt, raw?.attendance_locked_at)),
    totalEmployees: toNullableNumber(
      pickFirst(raw?.totalEmployees, raw?.total_employees, raw?.employeeCount, raw?.employee_count)
    ),
    employeeCount: toNullableNumber(
      pickFirst(raw?.employeeCount, raw?.employee_count, raw?.totalEmployees, raw?.total_employees)
    ),
    totalGrossPay: resolveMonetaryField(
      pickFirst(raw?.totalGrossPay, raw?.total_gross_pay),
      raw?.total_gross_pay_paise
    ),
    totalNetPay: resolveMonetaryField(
      pickFirst(raw?.totalNetPay, raw?.total_net_pay),
      raw?.total_net_pay_paise
    ),
    runId: toNullableString(pickFirst(raw?.runId, raw?.run_id)),
    remarks: toNullableString(raw?.remarks),
    createdAt: toNullableString(pickFirst(raw?.createdAt, raw?.created_at)),
    updatedAt: toNullableString(pickFirst(raw?.updatedAt, raw?.updated_at)),
  };
}

function normalizeValidationIssue(raw: any): PayrollValidationIssue {
  return {
    id: String(pickFirst(raw?.id, raw?.issueId, raw?.issue_id, "")),
    employeeId: toNullableString(pickFirst(raw?.employeeId, raw?.employee_id)) ?? undefined,
    employeeName: toNullableString(pickFirst(raw?.employeeName, raw?.employee_name)) ?? undefined,
    department: toNullableString(raw?.department) ?? undefined,
    severity: String(pickFirst(raw?.severity, "warning")),
    category: toNullableString(raw?.category) ?? undefined,
    component: toNullableString(raw?.component) ?? undefined,
    code: toNullableString(raw?.code) ?? undefined,
    message: toNullableString(pickFirst(raw?.message, raw?.description)) ?? undefined,
    description: toNullableString(pickFirst(raw?.description, raw?.message)) ?? undefined,
    blocking: raw?.blocking !== undefined ? Boolean(raw.blocking) : undefined,
    status: toNullableString(raw?.status) ?? undefined,
    resolved: raw?.resolved !== undefined ? Boolean(raw.resolved) : undefined,
    source: toNullableString(raw?.source) ?? undefined,
    resolution: toNullableString(raw?.resolution) ?? undefined,
    detectedAt: toNullableString(pickFirst(raw?.detectedAt, raw?.detected_at)) ?? undefined,
  };
}

function normalizePreviewEmployee(raw: any): PayrollPreviewEmployee {
  const earn = raw?.earnings && !Array.isArray(raw.earnings) ? raw.earnings : raw;
  const ded = raw?.deductions && !Array.isArray(raw.deductions) ? raw.deductions : raw;
  const empSrc = raw?.employee ?? {};

  return {
    id: String(pickFirst(raw?.id, raw?.payrollRecordId, raw?.payroll_record_id, "")),
    employeeId: String(pickFirst(raw?.employeeId, raw?.employee_id, empSrc?.id, empSrc?.employeeId, empSrc?.employee_id, "")),
    employeeCode: String(pickFirst(raw?.employeeCode, raw?.employee_code, empSrc?.employeeCode, empSrc?.employee_code, empSrc?.code, "EMP-" + String(pickFirst(raw?.employeeId, raw?.employee_id, empSrc?.id, "")).slice(-6))),
    name: String(pickFirst(raw?.name, raw?.employeeName, raw?.employee_name, empSrc?.name, empSrc?.fullName, empSrc?.full_name, "Employee")),
    email: toNullableString(pickFirst(raw?.email, empSrc?.email)),
    role: toNullableString(raw?.role) ?? undefined,
    department: toNullableString(pickFirst(raw?.department, empSrc?.department)),
    designation: toNullableString(pickFirst(raw?.designation, empSrc?.designation)),
    employmentStatus: toNullableString(pickFirst(raw?.employmentStatus, raw?.employment_status, empSrc?.employmentStatus, empSrc?.employment_status)),
    joiningDate: toNullableString(pickFirst(raw?.joiningDate, raw?.joining_date, empSrc?.joiningDate, empSrc?.joining_date)),
    location: toNullableString(pickFirst(raw?.location, empSrc?.location, empSrc?.workLocation, empSrc?.work_location)),
    periodName: toNullableString(pickFirst(raw?.periodName, raw?.period_name)),
    runStatus: toNullableString(pickFirst(raw?.runStatus, raw?.run_status)),
    financialYear: toNullableString(pickFirst(raw?.financialYear, raw?.financial_year)),
    status: String(pickFirst(raw?.status, "Processed")),
    validationStatus: toNullableString(pickFirst(raw?.validationStatus, raw?.validation_status)) ?? undefined,
    issuesCount: toNullableNumber(pickFirst(raw?.issuesCount, raw?.issues_count)) ?? undefined,
    grossEarnings: resolveMonetaryField(
      pickFirst(raw?.grossEarnings, raw?.gross_earnings, raw?.gross, earn?.grossEarnings, earn?.gross_earnings),
      pickFirst(raw?.gross_paise, raw?.grossEarningsPaise, earn?.gross_earnings_paise)
    ),
    totalDeductions: resolveMonetaryField(
      pickFirst(raw?.totalDeductions, raw?.total_deductions, ded?.totalDeductions, ded?.total_deductions),
      pickFirst(raw?.total_deductions_paise, raw?.totalDeductionsPaise, ded?.total_deductions_paise)
    ),
    netPay: resolveMonetaryField(
      pickFirst(raw?.netPay, raw?.net_pay),
      pickFirst(raw?.net_pay_paise, raw?.netPayPaise)
    ),
    employerContribution: resolveMonetaryField(
      pickFirst(raw?.employerContribution, raw?.employer_contribution),
      raw?.employer_contribution_paise
    ),
    basicSalary: resolveMonetaryField(
      pickFirst(raw?.basicSalary, earn?.basic, raw?.basic),
      earn?.basic_paise
    ),
    attendance: raw?.attendance ?? null,
    earnings: raw?.earnings ?? null,
    deductions: raw?.deductions ?? null,
    statutory: raw?.statutory ?? null,
    bankInfo: raw?.bankInfo ?? raw?.bank_info ?? null,
    salaryStructure: raw?.salaryStructure ?? raw?.salary_structure ?? null,
    ytd: raw?.ytd ?? null,
    previousComparison: raw?.previousComparison ?? raw?.previous_comparison ?? null,
    issues: Array.isArray(raw?.issues) ? raw.issues.map(normalizeValidationIssue) : undefined,
    audit: raw?.audit ?? null,
    avatarUrl: toNullableString(pickFirst(raw?.avatarUrl, raw?.avatar_url, empSrc?.avatarUrl, empSrc?.avatar_url, empSrc?.profileImage, empSrc?.profile_image)),
  };
}

/**
 * Canonical Enterprise Payroll Dashboard fetcher.
 * Delegates exclusively to `dashboardApi.getDashboard` (`GET /api/v1/payroll/dashboard`).
 * Eliminates duplicate `/api/v2/payroll/dashboard` calls and synthetic fallbacks.
 */
export const getPayrollDashboard = async (
  monthOrOptions?: number | GetPayrollDashboardOptions,
  year?: number
): Promise<PayrollDashboardData> => {
  return canonicalGetDashboard(monthOrOptions, year);
};

export { invalidatePayrollDashboardCache };

/**
 * Verified in OpenAPI: `GET /api/v2/payroll/cycles`
 */
export const getPayrollPeriods = async (params?: {
  page?: number;
  limit?: number;
  status?: string;
  year?: number;
  month?: number;
  search?: string;
  signal?: AbortSignal;
}): Promise<PayrollPeriod[]> => {
  const { signal, ...query } = params ?? {};
  const res = await apiInstance.get("/api/v2/payroll/cycles", {
    params: { limit: 100, ...query },
    signal,
    headers: { "Cache-Control": "no-store" },
  });
  const d = unwrapPayload<any>(res);
  const rawList = Array.isArray(d) ? d : Array.isArray(d?.items) ? d.items : [];
  return rawList.map(normalizePeriod);
};

/**
 * Verified in OpenAPI: `GET /api/v2/payroll/cycles` (paginated wrapper)
 */
export const getPeriodsList = async (params?: {
  page?: number;
  limit?: number;
  status?: string;
  year?: number;
  search?: string;
}): Promise<{
  items: PayrollPeriod[];
  total: number;
  page: number;
  totalPages: number;
}> => {
  const res = await apiInstance.get("/api/v2/payroll/cycles", { params });
  const d = unwrapPayload<any>(res);
  const rawList = Array.isArray(d) ? d : Array.isArray(d?.items) ? d.items : [];
  const items = rawList.map(normalizePeriod);
  const total = toNullableNumber(d?.total) ?? items.length;
  const limit = params?.limit || 10;
  const page = toNullableNumber(d?.page) ?? params?.page ?? 1;
  const totalPages = toNullableNumber(d?.totalPages ?? d?.total_pages) ?? Math.max(1, Math.ceil(total / limit));
  return { items, total, page, totalPages };
};

export const getPayrollRun = async (runId: string): Promise<PayrollRun> => {
  const res = await apiInstance.get(`/api/v2/payroll/runs/${runId}`);
  return unwrapPayload<PayrollRun>(res);
};

/**
 * Verified in OpenAPI: `GET /api/v2/payroll/runs/{runId}/employees`
 */
export const getPayrollRunEmployees = async (
  runId: string,
  params?: {
    page?: number;
    limit?: number;
    search?: string;
    department?: string;
    validationStatus?: string;
    sortBy?: string;
    sortDir?: "asc" | "desc";
  }
): Promise<{
  items: PayrollPreviewEmployee[];
  total: number;
  totalPages: number;
}> => {
  const res = await apiInstance.get(`/api/v2/payroll/runs/${runId}/employees`, {
    params,
  });
  const d = unwrapPayload<any>(res);
  const rawList = Array.isArray(d) ? d : Array.isArray(d?.items) ? d.items : [];
  const items = rawList.map(normalizePreviewEmployee);
  const total = toNullableNumber(d?.total) ?? items.length;
  const limit = params?.limit || 25;
  const totalPages =
    toNullableNumber(d?.totalPages ?? d?.total_pages) ?? Math.max(1, Math.ceil(total / limit));
  return { items, total, totalPages };
};

/**
 * Verified in OpenAPI: `GET /api/v2/payroll/runs/{runId}/validation-issues`
 */
export const getPayrollValidationIssues = async (
  runId: string
): Promise<PayrollValidationIssue[]> => {
  const res = await apiInstance.get(`/api/v2/payroll/runs/${runId}/validation-issues`);
  const d = unwrapPayload<any>(res);
  const rawList = Array.isArray(d) ? d : Array.isArray(d?.items) ? d.items : [];
  return rawList.map(normalizeValidationIssue);
};

/**
 * Verified in OpenAPI: `GET /api/v1/payroll/payslips`.
 */
export const getPayslips = async (
  params?: Record<string, unknown>
): Promise<PayslipItem[]> => {
  const res = await apiInstance.get("/api/v1/payroll/payslips", { params });
  const d = unwrapPayload<any>(res);
  return Array.isArray(d) ? d : Array.isArray(d?.items) ? d.items : [];
};

/**
 * Verified in OpenAPI: `GET /api/v2/payroll/payment-batches`
 */
export const getPaymentBatches = async (): Promise<PaymentBatch[]> => {
  const res = await apiInstance.get("/api/v2/payroll/payment-batches");
  const d = unwrapPayload<any>(res);
  return Array.isArray(d) ? d : Array.isArray(d?.items) ? d.items : [];
};

export const payrollApi = {
  getPayrollDashboard,
  getDashboard: getPayrollDashboard,
  getPayrollPeriods,
  getPeriods: getPayrollPeriods,
  async getPeriodRunCounts(periodId: string, signal: AbortSignal) {
    const response = await apiInstance.get("/api/v2/payroll/runs", { signal });
    const runs = unwrapPayload<Array<{ period_id: string; run_number: string; total_employees: number | null }>>(response);
    return runs.filter((run) => run.period_id === periodId);
  },
  getPeriodsList,

  /**
   * `POST /api/v2/payroll/cycles` (app/api/v2/payroll/cycles.py).
   */
  createPeriod: async (data: {
    name: string;
    startDate: string;
    endDate: string;
    payDate?: string;
    periodMonth?: number;
    periodYear?: number;
    remarks?: string;
  }): Promise<PayrollPeriod> => {
    const res = await apiInstance.post("/api/v2/payroll/cycles", data, {
      headers: { "Idempotency-Key": generateIdempotencyKey() },
    });
    return normalizePeriod(unwrapPayload(res));
  },

  /**
   * `POST /api/v2/payroll/cycles/{cycleId}/lock` (app/api/v2/payroll/cycles.py).
   */
  lockPeriod: async (cycleId: string, reason?: string) => {
    const res = await apiInstance.post(`/api/v2/payroll/cycles/${cycleId}/lock`, { reason }, {
      headers: { "Idempotency-Key": generateIdempotencyKey() },
    });
    return unwrapPayload(res);
  },

  lockAttendance: async (cycleId: string): Promise<PayrollPeriod> => {
    const res = await apiInstance.post(`/api/v2/payroll/cycles/${cycleId}/lock-attendance`, {}, {
      headers: { "Idempotency-Key": generateIdempotencyKey() },
    });
    return normalizePeriod(unwrapPayload(res));
  },

  unlockAttendance: async (cycleId: string, reason: string): Promise<PayrollPeriod> => {
    const res = await apiInstance.post(`/api/v2/payroll/cycles/${cycleId}/unlock-attendance`, { reason }, {
      headers: { "Idempotency-Key": generateIdempotencyKey() },
    });
    return normalizePeriod(unwrapPayload(res));
  },

  /**
   * Verified in OpenAPI: `POST /api/v2/payroll/cycles/{cycleId}/reopen`
   */
  reopenPeriod: async (cycleId: string, reason?: string) => {
    const res = await apiInstance.post(`/api/v2/payroll/cycles/${cycleId}/reopen`, { reason });
    invalidatePayrollDashboardCache();
    return unwrapPayload(res);
  },

  /**
   * Verified in OpenAPI: `POST /api/v2/payroll/cycles/{cycleId}/void`
   */
  voidPeriod: async (cycleId: string, reason?: string) => {
    const res = await apiInstance.post(`/api/v2/payroll/cycles/${cycleId}/void`, { reason });
    invalidatePayrollDashboardCache();
    return unwrapPayload(res);
  },

  getPayrollRun,
  getRun: getPayrollRun,

  /**
   * Verified in OpenAPI: `POST /api/v2/payroll/runs` -> optional `POST /api/v2/payroll/runs/{runId}/process`
   * Follows backend state machine: if a newly created run is still in Draft/Created state,
   * triggers provisional calculation explicitly without double-triggering active runs.
   */
  runPayroll: async (
    periodId: string,
    options?: { idempotencyKey?: string; processImmediately?: boolean }
  ): Promise<{ runId?: string; message?: string; status?: string }> => {
    const baseKey = options?.idempotencyKey || generateIdempotencyKey();
    const res = await apiInstance.post(
      "/api/v2/payroll/runs",
      { periodId },
      {
        headers: {
          "Idempotency-Key": baseKey,
          "Cache-Control": "no-store",
        },
      }
    );
    const d = unwrapPayload<any>(res) ?? {};
    const runId = pickFirst(d.runId, d.run_id, d.id);
    let status = toNullableString(d.status) ?? undefined;
    let message = toNullableString(d.message) ?? undefined;

    const shouldStartProcessing =
      options?.processImmediately !== false &&
      Boolean(runId) &&
      (!status || ["draft", "created", "initialized", "pending"].includes(status.toLowerCase()));

    if (shouldStartProcessing && runId) {
      const procRes = await apiInstance.post(
        `/api/v2/payroll/runs/${runId}/process`,
        {},
        {
          headers: {
            "Idempotency-Key": `${baseKey}:process`,
            "Cache-Control": "no-store",
          },
        }
      );
      const procData = unwrapPayload<any>(procRes) ?? {};
      status = toNullableString(procData.status) ?? status ?? "Processing";
      message = toNullableString(procData.message) ?? message;
    }

    invalidatePayrollDashboardCache();
    return {
      runId,
      message,
      status,
    };
  },

  /** GET /api/v2/payroll/runs/{runId}/generation-status for async calculation progress. */
  getPayrollRunStatus: async (runId: string, jobId?: string): Promise<PayrollRunStatus> => {
    const res = await apiInstance.get(`/api/v2/payroll/runs/${runId}/generation-status`, {
      params: jobId ? { job_id: jobId } : undefined,
      headers: { "Cache-Control": "no-store" },
      skipCache: true,
    });
    const d = unwrapPayload<any>(res) ?? {};
    return normalizePayrollRunStatus(runId, d);
  },

  /**
   * UNVERIFIED IN OPENAPI: `POST /api/v2/payroll/runs/{runId}/cancel`
   */
  cancelPayrollRun: async (runId: string): Promise<{ message?: string }> => {
    const res = await apiInstance.post(`/api/v2/payroll/runs/${runId}/cancel`, {});
    return unwrapPayload(res) ?? {};
  },

  /**
   * `POST /api/v2/payroll/runs/{runId}/retry` (app/api/v2/payroll/runs.py).
   */
  retryPayrollRun: async (runId: string): Promise<{ message?: string }> => {
    const res = await apiInstance.post(`/api/v2/payroll/runs/${runId}/retry`, {}, {
      headers: { "Idempotency-Key": generateIdempotencyKey() },
    });
    return unwrapPayload(res) ?? {};
  },

  /**
   * `POST /api/v2/payroll/runs/{runId}/recalculate` (app/api/v2/payroll/runs.py).
   */
  recalculatePayroll: async (runId: string): Promise<{ message?: string }> => {
    const res = await apiInstance.post(`/api/v2/payroll/runs/${runId}/recalculate`, {}, {
      headers: { "Idempotency-Key": generateIdempotencyKey() },
    });
    return unwrapPayload(res) ?? {};
  },

  /**
   * Verified in OpenAPI: `GET /api/v2/payroll/runs/{runId}/preview`
   */
  getPayrollPreview: async (runId: string): Promise<PayrollPreviewData> => {
    const res = await apiInstance.get(`/api/v2/payroll/runs/${runId}/preview`);
    const d = unwrapPayload<any>(res) ?? {};
    return {
      runId: String(pickFirst(d.runId, d.run_id, d.id, runId)),
      periodId: toNullableString(pickFirst(d.periodId, d.period_id, d.cycleId)) ?? undefined,
      periodName: toNullableString(pickFirst(d.periodName, d.period_name)) ?? undefined,
      status: String(pickFirst(d.status, "Unknown")),
      lastCalculatedAt: toNullableString(pickFirst(d.lastCalculatedAt, d.last_calculated_at)),
      summary: normalizeSummary(d),
      validation: d.validation
        ? {
            status: d.validation.status,
            totalIssues: d.validation.totalIssues,
            errorsCount: d.validation.errorsCount,
            warningsCount: d.validation.warningsCount,
            errors: Array.isArray(d.validation.errors)
              ? d.validation.errors.map(normalizeValidationIssue)
              : [],
            warnings: Array.isArray(d.validation.warnings)
              ? d.validation.warnings.map(normalizeValidationIssue)
              : [],
          }
        : null,
      employees: Array.isArray(d.employees) ? d.employees.map(normalizePreviewEmployee) : undefined,
    };
  },

  getPayrollRunEmployees,
  getRunEmployees: getPayrollRunEmployees,

  /**
   * Verified in OpenAPI: `GET /api/v2/payroll/runs/{runId}/employees/{employeeId}`
   */
  getRunEmployeeDetail: async (
    runId: string,
    employeeId: string
  ): Promise<PayrollPreviewEmployee> => {
    const res = await apiInstance.get(
      `/api/v2/payroll/runs/${runId}/employees/${employeeId}`
    );
    return normalizePreviewEmployee(unwrapPayload(res));
  },

  getPayrollValidationIssues,
  getValidationIssues: getPayrollValidationIssues,

  /**
   * Verified in OpenAPI: `GET /api/v2/payroll/runs/{runId}/validation`
   */
  getPayrollValidation: async (runId: string): Promise<PayrollValidationSummary> => {
    const res = await apiInstance.get(`/api/v2/payroll/runs/${runId}/validation`);
    const d = unwrapPayload<any>(res) ?? {};
    const issuesRaw = Array.isArray(d.issues) ? d.issues : [];
    return {
      runId: String(pickFirst(d.runId, d.run_id, runId)),
      periodId: toNullableString(pickFirst(d.periodId, d.period_id)) ?? undefined,
      periodName: toNullableString(pickFirst(d.periodName, d.period_name)) ?? undefined,
      status: toNullableString(d.status) ?? undefined,
      totalIssues: toNullableNumber(pickFirst(d.totalIssues, d.total_issues)) ?? issuesRaw.length,
      errorsCount: toNullableNumber(pickFirst(d.errorsCount, d.errors_count, d.criticalIssues)) ?? 0,
      warningsCount: toNullableNumber(pickFirst(d.warningsCount, d.warnings_count, d.warnings)) ?? 0,
      infoCount: toNullableNumber(pickFirst(d.infoCount, d.info_count)) ?? 0,
      blockingCount: toNullableNumber(pickFirst(d.blockingCount, d.blocking_count)) ?? undefined,
      affectedEmployeesCount:
        toNullableNumber(pickFirst(d.affectedEmployeesCount, d.affected_employees_count)) ??
        undefined,
      lastValidatedAt: toNullableString(pickFirst(d.lastValidatedAt, d.last_validated_at)),
      issues: issuesRaw.map(normalizeValidationIssue),
    };
  },

  /**
   * Verified in OpenAPI: `POST /api/v2/payroll/runs/{runId}/validate`
   */
  runPayrollValidation: async (runId: string): Promise<{ message?: string }> => {
    const res = await apiInstance.post(`/api/v2/payroll/runs/${runId}/validate`, {});
    return unwrapPayload(res) ?? {};
  },

  /**
   * Verified in OpenAPI: `POST /api/v2/payroll/runs/{runId}/revalidate`
   */
  revalidateRun: async (runId: string) => {
    const res = await apiInstance.post(`/api/v2/payroll/runs/${runId}/revalidate`, {});
    return unwrapPayload(res);
  },

  /** POST /api/v2/payroll/runs/{runId}/submit-for-approval (PROCESSED -> PENDING_APPROVAL). */
  submitPayrollForApproval: async (runId: string) => {
    const res = await apiInstance.post(`/api/v2/payroll/runs/${runId}/submit-for-approval`, {}, {
      headers: { "Idempotency-Key": generateIdempotencyKey() },
    });
    invalidatePayrollDashboardCache();
    return unwrapPayload(res);
  },

  /** POST /api/v2/payroll/runs/{runId}/send-back. */
  sendBackPayroll: async (runId: string, payload: { reason: string; comments?: string }) => {
    const res = await apiInstance.post(`/api/v2/payroll/runs/${runId}/send-back`, payload, {
      headers: { "Idempotency-Key": generateIdempotencyKey() },
    });
    invalidatePayrollDashboardCache();
    return unwrapPayload(res);
  },

  /** POST /api/v2/payroll/runs/{runId}/lock (APPROVED -> LOCKED). */
  lockPayrollRun: async (runId: string, payload?: { notes?: string; lock?: boolean }) => {
    const res = await apiInstance.post(`/api/v2/payroll/runs/${runId}/lock`, payload ?? { lock: true }, {
      headers: { "Idempotency-Key": generateIdempotencyKey() },
    });
    invalidatePayrollDashboardCache();
    return unwrapPayload(res);
  },

  /** POST /api/v2/payroll/runs/{runId}/mark-paid (LOCKED -> PAID). */
  markPayrollRunPaid: async (runId: string) => {
    const res = await apiInstance.post(`/api/v2/payroll/runs/${runId}/mark-paid`, {}, {
      headers: { "Idempotency-Key": generateIdempotencyKey() },
    });
    invalidatePayrollDashboardCache();
    return unwrapPayload(res);
  },

  /**
   * Verified in OpenAPI: `GET /api/v2/payroll/runs/{runId}/review`
   */
  getPayrollReview: async (runId: string): Promise<PayrollReviewData> => {
    const res = await apiInstance.get(`/api/v2/payroll/runs/${runId}/review`);
    const d = unwrapPayload<any>(res) ?? {};
    return {
      runId: String(pickFirst(d.runId, d.run_id, runId)),
      periodId: toNullableString(pickFirst(d.periodId, d.period_id)) ?? undefined,
      periodName: toNullableString(pickFirst(d.periodName, d.period_name)) ?? undefined,
      status: String(pickFirst(d.status, d.summary?.status, d.summary?.run_status, "Unknown")),
      lastUpdatedAt: toNullableString(pickFirst(d.lastUpdatedAt, d.last_updated_at)),
      summary: normalizeSummary(d),
      validation: d.validation ?? null,
      approval: d.approval ?? null,
      auditLog: Array.isArray(d.auditLog ?? d.audit_log) ? d.auditLog ?? d.audit_log : undefined,
    };
  },

  /**
   * Verified in OpenAPI: `POST /api/v2/payroll/runs/{runId}/approve`
   */
  approvePayroll: async (
    runId: string,
    payload?: { comments?: string }
  ): Promise<{ message?: string }> => {
    const res = await apiInstance.post(
      `/api/v2/payroll/runs/${runId}/approve`,
      payload ?? {},
      {
        headers: { "Idempotency-Key": generateIdempotencyKey() },
      }
    );
    invalidatePayrollDashboardCache();
    return unwrapPayload(res) ?? {};
  },

  /**
   * Verified in OpenAPI: `POST /api/v2/payroll/runs/{runId}/reject`
   */
  rejectPayroll: async (
    runId: string,
    payload: { reason: string; comments?: string }
  ): Promise<{ message?: string }> => {
    const res = await apiInstance.post(`/api/v2/payroll/runs/${runId}/reject`, payload, {
      headers: { "Idempotency-Key": generateIdempotencyKey() },
    });
    invalidatePayrollDashboardCache();
    return unwrapPayload(res) ?? {};
  },

  /**
   * Verified in OpenAPI: `GET /api/v2/payroll/runs/{runId}/finalization`
   */
  getPayrollFinalization: async (runId: string): Promise<PayrollFinalizationData> => {
    const res = await apiInstance.get(`/api/v2/payroll/runs/${runId}/finalization`);
    const d = unwrapPayload<any>(res) ?? {};
    return {
      runId: String(pickFirst(d.runId, d.run_id, runId)),
      periodId: toNullableString(pickFirst(d.periodId, d.period_id)) ?? undefined,
      periodName: toNullableString(pickFirst(d.periodName, d.period_name)) ?? undefined,
      status: String(pickFirst(d.status, "Unknown")),
      isFinalized: Boolean(pickFirst(d.isFinalized, d.is_finalized, false)),
      isLocked: Boolean(pickFirst(d.isLocked, d.is_locked, false)),
      approvalStatus: toNullableString(pickFirst(d.approvalStatus, d.approval_status)),
      lastUpdatedAt: toNullableString(pickFirst(d.lastUpdatedAt, d.last_updated_at)),
      summary: normalizeSummary(d),
      validation: d.validation ?? null,
      approval: d.approval ?? null,
      finalization: d.finalization ?? null,
    };
  },

  /**
   * Verified in OpenAPI: `POST /api/v2/payroll/runs/{runId}/finalize`
   */
  finalizePayroll: async (
    runId: string,
    payload?: { notes?: string; lock?: boolean }
  ): Promise<{ message?: string }> => {
    const res = await apiInstance.post(
      `/api/v2/payroll/runs/${runId}/finalize`,
      payload ?? {},
      {
        headers: { "Idempotency-Key": generateIdempotencyKey() },
      }
    );
    invalidatePayrollDashboardCache();
    return unwrapPayload(res) ?? {};
  },

  /**
   * Verified in OpenAPI: `GET /api/v2/payroll/payslips/{runId}/{employeeId}`
   * Normalized with `normalizePayslip` to preserve exact backend values.
   */
  getPayslip: async (
    runId: string,
    employeeId: string
  ): Promise<PayrollPayslipData | null> => {
    const res = await apiInstance.get(
      `/api/v2/payroll/payslips/${runId}/${employeeId}`
    );
    const data = unwrapPayload<unknown>(res);
    return data && typeof data === "object"
      ? normalizePayrollPayslipData(runId, employeeId, data)
      : normalizePayslip(data);
  },

  /**
   * Verified in OpenAPI: `GET /api/v2/payroll/runs/{runId}/employees/{employeeId}/payslip/download`
   */
  downloadPayslip: async (runId: string, employeeId: string): Promise<Blob> => {
    const res = await apiInstance.get(
      `/api/v2/payroll/runs/${runId}/employees/${employeeId}/payslip/download`,
      { responseType: "blob" }
    );
    return res.data as Blob;
  },

  /**
   * Verified in OpenAPI: `GET /api/v2/payroll/my-payslips`
   */
  getMyPayslips: async (params?: {
    page?: number;
    limit?: number;
  }): Promise<{ items: PayslipHistoryItem[]; total: number }> => {
    const res = await apiInstance.get("/api/v2/payroll/my-payslips", { params });
    const d = unwrapPayload<any>(res);
    const rawList = Array.isArray(d) ? d : Array.isArray(d?.items) ? d.items : [];
    const items = rawList.map(normalizePayslipHistoryItem);
    return { items, total: toNullableNumber(d?.total) ?? items.length };
  },

  /** Organization payslip list. The backend scopes this endpoint to the caller's tenant. */
  getOrganizationPayslips: async (): Promise<{ items: PayslipHistoryItem[]; total: number }> => {
    const res = await apiInstance.get("/api/v1/payroll/payslips");
    const d = unwrapPayload<any>(res);
    const rawList = Array.isArray(d) ? d : Array.isArray(d?.items) ? d.items : Array.isArray(d?.records) ? d.records : Array.isArray(d?.payslips) ? d.payslips : [];
    const items = rawList.map(normalizePayslipHistoryItem);
    return { items, total: toNullableNumber(d?.total) ?? items.length };
  },

  /** Download the issued document by its immutable payslip ID. */
  downloadPayslipById: async (id: string): Promise<Blob> => {
    const res = await apiInstance.get(`/api/v1/payroll/payslips/${encodeURIComponent(id)}/pdf`, { responseType: "blob" });
    return res.data as Blob;
  },

  /** Explicit, RBAC protected versioned reissue; existing documents remain in history. */
  regeneratePayslipById: async (id: string): Promise<void> => {
    await apiInstance.post(`/api/v1/payroll/payslips/${encodeURIComponent(id)}/regenerate`);
  },

  /**
   * Verified in OpenAPI: `GET /api/v2/payroll/employees/{employeeId}/payslips`
   */
  getEmployeePayslipHistory: async (
    employeeId: string,
    params?: { page?: number; limit?: number }
  ): Promise<{ items: PayslipHistoryItem[]; total: number }> => {
    const res = await apiInstance.get(
      `/api/v2/payroll/employees/${employeeId}/payslips`,
      { params }
    );
    const d = unwrapPayload<any>(res);
    const rawList = Array.isArray(d) ? d : Array.isArray(d?.items) ? d.items : [];
    const items = rawList.map(normalizePayslipHistoryItem);
    return { items, total: toNullableNumber(d?.total) ?? items.length };
  },

  getPayslips,

  /**
   * Verified in OpenAPI: `GET /api/v1/payroll/payslips/{payslip_id}`
   */
  getPayslipById: async (id: string): Promise<PayrollPayslipData | null> => {
    const res = await apiInstance.get(`/api/v1/payroll/payslips/${encodeURIComponent(id)}`);
    return normalizePayslip(unwrapPayload(res));
  },

  getPaymentBatches,

};

export default payrollApi;
