import type { PayrollPeriod } from "./periodTypes";
import type {
  PayrollStatus,
  PayrollReadiness,
  PayrollIssues,
  PayrollRun,
} from "./runTypes";

export interface PayrollSummary {
  employeeCount: number | null;
  totalEmployees?: number | null;
  totalEmployeesPaid?: number | null;
  totalEmployeesPending?: number | null;
  grossPayroll: number | null;
  totalEarnings?: number | null;
  totalDeductions: number | null;
  netPayroll: number | null;
  employerContributions?: number | null;
  employerCost: number | null;
  totalPayrollCost?: number | null;
  pendingPayrollAmount?: number | null;
  payrollExceptionsCount?: number | null;
  payrollErrorCount?: number | null;
  payrollWarningCount?: number | null;
  failedPaymentsCount?: number | null;
  pendingApprovalsCount?: number | null;
  averageSalary?: number | null;
}

export interface PayrollPaymentSummary {
  totalPayableAmount: number | null;
  paidAmount: number | null;
  outstandingAmount: number | null;
  failedAmount: number | null;
  onHoldAmount: number | null;
  processingAmount: number | null;
  fullyPaidEmployees: number | null;
  partiallyPaidEmployees: number | null;
  failedPaymentCount: number | null;
  pendingPaymentCount: number | null;
  reconciliationStatus: string | null;
  reconciliationPercentage?: number | null;
  batchCount?: number | null;
}

export interface PayrollApprovalSummary {
  pendingCount: number | null;
  approvedCount: number | null;
  rejectedCount: number | null;
  sentBackCount: number | null;
  currentStage?: string | null;
  approverRole?: string | null;
  pendingDurationHours?: number | null;
  recentActivity?: Array<{
    actorName?: string | null;
    actorRole?: string | null;
    action: string;
    timestamp?: string | null;
    comments?: string | null;
  }>;
}

export interface PayrollComplianceObligation {
  component: string;
  label: string;
  employeeContribution: number | null;
  employerContribution: number | null;
  totalLiability: number | null;
  paymentStatus: string | null;
  filingStatus: string | null;
  dueDate?: string | null;
  overdue?: boolean | null;
}

export interface PayrollComplianceSummary {
  financialYear?: string | null;
  overallStatus?: string | null;
  obligations: PayrollComplianceObligation[];
}

export interface PayrollPayslipSummary {
  eligibleEmployees: number | null;
  generatedCount: number | null;
  pendingCount: number | null;
  failedCount: number | null;
  publishedCount: number | null;
  lastGeneratedAt?: string | null;
}

export interface PayrollDepartmentBreakdownItem {
  departmentId?: string | null;
  departmentName: string;
  employeeCount: number | null;
  grossPayroll: number | null;
  totalDeductions: number | null;
  netPayroll: number | null;
  employerContributions: number | null;
  totalPayrollCost: number | null;
  percentageShare: number | null;
  isUnassigned?: boolean;
}

export interface PayrollTrendPoint {
  periodId?: string | null;
  label: string;
  month?: number | null;
  year?: number | null;
  grossPayroll: number | null;
  netPayroll: number | null;
  totalDeductions: number | null;
  employerContributions: number | null;
  totalPayrollCost: number | null;
  runType?: string | null;
}

export interface PayrollDashboardAlert {
  id: string;
  severity: "critical" | "error" | "warning" | "info" | string;
  title: string;
  message?: string | null;
  timestamp?: string | null;
  relatedEntity?: string | null;
  route?: string | null;
}

export interface PayrollDeadlineItem {
  id: string;
  title: string;
  dueDate: string;
  status?: string | null;
  category?: string | null;
  overdue?: boolean | null;
  route?: string | null;
}

export interface PayrollActivityLogItem {
  id: string;
  actor: string;
  action: string;
  timestamp: string | null;
  entityLabel?: string | null;
  route?: string | null;
}

export type PayrollDashboardSectionKey =
  | "readiness"
  | "paymentSummary"
  | "approvalSummary"
  | "complianceSummary"
  | "payslipSummary"
  | "departmentBreakdown"
  | "payrollTrends"
  | "recentRuns"
  | "alerts"
  | "activityLogs";

export interface PayrollDashboardSectionError {
  status?: number;
  message: string;
}

export interface PayrollDashboardData {
  period: PayrollPeriod | null;
  activeRun?: PayrollRun | null;
  active_run?: PayrollRun | null;
  summary: PayrollSummary | null;
  status: PayrollStatus | null;
  readiness: PayrollReadiness | null;
  issues: PayrollIssues | null;
  recentRuns: PayrollRun[] | null;
  paymentSummary?: PayrollPaymentSummary | null;
  approvalSummary?: PayrollApprovalSummary | null;
  complianceSummary?: PayrollComplianceSummary | null;
  payslipSummary?: PayrollPayslipSummary | null;
  departmentBreakdown?: PayrollDepartmentBreakdownItem[];
  payrollTrends?: PayrollTrendPoint[];
  upcomingDeadlines?: PayrollDeadlineItem[];
  alerts?: PayrollDashboardAlert[];
  activityLogs?: PayrollActivityLogItem[];
  currency?: string;
  lastUpdatedAt?: string | null;
  sectionErrors?: Partial<Record<PayrollDashboardSectionKey, PayrollDashboardSectionError>>;
}