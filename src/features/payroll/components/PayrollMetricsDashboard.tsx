import { useMemo, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  AlertCircle,
  AlertOctagon,
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  Building,
  Calendar,
  Clock,
  Coins,
  FileSpreadsheet,
  Layers,
  Lock,
  Play,
  TrendingDown,
  TrendingUp,
  UserCheck,
  Users,
  type LucideIcon,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Skeleton } from "@/components/hrms/Shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type {
  PayrollDashboardData,
  PayrollPeriod,
} from "@/services/payrollApi";
import {
  formatDate,
  formatOptionalCount as formatCount,
  formatOptionalINR as formatINR,
} from "@/lib/format";
import { statusBadgeClass } from "@/lib/status-styles";
import { PayrollDashboardOperationalSections } from "./PayrollDashboardSections";

const MONTH_FILTER_OPTIONS = [
  { value: "all", label: "All Months" },
  { value: "1", label: "Jan" },
  { value: "2", label: "Feb" },
  { value: "3", label: "Mar" },
  { value: "4", label: "Apr" },
  { value: "5", label: "May" },
  { value: "6", label: "Jun" },
  { value: "7", label: "Jul" },
  { value: "8", label: "Aug" },
  { value: "9", label: "Sep" },
  { value: "10", label: "Oct" },
  { value: "11", label: "Nov" },
  { value: "12", label: "Dec" },
];

const CHART_COLORS = [
  "hsl(var(--primary))",
  "hsl(var(--chart-2))",
  "hsl(var(--chart-1))",
  "hsl(var(--chart-3))",
  "hsl(var(--chart-4))",
];

const CHART_TOOLTIP_STYLE = {
  backgroundColor: "hsl(var(--card))",
  border: "1px solid hsl(var(--border))",
  borderRadius: "8px",
  color: "hsl(var(--foreground))",
  fontSize: "12px",
  padding: "8px 12px",
};

interface MetricKpiConfig {
  label: string;
  value: string;
  subtext?: string;
  trend?: string;
  trendDirection?: "up" | "down" | "neutral";
  icon: LucideIcon;
  tone?: "default" | "warning" | "critical" | "positive";
}

interface PayrollMetricsDashboardProps {
  data: PayrollDashboardData | null;
  periods: PayrollPeriod[];
  selectedPeriodId: string;
  onPeriodChange: (id: string) => void;
  isLoading: boolean;
  onRunPayrollClick?: () => void;
  canRunPayroll?: boolean;
  canApprovePayroll?: boolean;
  yearFilter?: string;
  monthFilter?: string;
  availableYears?: number[];
  onYearFilterChange?: (year: string) => void;
  onMonthFilterChange?: (month: string) => void;
  lastSyncedAt?: string | null;
}

export function PayrollMetricsDashboard({
  data,
  periods,
  selectedPeriodId,
  onPeriodChange,
  isLoading,
  onRunPayrollClick,
  canRunPayroll = false,
  canApprovePayroll = false,
  yearFilter = "all",
  monthFilter = "all",
  availableYears = [],
  onYearFilterChange,
  onMonthFilterChange,
  lastSyncedAt,
}: PayrollMetricsDashboardProps) {
  const navigate = useNavigate();
  const [showAllTrendSeries, setShowAllTrendSeries] = useState(false);

  const selectedPeriod = useMemo(
    () => periods.find((p) => p.id === selectedPeriodId) || data?.period || null,
    [periods, selectedPeriodId, data?.period]
  );

  // Strict cycle-matched active run (never falls back arbitrarily to an unrelated historical run)
  const activeRunId = useMemo(() => {
    const directRun = data?.activeRun ?? data?.active_run;
    if (directRun?.id) return String(directRun.id);
    if (selectedPeriod?.runId) return String(selectedPeriod.runId);
    if (selectedPeriod?.id && Array.isArray(data?.recentRuns)) {
      const matched = data.recentRuns.find((r) => r.periodId === selectedPeriod.id);
      if (matched?.id) return String(matched.id);
    }
    return null;
  }, [data, selectedPeriod]);

  const hasBlockingReadinessErrors = useMemo(
    () =>
      Boolean(
        data?.readiness?.items?.some((item) => {
          const s = String(item.status || "").toLowerCase();
          return s === "error" || s === "blocking error" || s === "blocked";
        })
      ),
    [data?.readiness]
  );

  // Summary metrics normalized strictly from backend values without misleading approximations
  const s = data?.summary;
  const employeeCount = s?.employeeCount ?? s?.totalEmployees ?? null;
  const grossPayroll = s?.grossPayroll ?? null;
  const totalDeductions = s?.totalDeductions ?? null;
  const netPayroll = s?.netPayroll ?? null;

  // Employer Contributions vs Total Payroll Cost cleanly separated without double counting
  const employerContributions =
    s?.employerContributions ??
    (s?.employerCost != null &&
    grossPayroll != null &&
    s.employerCost > grossPayroll &&
    s.totalPayrollCost == null
      ? Math.max(0, s.employerCost - grossPayroll)
      : s?.employerCost ?? null);

  const totalPayrollCost =
    s?.totalPayrollCost ??
    (grossPayroll != null && employerContributions != null
      ? grossPayroll + employerContributions
      : null);

  const avgSalary =
    s?.averageSalary ??
    (employeeCount != null && employeeCount > 0 && grossPayroll != null
      ? grossPayroll / employeeCount
      : null);

  const totalEmployeesPaid =
    s?.totalEmployeesPaid ?? data?.paymentSummary?.fullyPaidEmployees ?? null;
  const pendingPayrollAmount =
    s?.pendingPayrollAmount ?? data?.paymentSummary?.outstandingAmount ?? null;
  const failedPaymentsCount =
    s?.failedPaymentsCount ?? data?.paymentSummary?.failedPaymentCount ?? null;
  const pendingApprovalsCount =
    s?.pendingApprovalsCount ?? data?.approvalSummary?.pendingCount ?? null;

  const errorCount =
    s?.payrollErrorCount ?? (data?.issues ? data.issues.errors.length : null);
  const warningCount =
    s?.payrollWarningCount ?? (data?.issues ? data.issues.warnings.length : null);
  const payrollExceptionsCount =
    s?.payrollExceptionsCount ??
    (errorCount != null || warningCount != null
      ? (errorCount ?? 0) + (warningCount ?? 0)
      : null);

  const kpiConfigs: MetricKpiConfig[] = [
    {
      label: "Total Payroll Cost",
      value: formatINR(totalPayrollCost),
      subtext: "Gross payroll + employer statutory contributions",
      icon: Banknote,
    },
    {
      label: "Net Payroll",
      value: formatINR(netPayroll),
      subtext: "Net salary payable (persisted calculation)",
      icon: TrendingUp,
    },
    {
      label: "Gross Payroll",
      value: formatINR(grossPayroll),
      subtext: "Total earnings before statutory/tax deductions",
      icon: Layers,
    },
    {
      label: "Total Deductions",
      value: formatINR(totalDeductions),
      subtext: "PF, ESI, PT, TDS & approved recoveries",
      icon: TrendingDown,
    },
    {
      label: "Total Employees Paid",
      value: formatCount(totalEmployeesPaid),
      subtext:
        totalEmployeesPaid !== null
          ? "Confirmed reconciled salary payouts"
          : employeeCount !== null
            ? `${formatCount(employeeCount)} employees in cycle · payment sync pending`
            : "Confirmed settled employee payouts",
      icon: Users,
    },
    {
      label: "Pending Payroll",
      value: formatINR(pendingPayrollAmount),
      subtext: "Outstanding unsettled payment liability",
      trend: data?.status ? `Cycle status: ${data.status}` : undefined,
      trendDirection: "neutral",
      icon: Clock,
    },
    {
      label: "Payroll Exceptions",
      value: formatCount(payrollExceptionsCount),
      subtext: "Unresolved blocking errors & warnings",
      trend:
        payrollExceptionsCount !== null
          ? payrollExceptionsCount > 0
            ? errorCount != null || warningCount != null
              ? `${errorCount ?? 0} blocking · ${warningCount ?? 0} warnings`
              : `${payrollExceptionsCount} unresolved items`
            : "Clean validation pass"
          : undefined,
      trendDirection:
        payrollExceptionsCount !== null && payrollExceptionsCount > 0 ? "down" : "up",
      icon: AlertCircle,
      tone:
        payrollExceptionsCount !== null && payrollExceptionsCount > 0
          ? "warning"
          : payrollExceptionsCount === 0
            ? "positive"
            : "default",
    },
    {
      label: "Failed Payments",
      value: formatCount(failedPaymentsCount),
      subtext: "Failed bank transfers (latest state)",
      trend:
        failedPaymentsCount !== null
          ? failedPaymentsCount === 0
            ? "Zero transfer failures"
            : "Retry / bank update needed"
          : undefined,
      trendDirection:
        failedPaymentsCount !== null ? (failedPaymentsCount === 0 ? "up" : "down") : "neutral",
      icon: AlertOctagon,
      tone:
        failedPaymentsCount !== null && failedPaymentsCount > 0 ? "critical" : "default",
    },
    {
      label: "Pending Approvals",
      value: formatCount(pendingApprovalsCount),
      subtext: "Actionable HR & Finance sign-offs",
      trend:
        pendingApprovalsCount !== null
          ? pendingApprovalsCount === 0
            ? "No pending approvals"
            : "Approval queue active"
          : undefined,
      trendDirection: "neutral",
      icon: UserCheck,
      tone:
        pendingApprovalsCount !== null && pendingApprovalsCount > 0 ? "warning" : "default",
    },
    {
      label: "Employer Contributions",
      value: formatINR(employerContributions),
      subtext: "Employer EPF, EPS & ESI matching funds",
      icon: Building,
    },
    {
      label: "Average Salary",
      value: formatINR(avgSalary),
      subtext:
        employeeCount === 0
          ? "No active cycle employees"
          : "Mean gross pay per cycle employee",
      icon: Coins,
    },
  ];

  // Chronological cost trend strictly from real backend trend records or non-superseded runs
  const costTrendData = useMemo(() => {
    if (Array.isArray(data?.payrollTrends) && data.payrollTrends.length > 0) {
      return data.payrollTrends.map((t) => ({
        month: t.label,
        grossPayroll: t.grossPayroll,
        netPayroll: t.netPayroll,
        totalDeductions: t.totalDeductions,
        employerContributions: t.employerContributions,
        totalPayrollCost: t.totalPayrollCost,
      }));
    }
    if (!data?.recentRuns || data.recentRuns.length === 0) return [];
    const seenPeriods = new Set<string>();
    return [...data.recentRuns]
      .filter((r) => !["void", "superseded", "cancelled"].includes(String(r.status).toLowerCase()))
      .filter((r) => {
        const key = r.periodId || r.periodName || r.id;
        if (seenPeriods.has(key)) return false;
        seenPeriods.add(key);
        return true;
      })
      .reverse()
      .map((run) => ({
        month:
          run.periodName ||
          (run.runDate
            ? new Date(run.runDate).toLocaleDateString("en-IN", {
                month: "short",
                year: "2-digit",
              })
            : "—"),
        grossPayroll: run.grossPayroll,
        netPayroll: run.netPayroll,
        totalDeductions: run.totalDeductions ?? null,
        employerContributions: run.employerContributions ?? run.employerCost ?? null,
        totalPayrollCost:
          run.grossPayroll != null && (run.employerContributions ?? run.employerCost) != null
            ? run.grossPayroll + ((run.employerContributions ?? run.employerCost) as number)
            : null,
      }));
  }, [data?.payrollTrends, data?.recentRuns]);

  const showInitialSkeleton = isLoading && !data;

  return (
    <div className="space-y-6 w-full max-w-none min-w-0">
      {/* ── Filter Bar & Cycle Metadata ────────────────────────────── */}
      <div className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4 shadow-xs lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-3 min-w-0">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
            <Calendar className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-muted-foreground">
              <span>Payroll Cycle</span>
              {selectedPeriod?.isLocked && (
                <Badge
                  variant="outline"
                  className="text-[10px] border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                >
                  <Lock className="mr-1 h-2.5 w-2.5" />
                  Locked
                </Badge>
              )}
              {isLoading && data && (
                <span className="text-[11px] text-primary font-medium">Updating…</span>
              )}
            </div>
            <div className="text-sm font-semibold text-foreground truncate">
              {selectedPeriod ? selectedPeriod.name : "Active Payroll Period"}
            </div>
            {selectedPeriod && (selectedPeriod.startDate || selectedPeriod.payDate) && (
              <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                {selectedPeriod.startDate && selectedPeriod.endDate && (
                  <span>
                    {formatDate(selectedPeriod.startDate)} – {formatDate(selectedPeriod.endDate)}
                  </span>
                )}
                {selectedPeriod.payDate && <span>Pay Date: {formatDate(selectedPeriod.payDate)}</span>}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {availableYears.length > 0 && onYearFilterChange && (
            <select
              aria-label="Filter periods by year"
              value={yearFilter}
              onChange={(e) => onYearFilterChange(e.target.value)}
              className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs text-foreground"
            >
              <option value="all">All Years</option>
              {availableYears.map((y) => (
                <option key={y} value={String(y)}>
                  {y}
                </option>
              ))}
            </select>
          )}

          {periods.length > 0 && onMonthFilterChange && (
            <select
              aria-label="Filter periods by month"
              value={monthFilter}
              onChange={(e) => onMonthFilterChange(e.target.value)}
              className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs text-foreground"
            >
              {MONTH_FILTER_OPTIONS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          )}

          {periods.length > 0 ? (
            <div className="w-full sm:w-[230px]">
              <Select value={selectedPeriodId} onValueChange={onPeriodChange}>
                <SelectTrigger
                  aria-label="Select payroll period"
                  className="h-9 w-full bg-background border-border text-[13px] font-medium rounded-lg"
                >
                  <SelectValue placeholder="Select period" />
                </SelectTrigger>
                <SelectContent>
                  {periods.map((p) => (
                    <SelectItem key={p.id} value={p.id} className="text-[13px]">
                      <span>{p.name}</span>
                      {p.isCurrent ? (
                        <span className="ml-2 rounded-full border border-emerald-300 bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:border-emerald-800/60 dark:text-emerald-300">
                          Current
                        </span>
                      ) : null}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}

          {canRunPayroll && onRunPayrollClick ? (
            <Button
              size="sm"
              onClick={onRunPayrollClick}
              disabled={!selectedPeriod || Boolean(selectedPeriod?.isLocked) || hasBlockingReadinessErrors}
              title={
                selectedPeriod?.isLocked
                  ? "Cycle is locked and cannot be re-run"
                  : hasBlockingReadinessErrors
                    ? "Resolve blocking readiness issues first"
                    : "Start provisional payroll calculation"
              }
              className="h-9 gap-1.5 rounded-lg text-[13px] cursor-pointer"
            >
              <Play className="h-3.5 w-3.5" />
              <span>Run Payroll</span>
            </Button>
          ) : null}
        </div>
      </div>

      {/* ── 11 Financial & Operational KPI Cards ───────────────────── */}
      <section aria-labelledby="payroll-kpi-heading">
        <h2 id="payroll-kpi-heading" className="sr-only">
          Payroll Performance Indicators
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {showInitialSkeleton
            ? Array.from({ length: 11 }).map((_, idx) => (
                <div
                  key={`kpi-skeleton-${idx}`}
                  className="rounded-xl border border-border bg-card p-4 shadow-xs space-y-3"
                >
                  <div className="flex items-start justify-between">
                    <Skeleton className="h-3.5 w-28" />
                    <Skeleton className="h-9 w-9 rounded-lg" />
                  </div>
                  <Skeleton className="h-7 w-32" />
                  <Skeleton className="h-3 w-44" />
                </div>
              ))
            : kpiConfigs.map((kpi) => {
                const Icon = kpi.icon;
                const iconBoxClass =
                  kpi.tone === "critical"
                    ? "bg-destructive/10 text-destructive"
                    : kpi.tone === "warning"
                      ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                      : kpi.tone === "positive"
                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        : "bg-primary/10 text-primary";
                return (
                  <div
                    key={kpi.label}
                    className="rounded-xl border border-border bg-card p-4 shadow-xs transition-colors hover:border-primary/35 text-left"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-medium text-muted-foreground leading-snug">
                          {kpi.label}
                        </div>
                        <div className="mt-2 font-display text-2xl font-bold tracking-tight tabular-nums text-foreground">
                          {kpi.value}
                        </div>
                      </div>
                      <div className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${iconBoxClass}`}>
                        <Icon className="h-4 w-4" />
                      </div>
                    </div>

                    {kpi.subtext ? (
                      <p className="mt-2 text-xs text-muted-foreground line-clamp-1 leading-normal">
                        {kpi.subtext}
                      </p>
                    ) : null}

                    {kpi.trend ? (
                      <div className="mt-1.5 flex items-center gap-1 text-xs font-medium">
                        {kpi.trendDirection === "up" ? (
                          <ArrowUpRight className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-300" />
                        ) : kpi.trendDirection === "down" ? (
                          <ArrowDownRight className="h-3.5 w-3.5 text-rose-700 dark:text-rose-300" />
                        ) : null}
                        <span
                          className={
                            kpi.trendDirection === "up"
                              ? "text-emerald-700 dark:text-emerald-300"
                              : kpi.trendDirection === "down"
                                ? "text-rose-700 dark:text-rose-300"
                                : "text-muted-foreground"
                          }
                        >
                          {kpi.trend}
                        </span>
                      </div>
                    ) : null}
                  </div>
                );
              })}
        </div>
      </section>

      {/* ── Chart: Payroll Cost Trend (Real Historical Cycle Aggregates) ── */}
      <div className="rounded-xl border border-border bg-card p-5 shadow-xs text-left">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-semibold tracking-tight text-foreground">
              Payroll Cost Trend
            </h3>
            <p className="text-sm text-muted-foreground">
              Gross payroll, net employee pay, deductions & employer cost over non-superseded cycles
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {costTrendData.length > 0 && (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setShowAllTrendSeries((v) => !v)}
                  className="h-7 px-2.5 text-xs rounded-lg"
                >
                  {showAllTrendSeries ? "Show Core Series" : "Show All Cost Series"}
                </Button>
                <Badge variant="outline" className="border-primary/30 text-primary text-xs">
                  {costTrendData.length} Cycles
                </Badge>
              </>
            )}
          </div>
        </div>

        {showInitialSkeleton ? (
          <Skeleton className="h-[260px] w-full rounded-lg" />
        ) : costTrendData.length > 0 ? (
          <ResponsiveContainer width="100%" height={280}>
            <AreaChart data={costTrendData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
              <defs>
                <linearGradient id="colorGross" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={CHART_COLORS[0]} stopOpacity={0.28} />
                  <stop offset="95%" stopColor={CHART_COLORS[0]} stopOpacity={0.0} />
                </linearGradient>
                <linearGradient id="colorNet" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={CHART_COLORS[2]} stopOpacity={0.28} />
                  <stop offset="95%" stopColor={CHART_COLORS[2]} stopOpacity={0.0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="hsl(var(--border))" vertical={false} />
              <XAxis
                dataKey="month"
                stroke="hsl(var(--muted-foreground))"
                tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }}
                tickLine={false}
                axisLine={false}
              />
              <YAxis
                stroke="hsl(var(--muted-foreground))"
                tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }}
                tickLine={false}
                axisLine={false}
                tickFormatter={(val) =>
                  val >= 100000 ? `₹${(val / 100000).toFixed(1)}L` : `₹${val}`
                }
              />
              <Tooltip
                contentStyle={CHART_TOOLTIP_STYLE}
                itemStyle={{ color: "hsl(var(--foreground))" }}
                labelStyle={{ color: "hsl(var(--foreground))" }}
                formatter={(val: unknown) =>
                  val == null || val === "" ? "—" : formatINR(Number(val))
                }
              />
              <Legend wrapperStyle={{ fontSize: 12, paddingTop: 10 }} />
              {showAllTrendSeries && (
                <Area
                  type="monotone"
                  dataKey="totalPayrollCost"
                  name="Total Payroll Cost"
                  stroke={CHART_COLORS[1]}
                  strokeWidth={2}
                  fill="none"
                  connectNulls={false}
                />
              )}
              <Area
                type="monotone"
                dataKey="grossPayroll"
                name="Gross Payroll"
                stroke={CHART_COLORS[0]}
                strokeWidth={2}
                fill="url(#colorGross)"
                connectNulls={false}
              />
              <Area
                type="monotone"
                dataKey="netPayroll"
                name="Net Employee Pay"
                stroke={CHART_COLORS[2]}
                strokeWidth={2}
                fill="url(#colorNet)"
                connectNulls={false}
              />
              {showAllTrendSeries && (
                <>
                  <Area
                    type="monotone"
                    dataKey="totalDeductions"
                    name="Total Deductions"
                    stroke={CHART_COLORS[3]}
                    strokeWidth={1.75}
                    fill="none"
                    connectNulls={false}
                  />
                  <Area
                    type="monotone"
                    dataKey="employerContributions"
                    name="Employer Contributions"
                    stroke={CHART_COLORS[4]}
                    strokeWidth={1.75}
                    fill="none"
                    connectNulls={false}
                  />
                </>
              )}
            </AreaChart>
          </ResponsiveContainer>
        ) : (
          <div className="flex h-[200px] flex-col items-center justify-center rounded-lg border border-dashed border-border bg-muted/20 text-center px-4">
            <Clock className="h-8 w-8 text-muted-foreground/60" />
            <p className="mt-2 text-sm font-medium text-foreground">
              No historical cycle runs available
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Historical trends will populate once payroll runs are recorded.
            </p>
          </div>
        )}
      </div>

      {/* ── Operational Sections (Readiness, Department, Payment, Approval, Statutory, Payslip, Alerts, Audit) ── */}
      {data && (
        <PayrollDashboardOperationalSections
          data={data}
          activeRunId={activeRunId}
          canApprove={canApprovePayroll}
        />
      )}

      {/* ── Recent Payroll Runs Table ───────────────────────────────── */}
      <div className="rounded-xl border border-border bg-card p-5 shadow-xs text-left">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-semibold tracking-tight text-foreground flex items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 text-primary" />
              Recent Payroll Runs & Audit History
            </h3>
            <p className="text-sm text-muted-foreground">
              Historical cycle executions, deductions, net liability, and payment state
              {(data?.lastUpdatedAt || lastSyncedAt) && (
                <span className="ml-2 text-xs font-mono">
                  · Synced {formatDate(data?.lastUpdatedAt || lastSyncedAt)}
                </span>
              )}
            </p>
          </div>
          <Button
            asChild
            variant="ghost"
            size="sm"
            className="text-[13px] text-primary hover:text-primary"
          >
            <Link to="/dashboard/payroll/periods">All Cycles →</Link>
          </Button>
        </div>

        {showInitialSkeleton ? (
          <div className="space-y-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={`run-skel-${i}`} className="h-10 w-full rounded-lg" />
            ))}
          </div>
        ) : data?.recentRuns && data.recentRuns.length > 0 ? (
          <div className="overflow-x-auto rounded-lg border border-border">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40 text-xs">
                  <TableHead>Run Ref / Period</TableHead>
                  <TableHead className="hidden xl:table-cell">Type</TableHead>
                  <TableHead className="hidden md:table-cell text-right">Employees</TableHead>
                  <TableHead className="hidden lg:table-cell text-right">Gross Payroll</TableHead>
                  <TableHead className="hidden xl:table-cell text-right">Deductions</TableHead>
                  <TableHead className="text-right">Net Payroll</TableHead>
                  <TableHead>Payroll Status</TableHead>
                  <TableHead className="hidden lg:table-cell">Payment Status</TableHead>
                  <TableHead className="hidden md:table-cell">Updated</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.recentRuns.map((run) => {
                  const sLower = (run.status || "").toLowerCase();
                  const statusTone =
                    sLower === "finalized" || sLower === "approved"
                      ? statusBadgeClass("approved")
                      : sLower === "failed"
                        ? statusBadgeClass("rejected")
                        : statusBadgeClass("pending");

                  const isProcessingState =
                    sLower.includes("process") || sLower.includes("queue");

                  return (
                    <TableRow key={run.id} className="text-sm">
                      <TableCell className="font-medium text-foreground">
                        <div>{run.periodName || "—"}</div>
                        {run.runNumber && (
                          <div className="font-mono text-[11px] text-muted-foreground">
                            {run.runNumber}
                          </div>
                        )}
                        <div className="mt-0.5 text-xs text-muted-foreground md:hidden">
                          {formatCount(run.employeeCount)} employees
                          {run.runDate ? ` · ${formatDate(run.runDate)}` : ""}
                        </div>
                      </TableCell>
                      <TableCell className="hidden xl:table-cell text-xs text-muted-foreground capitalize">
                        {run.runType || "Regular"}
                      </TableCell>
                      <TableCell className="hidden md:table-cell text-right font-medium tabular-nums">
                        {formatCount(run.employeeCount)}
                      </TableCell>
                      <TableCell className="hidden lg:table-cell text-right font-mono text-muted-foreground whitespace-nowrap">
                        {formatINR(run.grossPayroll)}
                      </TableCell>
                      <TableCell className="hidden xl:table-cell text-right font-mono text-muted-foreground whitespace-nowrap">
                        {formatINR(run.totalDeductions ?? null)}
                      </TableCell>
                      <TableCell className="text-right font-mono font-semibold text-foreground whitespace-nowrap">
                        {formatINR(run.netPayroll)}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={`text-xs font-medium capitalize whitespace-nowrap ${statusTone}`}
                        >
                          {run.status || "—"}
                        </Badge>
                      </TableCell>
                      <TableCell className="hidden lg:table-cell text-xs text-muted-foreground whitespace-nowrap">
                        {run.paymentStatus || "—"}
                      </TableCell>
                      <TableCell className="hidden md:table-cell text-xs text-muted-foreground whitespace-nowrap">
                        {formatDate(run.updatedAt || run.runDate || run.createdAt)}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 text-[13px] text-primary hover:text-primary whitespace-nowrap"
                          onClick={() => {
                            if (run.id) {
                              navigate({
                                to: (isProcessingState
                                  ? `/dashboard/payroll/runs/${run.id}/processing`
                                  : `/dashboard/payroll/runs/${run.id}/preview`) as never,
                              });
                            } else {
                              navigate({ to: "/dashboard/payroll/periods" as never });
                            }
                          }}
                        >
                          View Details
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        ) : (
          <div className="rounded-lg border border-dashed border-border bg-muted/20 p-8 text-center">
            <Clock className="mx-auto h-8 w-8 text-muted-foreground/60" />
            <div className="mt-2 text-sm font-medium text-foreground">No payroll runs yet</div>
            <p className="mt-1 text-xs text-muted-foreground">
              Run provisional payroll for the selected cycle to record cycle transactions and
              audit logs.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
