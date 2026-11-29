import { Link } from "@tanstack/react-router";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Banknote,
  Building2,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileCheck2,
  History,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  formatDate,
  formatOptionalCount as formatCount,
  formatOptionalINR as formatINR,
} from "@/lib/format";
import type { PayrollDashboardData } from "@/services/payrollApi";

function getReadinessBadge(status: string) {
  const norm = status.toLowerCase();
  if (norm === "ready" || norm === "passed" || norm === "complete") {
    return (
      <Badge
        variant="outline"
        className="whitespace-nowrap border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs"
      >
        <CheckCircle2 className="mr-1 h-3 w-3" />
        Ready
      </Badge>
    );
  }
  if (norm === "warning" || norm === "pending") {
    return (
      <Badge
        variant="outline"
        className="whitespace-nowrap border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs"
      >
        <AlertTriangle className="mr-1 h-3 w-3" />
        Warning
      </Badge>
    );
  }
  if (norm === "error" || norm === "blocking error" || norm === "blocked" || norm === "failed") {
    return (
      <Badge variant="destructive" className="whitespace-nowrap text-xs">
        <XCircle className="mr-1 h-3 w-3" />
        Blocking Error
      </Badge>
    );
  }
  if (norm === "not applicable" || norm === "n/a") {
    return (
      <Badge variant="outline" className="whitespace-nowrap text-xs text-muted-foreground">
        Not Applicable
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="whitespace-nowrap text-xs text-muted-foreground">
      {status || "Unavailable"}
    </Badge>
  );
}

interface OperationalSectionsProps {
  data: PayrollDashboardData;
  activeRunId?: string | null;
  canApprove?: boolean;
}

export function PayrollDashboardOperationalSections({
  data,
  activeRunId,
  canApprove = false,
}: OperationalSectionsProps) {
  const sectionErrors = data.sectionErrors ?? {};
  const readiness = data.readiness;
  const payment = data.paymentSummary;
  const approval = data.approvalSummary;
  const compliance = data.complianceSummary;
  const payslips = data.payslipSummary;
  const departments = data.departmentBreakdown ?? [];
  const alerts = data.alerts ?? [];
  const deadlines = data.upcomingDeadlines ?? [];
  const activityLogs = data.activityLogs ?? [];

  const hasAnySectionData =
    Boolean(readiness?.items?.length) ||
    Boolean(payment) ||
    Boolean(approval) ||
    Boolean(compliance?.obligations?.length) ||
    Boolean(payslips) ||
    departments.length > 0 ||
    alerts.length > 0 ||
    deadlines.length > 0 ||
    activityLogs.length > 0 ||
    Object.keys(sectionErrors).length > 0;

  if (!hasAnySectionData) {
    return null;
  }

  const departmentTotals = departments.reduce(
    (acc, item) => ({
      employees: acc.employees + (item.employeeCount ?? 0),
      gross: acc.gross + (item.grossPayroll ?? 0),
      deductions: acc.deductions + (item.totalDeductions ?? 0),
      net: acc.net + (item.netPayroll ?? 0),
      employerContrib: acc.employerContrib + (item.employerContributions ?? 0),
      totalCost: acc.totalCost + (item.totalPayrollCost ?? 0),
    }),
    { employees: 0, gross: 0, deductions: 0, net: 0, employerContrib: 0, totalCost: 0 }
  );

  return (
    <div className="space-y-6">
      {/* ── Payroll Readiness Checklist ───────────────────────────────── */}
      {(readiness || sectionErrors.readiness) && (
        <section
          aria-labelledby="payroll-readiness-heading"
          className="rounded-xl border border-border bg-card p-5 shadow-xs text-left"
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3
                id="payroll-readiness-heading"
                className="font-display text-base font-semibold tracking-tight text-foreground flex items-center gap-2"
              >
                <ClipboardCheck className="h-4 w-4 text-primary" />
                Payroll Readiness Checklist
              </h3>
              <p className="text-xs sm:text-sm text-muted-foreground">
                Pre-run eligibility, attendance, statutory, and adjustment gate status from backend checks
              </p>
            </div>
            {readiness && (
              <Badge
                variant="outline"
                className={
                  readiness.isReady
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                    : "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                }
              >
                {readiness.isReady ? "Checks Passed" : "Action / Verification Pending"}
              </Badge>
            )}
          </div>

          {sectionErrors.readiness && (
            <Alert variant="destructive" className="mb-3 py-2 text-xs">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>{sectionErrors.readiness.message}</AlertDescription>
            </Alert>
          )}

          {readiness?.items && readiness.items.length > 0 ? (
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-3">
              {readiness.items.map((item, idx) => (
                <div
                  key={item.id || `${item.label}-${idx}`}
                  className="flex items-start justify-between gap-3 rounded-lg border border-border/80 bg-muted/20 p-3"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="text-xs font-semibold text-foreground">
                      {item.label || item.area || `Check ${idx + 1}`}
                    </div>
                    {(item.message || item.details) && (
                      <p className="text-xs text-muted-foreground leading-snug">
                        {item.message || item.details}
                      </p>
                    )}
                    {item.route && (
                      <Link
                        to={item.route as never}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
                      >
                        <span>Review</span>
                        <ArrowRight className="h-3 w-3" />
                      </Link>
                    )}
                  </div>
                  {getReadinessBadge(item.status)}
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-border p-4 text-xs text-muted-foreground text-center">
              No readiness checklist checks returned for the selected payroll period.
            </div>
          )}
        </section>
      )}

      {/* ── Payment Status Overview & Approval Overview ─────────────── */}
      {(payment || approval || sectionErrors.paymentSummary || sectionErrors.approvalSummary) && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Payment & Reconciliation Overview */}
          <section
            aria-labelledby="payment-overview-heading"
            className="rounded-xl border border-border bg-card p-5 shadow-xs text-left flex flex-col justify-between"
          >
            <div>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3
                    id="payment-overview-heading"
                    className="font-display text-base font-semibold tracking-tight text-foreground flex items-center gap-2"
                  >
                    <Banknote className="h-4 w-4 text-primary" />
                    Payment Status Overview
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Actual disbursement & bank reconciliation telemetry
                  </p>
                </div>
                {payment?.reconciliationStatus && (
                  <Badge variant="outline" className="text-xs">
                    {payment.reconciliationStatus}
                  </Badge>
                )}
              </div>

              {sectionErrors.paymentSummary ? (
                <Alert variant="destructive" className="py-2 text-xs">
                  <AlertCircle className="h-4 w-4" />
                  <AlertDescription>{sectionErrors.paymentSummary.message}</AlertDescription>
                </Alert>
              ) : payment ? (
                <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
                  <div className="rounded-lg border border-border/70 bg-muted/20 p-2.5">
                    <div className="text-muted-foreground">Total Payable</div>
                    <div className="mt-1 font-mono font-semibold text-foreground tabular-nums">
                      {formatINR(payment.totalPayableAmount)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-border/70 bg-muted/20 p-2.5">
                    <div className="text-muted-foreground">Successfully Paid</div>
                    <div className="mt-1 font-mono font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                      {formatINR(payment.paidAmount)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-border/70 bg-muted/20 p-2.5">
                    <div className="text-muted-foreground">Outstanding</div>
                    <div className="mt-1 font-mono font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                      {formatINR(payment.outstandingAmount)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-border/70 bg-muted/20 p-2.5">
                    <div className="text-muted-foreground">Failed Amount</div>
                    <div className="mt-1 font-mono font-semibold text-destructive tabular-nums">
                      {formatINR(payment.failedAmount)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-border/70 bg-muted/20 p-2.5">
                    <div className="text-muted-foreground">On Hold / Processing</div>
                    <div className="mt-1 font-mono font-semibold text-foreground tabular-nums">
                      {formatINR(payment.onHoldAmount)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-border/70 bg-muted/20 p-2.5">
                    <div className="text-muted-foreground">Paid Employees</div>
                    <div className="mt-1 font-mono font-semibold text-foreground tabular-nums">
                      {formatCount(payment.fullyPaidEmployees)}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-lg border border-dashed border-border p-4 text-xs text-muted-foreground text-center">
                  No payment batches recorded for this payroll cycle.
                </div>
              )}
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-border/60 pt-3">
              <Button asChild variant="outline" size="sm" className="h-8 text-xs rounded-lg">
                <Link to="/dashboard/payroll/payments">Manage Payments →</Link>
              </Button>
            </div>
          </section>

          {/* Approval Workflow Overview */}
          <section
            aria-labelledby="approval-overview-heading"
            className="rounded-xl border border-border bg-card p-5 shadow-xs text-left flex flex-col justify-between"
          >
            <div>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3
                    id="approval-overview-heading"
                    className="font-display text-base font-semibold tracking-tight text-foreground flex items-center gap-2"
                  >
                    <ShieldCheck className="h-4 w-4 text-primary" />
                    Approval Workflow Overview
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    HR & Finance maker-checker review status
                  </p>
                </div>
                {approval?.currentStage && (
                  <Badge variant="outline" className="text-xs">
                    {approval.currentStage}
                  </Badge>
                )}
              </div>

              {sectionErrors.approvalSummary ? (
                <Alert variant="destructive" className="py-2 text-xs">
                  <AlertCircle className="h-4 w-4" />
                  <AlertDescription>{sectionErrors.approvalSummary.message}</AlertDescription>
                </Alert>
              ) : approval ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                    <div className="rounded-lg border border-border/70 bg-muted/20 p-2.5">
                      <div className="text-muted-foreground">Pending</div>
                      <div className="mt-1 font-mono text-base font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                        {formatCount(approval.pendingCount)}
                      </div>
                    </div>
                    <div className="rounded-lg border border-border/70 bg-muted/20 p-2.5">
                      <div className="text-muted-foreground">Approved</div>
                      <div className="mt-1 font-mono text-base font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {formatCount(approval.approvedCount)}
                      </div>
                    </div>
                    <div className="rounded-lg border border-border/70 bg-muted/20 p-2.5">
                      <div className="text-muted-foreground">Sent Back</div>
                      <div className="mt-1 font-mono text-base font-semibold text-foreground tabular-nums">
                        {formatCount(approval.sentBackCount)}
                      </div>
                    </div>
                    <div className="rounded-lg border border-border/70 bg-muted/20 p-2.5">
                      <div className="text-muted-foreground">Rejected</div>
                      <div className="mt-1 font-mono text-base font-semibold text-destructive tabular-nums">
                        {formatCount(approval.rejectedCount)}
                      </div>
                    </div>
                  </div>
                  {(approval.approverRole || approval.pendingDurationHours != null) && (
                    <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
                      {approval.approverRole && (
                        <span>
                          Approver Role: <strong className="text-foreground">{approval.approverRole}</strong>
                        </span>
                      )}
                      {approval.pendingDurationHours != null && (
                        <span>
                          Pending Duration: <strong className="text-foreground">{approval.pendingDurationHours}h</strong>
                        </span>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-lg border border-dashed border-border p-4 text-xs text-muted-foreground text-center">
                  No approval workflow records returned for the active run.
                </div>
              )}
            </div>

            {canApprove && activeRunId && (
              <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-border/60 pt-3">
                <Button asChild variant="outline" size="sm" className="h-8 text-xs rounded-lg">
                  <Link to={`/dashboard/payroll/runs/${activeRunId}/approval` as never}>
                    Open Approval Review →
                  </Link>
                </Button>
              </div>
            )}
          </section>
        </div>
      )}

      {/* ── Statutory Compliance & Payslip Summary ──────────────────── */}
      {(compliance || payslips || sectionErrors.complianceSummary || sectionErrors.payslipSummary) && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Statutory Compliance */}
          <section
            aria-labelledby="compliance-summary-heading"
            className="rounded-xl border border-border bg-card p-5 shadow-xs text-left flex flex-col justify-between"
          >
            <div>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3
                    id="compliance-summary-heading"
                    className="font-display text-base font-semibold tracking-tight text-foreground flex items-center gap-2"
                  >
                    <ShieldCheck className="h-4 w-4 text-primary" />
                    Statutory Compliance Summary
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    PF, ESI, PT, TDS liabilities & filing state
                  </p>
                </div>
                {compliance?.financialYear && (
                  <Badge variant="outline" className="text-xs font-mono">
                    FY {compliance.financialYear}
                  </Badge>
                )}
              </div>

              {sectionErrors.complianceSummary ? (
                <Alert variant="destructive" className="py-2 text-xs">
                  <AlertCircle className="h-4 w-4" />
                  <AlertDescription>{sectionErrors.complianceSummary.message}</AlertDescription>
                </Alert>
              ) : compliance?.obligations && compliance.obligations.length > 0 ? (
                <div className="overflow-x-auto rounded-lg border border-border">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/40 text-[11px]">
                        <TableHead>Obligation</TableHead>
                        <TableHead className="text-right">Employee</TableHead>
                        <TableHead className="text-right">Employer</TableHead>
                        <TableHead className="text-right">Total Liability</TableHead>
                        <TableHead>Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {compliance.obligations.map((ob) => (
                        <TableRow key={ob.component} className="text-xs">
                          <TableCell className="font-medium">
                            <div>{ob.label}</div>
                            {ob.dueDate && (
                              <div className="text-[11px] text-muted-foreground">
                                Due {formatDate(ob.dueDate)}
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="text-right font-mono tabular-nums">
                            {formatINR(ob.employeeContribution)}
                          </TableCell>
                          <TableCell className="text-right font-mono tabular-nums">
                            {formatINR(ob.employerContribution)}
                          </TableCell>
                          <TableCell className="text-right font-mono font-semibold tabular-nums">
                            {formatINR(ob.totalLiability)}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <Badge
                              variant={ob.overdue ? "destructive" : "outline"}
                              className="text-[11px]"
                            >
                              {ob.filingStatus || ob.paymentStatus || (ob.overdue ? "Overdue" : "Tracked")}
                            </Badge>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : (
                <div className="rounded-lg border border-dashed border-border p-4 text-xs text-muted-foreground text-center">
                  No statutory obligation records available for the selected cycle.
                </div>
              )}
            </div>

            <div className="mt-4 flex justify-end border-t border-border/60 pt-3">
              <Button asChild variant="outline" size="sm" className="h-8 text-xs rounded-lg">
                <Link to="/dashboard/payroll/statutory">Statutory Filings →</Link>
              </Button>
            </div>
          </section>

          {/* Payslip Summary */}
          <section
            aria-labelledby="payslip-summary-heading"
            className="rounded-xl border border-border bg-card p-5 shadow-xs text-left flex flex-col justify-between"
          >
            <div>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3
                    id="payslip-summary-heading"
                    className="font-display text-base font-semibold tracking-tight text-foreground flex items-center gap-2"
                  >
                    <FileCheck2 className="h-4 w-4 text-primary" />
                    Payslip Summary
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Cycle payslip generation & publication counts
                  </p>
                </div>
                {payslips?.lastGeneratedAt && (
                  <span className="text-[11px] text-muted-foreground">
                    Last generated {formatDate(payslips.lastGeneratedAt)}
                  </span>
                )}
              </div>

              {sectionErrors.payslipSummary ? (
                <Alert variant="destructive" className="py-2 text-xs">
                  <AlertCircle className="h-4 w-4" />
                  <AlertDescription>{sectionErrors.payslipSummary.message}</AlertDescription>
                </Alert>
              ) : payslips ? (
                <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
                  <div className="rounded-lg border border-border/70 bg-muted/20 p-2.5">
                    <div className="text-muted-foreground">Eligible Employees</div>
                    <div className="mt-1 font-mono text-base font-semibold text-foreground tabular-nums">
                      {formatCount(payslips.eligibleEmployees)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-border/70 bg-muted/20 p-2.5">
                    <div className="text-muted-foreground">Generated</div>
                    <div className="mt-1 font-mono text-base font-semibold text-foreground tabular-nums">
                      {formatCount(payslips.generatedCount)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-border/70 bg-muted/20 p-2.5">
                    <div className="text-muted-foreground">Published</div>
                    <div className="mt-1 font-mono text-base font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                      {formatCount(payslips.publishedCount)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-border/70 bg-muted/20 p-2.5">
                    <div className="text-muted-foreground">Pending</div>
                    <div className="mt-1 font-mono text-base font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                      {formatCount(payslips.pendingCount)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-border/70 bg-muted/20 p-2.5">
                    <div className="text-muted-foreground">Failed</div>
                    <div className="mt-1 font-mono text-base font-semibold text-destructive tabular-nums">
                      {formatCount(payslips.failedCount)}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-lg border border-dashed border-border p-4 text-xs text-muted-foreground text-center">
                  No payslip generation summary recorded for this cycle.
                </div>
              )}
            </div>

            <div className="mt-4 flex justify-end border-t border-border/60 pt-3">
              <Button asChild variant="outline" size="sm" className="h-8 text-xs rounded-lg">
                <Link to="/dashboard/payroll/payslips">Manage Payslips →</Link>
              </Button>
            </div>
          </section>
        </div>
      )}

      {/* ── Department Payroll Cost Breakdown Table ─────────────────── */}
      {(departments.length > 0 || sectionErrors.departmentBreakdown) && (
        <section
          aria-labelledby="department-breakdown-heading"
          className="rounded-xl border border-border bg-card p-5 shadow-xs text-left"
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3
                id="department-breakdown-heading"
                className="font-display text-base font-semibold tracking-tight text-foreground flex items-center gap-2"
              >
                <Building2 className="h-4 w-4 text-primary" />
                Department Payroll Breakdown
              </h3>
              <p className="text-xs sm:text-sm text-muted-foreground">
                Reconciled cost distribution across departments (including unassigned staff)
              </p>
            </div>
            <Button asChild variant="ghost" size="sm" className="text-xs text-primary">
              <Link to="/dashboard/payroll/reports/department-payroll">Full Department Report →</Link>
            </Button>
          </div>

          {sectionErrors.departmentBreakdown ? (
            <Alert variant="destructive" className="py-2 text-xs">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>{sectionErrors.departmentBreakdown.message}</AlertDescription>
            </Alert>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40 text-xs">
                    <TableHead>Department</TableHead>
                    <TableHead className="text-right">Employees</TableHead>
                    <TableHead className="text-right">Gross Payroll</TableHead>
                    <TableHead className="text-right">Deductions</TableHead>
                    <TableHead className="text-right">Net Payroll</TableHead>
                    <TableHead className="text-right">Employer Contrib.</TableHead>
                    <TableHead className="text-right">Total Payroll Cost</TableHead>
                    <TableHead className="text-right">Share</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {departments.map((dept, idx) => (
                    <TableRow key={dept.departmentId || `${dept.departmentName}-${idx}`} className="text-xs">
                      <TableCell className="font-medium text-foreground">
                        {dept.departmentName}
                        {dept.isUnassigned && (
                          <Badge variant="outline" className="ml-2 text-[10px] text-amber-600">
                            Unassigned
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {formatCount(dept.employeeCount)}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {formatINR(dept.grossPayroll)}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums text-muted-foreground">
                        {formatINR(dept.totalDeductions)}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums font-medium">
                        {formatINR(dept.netPayroll)}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums text-muted-foreground">
                        {formatINR(dept.employerContributions)}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums font-semibold">
                        {formatINR(dept.totalPayrollCost)}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {dept.percentageShare != null ? `${dept.percentageShare.toFixed(1)}%` : "—"}
                      </TableCell>
                    </TableRow>
                  ))}
                  {departments.length > 1 && (
                    <TableRow className="bg-muted/30 font-semibold text-xs border-t-2 border-border">
                      <TableCell>Reconciled Total ({departments.length} groups)</TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {formatCount(departmentTotals.employees)}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {formatINR(departmentTotals.gross)}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {formatINR(departmentTotals.deductions)}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {formatINR(departmentTotals.net)}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {formatINR(departmentTotals.employerContrib)}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {formatINR(departmentTotals.totalCost)}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums">100.0%</TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          )}
        </section>
      )}

      {/* ── Operational Alerts, Deadlines & Recent Audit Activity ─────── */}
      {(alerts.length > 0 || deadlines.length > 0 || activityLogs.length > 0 || sectionErrors.activityLogs) && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Alerts & Upcoming Deadlines */}
          <section
            aria-labelledby="alerts-deadlines-heading"
            className="rounded-xl border border-border bg-card p-5 shadow-xs text-left space-y-4"
          >
            <div>
              <h3
                id="alerts-deadlines-heading"
                className="font-display text-base font-semibold tracking-tight text-foreground flex items-center gap-2"
              >
                <CalendarClock className="h-4 w-4 text-primary" />
                Alerts & Upcoming Deadlines
              </h3>
              <p className="text-xs text-muted-foreground">
                Live exceptions and scheduled compliance milestones
              </p>
            </div>

            {alerts.length === 0 && deadlines.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border p-4 text-xs text-muted-foreground text-center">
                No active payroll alerts or deadlines reported.
              </div>
            ) : (
              <div className="space-y-2.5">
                {alerts.map((al) => (
                  <div
                    key={al.id}
                    className="flex items-start justify-between gap-2 rounded-lg border border-border/80 bg-muted/20 p-2.5 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <Badge
                          variant={al.severity === "critical" || al.severity === "error" ? "destructive" : "outline"}
                          className="text-[10px] capitalize"
                        >
                          {al.severity}
                        </Badge>
                        <span className="font-medium text-foreground truncate">{al.title}</span>
                      </div>
                      {al.message && <p className="mt-1 text-muted-foreground">{al.message}</p>}
                      {(al.relatedEntity || al.timestamp) && (
                        <div className="mt-1 text-[11px] text-muted-foreground">
                          {al.relatedEntity ? `${al.relatedEntity} · ` : ""}
                          {al.timestamp ? formatDate(al.timestamp) : ""}
                        </div>
                      )}
                    </div>
                    {al.route && (
                      <Link to={al.route as never} className="text-xs font-medium text-primary hover:underline shrink-0">
                        Open →
                      </Link>
                    )}
                  </div>
                ))}

                {deadlines.map((dl) => (
                  <div
                    key={dl.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-border/80 p-2.5 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Clock className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                      <div className="min-w-0">
                        <div className="font-medium text-foreground truncate">{dl.title}</div>
                        <div className="text-[11px] text-muted-foreground">
                          Due {formatDate(dl.dueDate)}
                        </div>
                      </div>
                    </div>
                    <Badge variant={dl.overdue ? "destructive" : "outline"} className="text-[10px] shrink-0">
                      {dl.overdue ? "Overdue" : dl.status || "Scheduled"}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Recent Payroll Activity Log */}
          <section
            aria-labelledby="activity-log-heading"
            className="rounded-xl border border-border bg-card p-5 shadow-xs text-left space-y-4"
          >
            <div>
              <h3
                id="activity-log-heading"
                className="font-display text-base font-semibold tracking-tight text-foreground flex items-center gap-2"
              >
                <History className="h-4 w-4 text-primary" />
                Recent Payroll Activity
              </h3>
              <p className="text-xs text-muted-foreground">
                Verified audit trail of payroll lifecycle events
              </p>
            </div>

            {sectionErrors.activityLogs ? (
              <Alert variant="destructive" className="py-2 text-xs">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{sectionErrors.activityLogs.message}</AlertDescription>
              </Alert>
            ) : activityLogs.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border p-4 text-xs text-muted-foreground text-center">
                No recorded payroll audit activity for this period.
              </div>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {activityLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex items-start justify-between gap-3 rounded-lg border border-border/70 bg-muted/15 p-2.5 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-foreground">{log.action}</div>
                      <div className="mt-0.5 text-[11px] text-muted-foreground">
                        By <strong className="text-foreground/90">{log.actor}</strong>
                        {log.entityLabel ? ` · ${log.entityLabel}` : ""}
                      </div>
                    </div>
                    <span className="text-[11px] text-muted-foreground whitespace-nowrap shrink-0">
                      {log.timestamp ? formatDate(log.timestamp) : "—"}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
