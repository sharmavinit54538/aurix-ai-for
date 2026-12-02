import type { PayrollRunValidationIssue } from "./types/runTypes";
import type {
  PayrollPreviewSummary,
  PayrollPreviewValidationIssue,
} from "./types/previewTypes";
import type { PayrollApprovalInfo, PayrollAuditRecord } from "./types/reviewTypes";
import type { PayrollFinalizationInfo } from "./types/finalizationTypes";

export type {
  PayrollApprovalInfo,
  PayrollAuditRecord,
  PayrollFinalizationInfo,
  PayrollPreviewSummary,
  PayrollPreviewValidationIssue,
  PayrollRunValidationIssue,
};

export type PayrollStatus =
  | "Draft"
  | "draft"
  | "Processing"
  | "processing"
  | "Validated"
  | "validated"
  | "Review"
  | "Under Review"
  | "Approved"
  | "approved"
  | "Finalized"
  | "finalized"
  | "Closed"
  | "Locked"
  | "Paid"
  | "paid"
  | "Failed"
  | "Cancelled"
  | string;

export interface PayrollPeriod {
  id: string;
  name: string;
  month?: string;
  year?: number;
  periodMonth?: number;
  periodYear?: number;
  startDate: string;
  endDate: string;
  payDate?: string;
  status: PayrollStatus;
  isCurrent?: boolean;
  isLocked?: boolean;
  attendanceLockedAt?: string | null;
  totalEmployees?: number | null;
  employeeCount?: number | null;
  totalGrossPay?: number | null;
  totalNetPay?: number | null;
  runId?: string | null;
  remarks?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface PayrollRun {
  id: string;
  runNumber?: string | null;
  runType?: string | null;
  periodId: string;
  periodName?: string;
  status: PayrollStatus;
  paymentStatus?: string | null;
  employeeCount?: number | null;
  grossPayroll?: number | null;
  totalDeductions?: number | null;
  netPayroll?: number | null;
  employerCost?: number | null;
  employerContributions?: number | null;
  runDate?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface PayrollRunStep {
  id: string;
  name: string;
  status: string;
  details?: string | null;
}

export interface PayrollRunStatus {
  runId: string;
  jobId?: string | null;
  periodId?: string | null;
  periodName?: string | null;
  status: PayrollStatus;
  progress?: number | null;
  currentStep?: string | null;
  employees?: {
    total?: number | null;
    processed?: number | null;
    failed?: number | null;
  } | null;
  steps?: PayrollRunStep[] | null;
  validationIssues?: Array<PayrollRunValidationIssue | PayrollValidationIssue> | null;
  error?: {
    message?: string;
    code?: string;
  } | null;
  startedAt?: string | null;
  completedAt?: string | null;
  [key: string]: unknown;
}

export interface PayrollValidationIssue {
  id: string;
  employeeId?: string;
  employeeName?: string;
  department?: string;
  severity: "error" | "critical" | "fatal" | "warning" | "advisory" | "info" | string;
  category?: string;
  component?: string;
  code?: string;
  message?: string;
  description?: string;
  blocking?: boolean;
  status?: string;
  resolved?: boolean;
  source?: string;
  resolution?: string;
  detectedAt?: string;
}

export interface PayrollValidationSummary {
  runId?: string;
  periodId?: string | null;
  periodName?: string | null;
  runStatus?: string | null;
  status?: PayrollStatus;
  totalIssues: number;
  errorsCount: number;
  warningsCount: number;
  infoCount?: number;
  blockingCount?: number | null;
  affectedEmployeesCount?: number;
  criticalIssues?: number;
  warnings?: number;
  resolvedIssues?: number;
  lastValidatedAt?: string | null;
  issues: PayrollValidationIssue[];
  [key: string]: unknown;
}

export interface PayrollEmployeeAttendance {
  workingDays?: number | null;
  paidDays?: number | null;
  presentDays?: number | null;
  leaveDays?: number | null;
  lopDays?: number | null;
  unpaidDays?: number | null;
  holidays?: number | null;
  weeklyOffs?: number | null;
  overtimeHours?: number | null;
}

export interface PayrollEmployeeEarnings {
  basic?: number | null;
  hra?: number | null;
  specialAllowance?: number | null;
  conveyance?: number | null;
  overtime?: number | null;
  bonus?: number | null;
  incentives?: number | null;
  allowances?: number | null;
  other?: number | null;
}

export interface PayrollEmployeeDeductions {
  pf?: number | null;
  esi?: number | null;
  pt?: number | null;
  tds?: number | null;
  incomeTax?: number | null;
  loan?: number | null;
  advance?: number | null;
  other?: number | null;
}

export interface PayrollEmployeeRecord {
  id: string;
  employeeId: string;
  name: string;
  role?: string;
  department?: string | null;
  designation?: string | null;
  employmentStatus?: string | null;
  joiningDate?: string | null;
  location?: string | null;
  periodId?: string | null;
  periodName?: string | null;
  runStatus?: PayrollStatus | null;
  calculationStatus?: string | null;
  financialYear?: string | null;
  status: string;
  validationStatus?: "valid" | "warning" | "error" | string;
  issuesCount?: number;
  grossEarnings: number | null;
  totalDeductions: number | null;
  netPay: number | null;
  employerContribution?: number | null;
  attendance?: PayrollEmployeeAttendance | null;
  earnings?: PayrollEmployeeEarnings | null;
  deductions?: PayrollEmployeeDeductions | null;
  statutory?: {
    employee?: { epf?: number | null; esi?: number | null; pt?: number | null; other?: number | null } | null;
    employer?: { epf?: number | null; esi?: number | null; eps?: number | null; edli?: number | null; other?: number | null } | null;
  } | null;
  bankInfo?: {
    bankName?: string | null;
    accountNumber?: string | null;
    ifscCode?: string | null;
  } | null;
  salaryStructure?: {
    name?: string | null;
    effectiveDate?: string | null;
    basic?: number | null;
  } | null;
  ytd?: {
    gross?: number | null;
    deductions?: number | null;
    tax?: number | null;
    netPay?: number | null;
  } | null;
  previousComparison?: {
    previousGross?: number | null;
    currentGross?: number | null;
    previousNetPay?: number | null;
    currentNetPay?: number | null;
  } | null;
  issues?: PayrollValidationIssue[];
  audit?: {
    calculatedAt?: string | null;
    version?: string | null;
    lastRecalculatedAt?: string | null;
  } | null;
}

export interface PayrollPreviewEmployee extends PayrollEmployeeRecord {
  employeeCode?: string | null;
  email?: string | null;
  avatarUrl?: string | null;
  basicSalary?: number | null;
  basic?: number | null;
  hra?: number | null;
  allowances?: number | null;
  pf?: number | null;
  tax?: number | null;
  other_deductions?: number | null;
  days_worked?: number | null;
  lop_days?: number | null;
}

export interface PayrollSummaryMetrics {
  employeeCount: number | null;
  totalEmployees?: number | null;
  totalEmployeesPaid?: number | null;
  totalEmployeesPending?: number | null;
  grossPayroll: number | null;
  totalEarnings?: number | null;
  totalDeductions: number | null;
  netPayroll: number | null;
  employerContributions?: number | null;
  employerContribution?: number | null;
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

export interface PayrollPreviewData {
  runId: string;
  periodId?: string | null;
  periodName?: string | null;
  status: PayrollStatus;
  runDate?: string | null;
  generatedAt?: string | null;
  lastCalculatedAt?: string | null;
  summary: PayrollSummaryMetrics | PayrollPreviewSummary;
  validation?: {
    status?: string;
    totalIssues?: number;
    errorsCount?: number;
    warningsCount?: number;
    errors: Array<PayrollValidationIssue | PayrollPreviewValidationIssue>;
    warnings: Array<PayrollValidationIssue | PayrollPreviewValidationIssue>;
  } | null;
  employees?: PayrollPreviewEmployee[];
  [key: string]: unknown;
}

export interface PayrollAuditEntry {
  action: string;
  userName?: string | null;
  user?: string | null;
  comment?: string | null;
  timestamp?: string | null;
}

export interface PayrollReviewData {
  runId: string;
  periodId?: string | null;
  periodName?: string | null;
  status: PayrollStatus;
  validationStatus?: string | null;
  runDate?: string | null;
  generatedAt?: string | null;
  lastUpdatedAt?: string | null;
  summary: PayrollSummaryMetrics | PayrollPreviewSummary | null;
  validation?: {
    status?: string | null;
    totalIssues?: number;
    errorsCount?: number;
    warningsCount?: number;
    blockingCount?: number | null;
    affectedEmployeesCount?: number;
    issues?: PayrollValidationIssue[];
  } | null;
  approval?: PayrollApprovalInfo | null;
  auditLog?: Array<PayrollAuditEntry | PayrollAuditRecord> | null;
  [key: string]: unknown;
}

export interface PayrollFinalizationData {
  runId: string;
  periodId?: string | null;
  periodName?: string | null;
  status: PayrollStatus;
  isFinalized?: boolean;
  isLocked?: boolean;
  validationStatus?: string | null;
  approvalStatus?: string | null;
  runDate?: string | null;
  generatedAt?: string | null;
  lastUpdatedAt?: string | null;
  summary: PayrollSummaryMetrics | PayrollPreviewSummary | null;
  validation?: {
    status?: string | null;
    totalIssues?: number;
    errorsCount?: number;
    warningsCount?: number;
    affectedEmployeesCount?: number;
    blockingCount?: number | null;
  } | null;
  approval?: PayrollApprovalInfo | null;
  finalization?: PayrollFinalizationInfo | null;
  auditLog?: Array<PayrollAuditEntry | PayrollAuditRecord> | null;
  [key: string]: unknown;
}

export interface PayrollDashboardReadinessItem {
  id: string;
  area?: string;
  label: string;
  status: "Ready" | "Warning" | "Error" | "Blocking Error" | "Not Applicable" | "Unavailable" | string;
  message?: string;
  details?: string;
  route?: string;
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

export interface PayrollDashboardData {
  period?: PayrollPeriod | null;
  activeRun?: PayrollRun | null;
  active_run?: PayrollRun | null;
  status?: PayrollStatus;
  summary: PayrollSummaryMetrics;
  readiness?: {
    isReady: boolean | null;
    items: PayrollDashboardReadinessItem[];
  } | null;
  issues?: {
    errors: PayrollValidationIssue[];
    warnings: PayrollValidationIssue[];
  } | null;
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
  recentRuns: PayrollRun[];
}

export interface GetPeriodsParams {
  page?: number;
  limit?: number;
  status?: string;
  year?: number;
  month?: number;
  search?: string;
  company_id?: string;
}

export interface GetPeriodsResponse {
  items: PayrollPeriod[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface CreatePeriodPayload {
  name: string;
  startDate: string;
  endDate: string;
  payDate: string;
  periodMonth?: number;
  periodYear?: number;
  remarks?: string;
  companyId?: string;
}

export interface RunPayrollResult {
  runId: string;
  jobId?: unknown;
  status: string;
  success: boolean;
  message?: string;
}

export interface RunPayrollResponse {
  success: boolean;
  status?: string;
  message?: string;
  runId?: string;
  [key: string]: unknown;
}

export interface CancelRunResponse {
  success: boolean;
  message?: string;
  status?: string;
  [key: string]: unknown;
}

export interface RetryRunResponse {
  success: boolean;
  message?: string;
  runId?: string;
  jobId?: string;
  status?: string;
  [key: string]: unknown;
}

export interface FinalizePayrollPayload {
  notes?: string;
  lock?: boolean;
}

export interface FinalizePayrollResponse {
  success: boolean;
  message?: string;
  status?: PayrollStatus;
  isFinalized?: boolean;
  isLocked?: boolean;
  finalizedAt?: string | null;
  finalizedBy?: string | null;
  [key: string]: unknown;
}

export interface ApprovePayrollPayload {
  comments?: string;
  notes?: string;
}

export interface ApprovePayrollResponse {
  success: boolean;
  message?: string;
  status?: PayrollStatus;
  [key: string]: unknown;
}

export interface RejectPayrollPayload {
  reason: string;
  comments?: string;
}

export interface RejectPayrollResponse {
  success: boolean;
  message?: string;
  status?: PayrollStatus;
  [key: string]: unknown;
}

export interface GeneratePayslipsPayload {
  employeeIds?: string[];
  regenerate?: boolean;
}

export interface GeneratePayslipsResponse {
  success: boolean;
  message?: string;
  generatedCount?: number;
  [key: string]: unknown;
}

export interface GetRunEmployeesParams {
  page?: number;
  limit?: number;
  search?: string;
  department?: string;
  validationStatus?: string;
  sortBy?: string;
  sortDir?: "asc" | "desc";
}

export interface GetRunEmployeesResponse {
  items: PayrollPreviewEmployee[];
  total: number;
  page?: number;
  limit?: number;
  totalPages: number;
}

export interface PayslipHistoryItem {
  id: string;
  runId?: string | null;
  employeeId?: string | null;
  employeeName?: string | null;
  department?: string | null;
  payslipNumber?: string | null;
  periodName?: string | null;
  financialYear?: string | null;
  month: string;
  year: number;
  netPay: number | null;
  grossPay?: number | null;
  grossEarnings?: number | null;
  totalDeductions?: number | null;
  status?: string | null;
  isFinalized?: boolean;
  finalizedAt?: string | null;
  paymentDate?: string | null;
  downloadUrl?: string | null;
  hasDocument?: boolean;
}

export interface PayrollPayslipData {
  id: string;
  runId: string;
  employeeId: string;
  employeeName?: string;
  payslipNumber?: string | null;
  referenceNumber?: string | null;
  status: PayrollStatus;
  isFinalized: boolean;
  isLocked?: boolean;
  company?: {
    name?: string | null;
    address?: string | null;
    email?: string | null;
    phone?: string | null;
    website?: string | null;
    logoUrl?: string | null;
    stampUrl?: string | null;
    cin?: string | null;
    pan?: string | null;
    tan?: string | null;
    gstin?: string | null;
    pfRegistrationNumber?: string | null;
    esiRegistrationNumber?: string | null;
    showStamp?: boolean;
  } | null;
  periodId?: string | null;
  periodName: string;
  financialYear?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  finalizedAt?: string | null;
  finalizedByName?: string | null;
  paymentDate?: string | null;
  netPay: number | null;
  netPayInWords?: string | null;
  employee: {
    id: string;
    name: string;
    department?: string | null;
    designation?: string | null;
    location?: string | null;
    joiningDate?: string | null;
    employmentStatus?: string | null;
    pan?: string | null;
    uan?: string | null;
    pfNumber?: string | null;
    esiNumber?: string | null;
    bankInfo?: {
      bankName?: string | null;
      accountNumber?: string | null;
      ifscCode?: string | null;
      accountHolderName?: string | null;
      paymentMode?: string | null;
    } | null;
  };
  attendance: {
    workingDays: number | null;
    paidDays: number | null;
    presentDays: number | null;
    leaveDays: number | null;
    lopDays: number | null;
    holidays: number | null;
    weeklyOffs: number | null;
    overtimeHours: number | null;
  };
  earnings: {
    basic: number | null;
    hra: number | null;
    conveyance: number | null;
    specialAllowance: number | null;
    medicalAllowance: number | null;
    otherAllowances: number | null;
    overtime: number | null;
    bonus: number | null;
    incentives: number | null;
    arrears: number | null;
    reimbursements: number | null;
    otherEarnings: number | null;
    grossEarnings: number | null;
  };
  deductions: {
    pf: number | null;
    esi: number | null;
    pt: number | null;
    tds: number | null;
    loan: number | null;
    advance: number | null;
    otherDeductions: number | null;
    totalDeductions: number | null;
  };
  employerContributions?: {
    pf: number | null;
    esi: number | null;
    eps: number | null;
    edli: number | null;
  } | null;
  statutory?: {
    employerPf: number | null;
    employerEsi: number | null;
    eps: number | null;
    edli: number | null;
  } | null;
  ytd?: {
    grossEarnings: number | null;
    taxableIncome: number | null;
    tds: number | null;
    netPay: number | null;
  } | null;
  document?: {
    pdfUrl?: string | null;
    downloadUrl?: string | null;
    documentId?: string | null;
    hasDocument?: boolean;
    mimeType?: string | null;
  } | null;
  earningsBreakdown?: { name: string; amount: number }[];
  deductionsBreakdown?: { name: string; amount: number }[];
}

export interface PayslipItem {
  id: string;
  runId?: string;
  employeeId?: string;
  employeeName?: string;
  periodName?: string;
  netPay?: number | null;
  grossEarnings?: number | null;
  totalDeductions?: number | null;
  status?: string;
}

export interface PaymentBatch {
  id: string;
  runId?: string;
  batchNumber?: string;
  status: string;
  totalAmount?: number | null;
  employeeCount?: number | null;
  createdAt?: string | null;
}

export interface SalaryComponent {
  id: string;
  name: string;
  code: string;
  type: "earning" | "deduction" | "employer_contribution" | string;
  isTaxable?: boolean;
  isStatutory?: boolean;
}
