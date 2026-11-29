export type PayrollStatus =
  | "Draft"
  | "Open"
  | "Processing"
  | "Provision Generated"
  | "Under Review"
  | "Pending Approval"
  | "Approved"
  | "Finalized"
  | "Closed"
  | "Locked"
  | "Void"
  | "Failed"
  | string;

export type ReadinessStatus =
  | "Ready"
  | "Warning"
  | "Error"
  | "Blocking Error"
  | "Not Applicable"
  | "Unavailable"
  | string;

export type PayrollReadinessArea =
  | "Employee Data"
  | "Salary Structures"
  | "Bank Verification"
  | "Attendance"
  | "Leave Data"
  | "Overtime"
  | "Variable Inputs"
  | "Loans / Advances"
  | "Reimbursements"
  | "Statutory Configuration"
  | "Tax / Statutory Configuration"
  | "Adjustments"
  | string;

export interface PayrollReadinessItem {
  id?: string;
  area?: PayrollReadinessArea;
  label?: string;
  status: ReadinessStatus;
  details?: string;
  message?: string;
  route?: string;
}

export interface PayrollReadiness {
  items: PayrollReadinessItem[];
  isReady?: boolean | null;
}

export interface PayrollIssue {
  id: string;
  type: "error" | "warning";
  category: string;
  message: string;
  employeeId?: string;
  employeeName?: string;
  blocking?: boolean;
  resolved?: boolean;
}

export interface PayrollIssues {
  errors: PayrollIssue[];
  warnings: PayrollIssue[];
}

export interface PayrollRun {
  id: string;
  runNumber?: string | null;
  runType?: string | null;
  periodId: string;
  periodName: string;
  employeeCount: number | null;
  grossPayroll: number | null;
  totalDeductions?: number | null;
  netPayroll: number | null;
  employerCost?: number | null;
  employerContributions?: number | null;
  status: PayrollStatus;
  paymentStatus?: string | null;
  runDate: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface PayrollRunStep {
  id: string;
  name: string;
  status: "pending" | "in_progress" | "completed" | "failed" | string;
  details?: string;
  order?: number;
}

export interface PayrollRunValidationIssue {
  id: string;
  severity: "critical" | "warning" | "info" | string;
  category?: string;
  message: string;
  employeeId?: string;
  employeeName?: string;
  resolved?: boolean;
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
  error?: {
    code?: string;
    message?: string;
  } | null;
  validationIssues?: PayrollRunValidationIssue[] | null;
  startedAt?: string | null;
  completedAt?: string | null;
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

export interface RunPayrollResponse {
  success: boolean;
  status?: string;
  message?: string;
  runId?: string;
  [key: string]: unknown;
}

export interface RunPayrollResult {
  runId: string;
  jobId?: string | null;
  status: string;
  success: boolean;
  message?: string;
}