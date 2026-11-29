import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  AlertCircle,
  Calendar,
  Info,
  Lock,
  Play,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";
import { EmptyState, Skeleton } from "@/components/hrms/Shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { statusBadgeClass } from "@/lib/status-styles";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAurix } from "@/lib/aurix-store";
import { checkRouteAccess } from "@/lib/route-guards";
import { normalizeRole } from "@/lib/roles";
import { useCurrentRole } from "@/lib/use-current-role";
import { formatDate } from "@/lib/format";
import { useAppSelector } from "@/redux/hooks";
import { selectUserPermissions } from "@/store/sidebar/sidebarSelectors";
import {
  payrollApi,
  invalidatePayrollDashboardCache,
  type PayrollDashboardData,
  type PayrollPeriod,
} from "@/services/payrollApi";
import {
  isRequestCanceled,
  resolveDashboardHttpError,
} from "@/services/payroll/utils";
import { generateIdempotencyKey } from "@/features/payroll/utils/idempotency";
import { toast } from "sonner";
import { PAYROLL_MODULES_LIST } from "@/features/payroll/constants/modules";
import { ModuleCard } from "@/features/payroll/components/ModuleCard";
import { PayrollMetricsDashboard } from "@/features/payroll/components/PayrollMetricsDashboard";

type ViewMode = "modules" | "metrics";

const SELECTED_CYCLE_STORAGE_KEY = "ofc360_payroll_selected_cycle_id";

function readInitialSelectedCycleId(): string {
  if (typeof window === "undefined") return "";
  try {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get("cycleId")?.trim();
    if (fromUrl) return fromUrl;
    return window.sessionStorage.getItem(SELECTED_CYCLE_STORAGE_KEY) || "";
  } catch {
    return "";
  }
}

function persistSelectedCycleId(cycleId: string): void {
  if (typeof window === "undefined") return;
  try {
    if (cycleId) {
      window.sessionStorage.setItem(SELECTED_CYCLE_STORAGE_KEY, cycleId);
    } else {
      window.sessionStorage.removeItem(SELECTED_CYCLE_STORAGE_KEY);
    }
    const url = new URL(window.location.href);
    if (cycleId) {
      url.searchParams.set("cycleId", cycleId);
    } else {
      url.searchParams.delete("cycleId");
    }
    window.history.replaceState({}, "", url.toString());
  } catch {
    // Ignore storage/history restrictions
  }
}

export function PayrollDashboardPage() {
  const ws = useAurix();
  const userPermissions = useAppSelector(selectUserPermissions);
  const navigate = useNavigate();

  // RBAC & Tenant Isolation Check (execute before any effects/early returns)
  const currentRole = useCurrentRole();
  const effectiveRole = normalizeRole(currentRole ?? ws.user?.role ?? null);
  const routeGuard = checkRouteAccess("/dashboard/payroll", effectiveRole);
  const isHr = effectiveRole === "hr_admin";

  const canViewPayroll =
    isHr ||
    userPermissions.includes("payroll.view") ||
    userPermissions.includes("*");

  const canRunPayroll =
    isHr ||
    userPermissions.includes("payroll.process") ||
    userPermissions.includes("*");

  const canApprovePayroll =
    isHr ||
    userPermissions.includes("payroll.approve") ||
    userPermissions.includes("*");

  const isAuthorized =
    !ws.isRestoring &&
    effectiveRole !== "super_admin" &&
    routeGuard.allowed &&
    canViewPayroll;

  // View Switcher (Overview | All Modules)
  const [viewMode, setViewMode] = useState<ViewMode>("metrics");

  // Core State
  const [periods, setPeriods] = useState<PayrollPeriod[]>([]);
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>(readInitialSelectedCycleId);
  const [yearFilter, setYearFilter] = useState<string>("all");
  const [monthFilter, setMonthFilter] = useState<string>("all");
  const [dashboardData, setDashboardData] = useState<PayrollDashboardData | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const [loadingPeriods, setLoadingPeriods] = useState<boolean>(true);
  const [loadingDashboard, setLoadingDashboard] = useState<boolean>(true);
  const [periodsError, setPeriodsError] = useState<{ status?: number; message: string } | null>(null);
  const [dashboardError, setDashboardError] = useState<{ status?: number; message: string } | null>(null);

  // Run Payroll Modal State & Concurrency Protection
  const [confirmModalOpen, setConfirmModalOpen] = useState<boolean>(false);
  const [isRunningPayroll, setIsRunningPayroll] = useState<boolean>(false);
  const [runModalError, setRunModalError] = useState<string | null>(null);
  const runIdempotencyKeyRef = useRef<string>("");

  // Request Cancellation & Stale Response Protection
  const periodsAbortRef = useRef<AbortController | null>(null);
  const dashboardAbortRef = useRef<AbortController | null>(null);
  const dashboardReqSeqRef = useRef<number>(0);
  const lastSyncEpochRef = useRef<number>(0);

  // Available years & filtered cycles
  const availableYears = useMemo(() => {
    const yrs = new Set<number>();
    for (const p of periods) {
      if (p.periodYear) yrs.add(p.periodYear);
      else if (p.startDate) {
        const d = new Date(p.startDate);
        if (!Number.isNaN(d.getTime())) yrs.add(d.getFullYear());
      }
    }
    return Array.from(yrs).sort((a, b) => b - a);
  }, [periods]);

  const filteredPeriods = useMemo(() => {
    return periods.filter((p) => {
      if (yearFilter !== "all" && String(p.periodYear ?? "") !== yearFilter) {
        const d = p.startDate ? new Date(p.startDate) : null;
        if (!d || String(d.getFullYear()) !== yearFilter) return false;
      }
      if (monthFilter !== "all" && String(p.periodMonth ?? "") !== monthFilter) {
        const d = p.startDate ? new Date(p.startDate) : null;
        if (!d || String(d.getMonth() + 1) !== monthFilter) return false;
      }
      return true;
    });
  }, [periods, yearFilter, monthFilter]);

  const selectedPeriod = useMemo(
    () => periods.find((p) => p.id === selectedPeriodId) || dashboardData?.period || null,
    [periods, selectedPeriodId, dashboardData?.period]
  );

  // ── 1. Fetch Periods (Separated error state; never suppresses 404) ──
  const fetchPeriods = useCallback(async () => {
    if (!isAuthorized) {
      setLoadingPeriods(false);
      return;
    }

    periodsAbortRef.current?.abort();
    const controller = new AbortController();
    periodsAbortRef.current = controller;

    setLoadingPeriods(true);
    setPeriodsError(null);
    try {
      const data = await payrollApi.getPeriods({
        limit: 100,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;

      setPeriods(data);
      setPeriodsError(null);
      if (data.length > 0) {
        setSelectedPeriodId((prev) => {
          const validPrev = prev && data.some((p) => p.id === prev);
          return validPrev ? prev : (data.find((p) => p.isCurrent) || data[0]).id;
        });
      } else {
        setSelectedPeriodId("");
      }
    } catch (err: unknown) {
      if (isRequestCanceled(err) || controller.signal.aborted) return;
      const errInfo = resolveDashboardHttpError(err, "Unable to load payroll periods from server.");
      setPeriods([]);
      setPeriodsError({ status: errInfo.status, message: errInfo.message });
    } finally {
      if (!controller.signal.aborted) {
        setLoadingPeriods(false);
      }
    }
  }, [isAuthorized]);

  // ── 2. Fetch Dashboard Data (Scoped strictly by selected cycle ID) ───
  const fetchDashboardData = useCallback(
    async (cycleId?: string, forceRefresh = false) => {
      if (!isAuthorized) {
        setLoadingDashboard(false);
        return;
      }

      dashboardAbortRef.current?.abort();
      const controller = new AbortController();
      dashboardAbortRef.current = controller;
      const reqSeq = ++dashboardReqSeqRef.current;

      setLoadingDashboard(true);
      setDashboardError(null);

      try {
        const period = periods.find((p) => p.id === cycleId);
        const data = await payrollApi.getDashboard({
          cycleId: cycleId || undefined,
          month: period?.periodMonth,
          year: period?.periodYear,
          signal: controller.signal,
          hydrateSections: true,
          forceRefresh,
        });

        if (controller.signal.aborted || reqSeq !== dashboardReqSeqRef.current) {
          return;
        }

        setDashboardData(data);
        setDashboardError(null);
        const ts = data.lastUpdatedAt || new Date().toISOString();
        setLastSyncedAt(ts);
        lastSyncEpochRef.current = Date.now();
      } catch (err: unknown) {
        if (isRequestCanceled(err) || controller.signal.aborted || reqSeq !== dashboardReqSeqRef.current) {
          return;
        }
        const errInfo = resolveDashboardHttpError(
          err,
          "Unable to load payroll dashboard metrics from backend."
        );
        setDashboardData(null);
        setDashboardError({ status: errInfo.status, message: errInfo.message });
      } finally {
        if (!controller.signal.aborted && reqSeq === dashboardReqSeqRef.current) {
          setLoadingDashboard(false);
        }
      }
    },
    [isAuthorized, periods]
  );

  const handlePeriodSelect = useCallback((nextId: string) => {
    setSelectedPeriodId(nextId);
  }, []);

  const handleRefresh = useCallback(() => {
    if (!isAuthorized) return;
    invalidatePayrollDashboardCache();
    void fetchPeriods();
    void fetchDashboardData(selectedPeriodId || undefined, true);
  }, [isAuthorized, fetchPeriods, fetchDashboardData, selectedPeriodId]);

  useEffect(() => {
    if (!isAuthorized) return;
    void fetchPeriods();
    return () => {
      periodsAbortRef.current?.abort();
    };
  }, [isAuthorized, fetchPeriods]);

  useEffect(() => {
    if (!isAuthorized) return;
    if (loadingPeriods) return;
    void fetchDashboardData(selectedPeriodId || undefined);
    return () => {
      dashboardAbortRef.current?.abort();
    };
  }, [isAuthorized, loadingPeriods, selectedPeriodId, fetchDashboardData]);

  // Controlled visibility/mutation synchronization (throttled; never continuous polling)
  useEffect(() => {
    if (!isAuthorized) return;
    const onMutation = () => {
      invalidatePayrollDashboardCache();
      void fetchDashboardData(selectedPeriodId || undefined, true);
    };
    const onVisibilityChange = () => {
      if (
        document.visibilityState === "visible" &&
        viewMode === "metrics" &&
        Date.now() - lastSyncEpochRef.current > 30_000
      ) {
        void fetchDashboardData(selectedPeriodId || undefined, true);
      }
    };
    window.addEventListener("ofc360:payroll-mutated", onMutation);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("ofc360:payroll-mutated", onMutation);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [isAuthorized, viewMode, selectedPeriodId, fetchDashboardData]);

  // Persist selected period ID to sessionStorage and URL (after render to avoid router conflicts)
  useEffect(() => {
    persistSelectedCycleId(selectedPeriodId);
  }, [selectedPeriodId]);

  // ── 3. Run Payroll Workflow (Idempotent, State-Machine Checked) ─────
  const handleOpenRunModal = useCallback(() => {
    runIdempotencyKeyRef.current = generateIdempotencyKey();
    setRunModalError(null);
    setConfirmModalOpen(true);
  }, []);

  const handleConfirmRunPayroll = async () => {
    if (isRunningPayroll) return;
    if (!selectedPeriodId) {
      setRunModalError("No payroll period selected.");
      return;
    }
    if (selectedPeriod?.isLocked) {
      setRunModalError("The selected payroll cycle is locked and cannot be executed.");
      return;
    }

    setIsRunningPayroll(true);
    setRunModalError(null);
    try {
      const idempotencyKey = runIdempotencyKeyRef.current || generateIdempotencyKey();
      runIdempotencyKeyRef.current = idempotencyKey;

      const result = await payrollApi.runPayroll(selectedPeriodId, {
        idempotencyKey,
        processImmediately: true,
      });

      if (!result.runId) {
        await fetchDashboardData(selectedPeriodId, true);
      }

      toast.success(
        result.message || "Provisional payroll processing initiated successfully."
      );
      setConfirmModalOpen(false);
      runIdempotencyKeyRef.current = "";

      if (result.runId) {
        navigate({
          to: `/dashboard/payroll/runs/${result.runId}/processing` as never,
        });
      }
    } catch (err: unknown) {
      const errInfo = resolveDashboardHttpError(
        err,
        "Payroll processing service failed to start the run."
      );
      setRunModalError(errInfo.message);
      toast.error(errInfo.message);
    } finally {
      setIsRunningPayroll(false);
    }
  };

  // Strict active run resolution (ONLY for selected period; never picks an unrelated historical run)
  const activeRun = useMemo(() => {
    const direct = dashboardData?.activeRun ?? dashboardData?.active_run;
    if (direct?.id) {
      return {
        id: String(direct.id),
        status: String(direct.status || dashboardData?.status || ""),
      };
    }
    if (selectedPeriod?.id && Array.isArray(dashboardData?.recentRuns)) {
      const periodRun = dashboardData.recentRuns.find((r) => r.periodId === selectedPeriod.id);
      if (periodRun?.id) {
        return {
          id: String(periodRun.id),
          status: String(periodRun.status || dashboardData?.status || ""),
        };
      }
    }
    return null;
  }, [dashboardData, selectedPeriod?.id]);

  const hasBlockingReadinessErrors = useMemo(() => {
    return Boolean(
      dashboardData?.readiness?.items?.some((item) => {
        const s = String(item.status || "").toLowerCase();
        return s === "error" || s === "blocking error" || s === "blocked";
      })
    );
  }, [dashboardData]);

  const currentStatus =
    dashboardData?.status ||
    activeRun?.status ||
    selectedPeriod?.status ||
    "Not started";

  const normalizedRunStatus = currentStatus.toLowerCase();

  const statusToneKey = useMemo(() => {
    const status = normalizedRunStatus;
    if (status.includes("fail") || status.includes("error")) return "rejected";
    if (
      status.includes("final") ||
      status.includes("approv") ||
      status.includes("paid") ||
      status.includes("complet")
    )
      return "approved";
    if (
      status.includes("process") ||
      status.includes("review") ||
      status.includes("provis") ||
      status.includes("pending")
    )
      return "pending";
    return "info";
  }, [normalizedRunStatus]);

  // ── Guards (all hooks already executed unconditionally above) ────────
  if (ws.isRestoring) {
    return (
      <div className="w-full max-w-none min-w-0 space-y-6 py-4">
        <Skeleton className="h-10 w-64 rounded-xl" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-32 w-full rounded-2xl" />
          ))}
        </div>
      </div>
    );
  }

  if (effectiveRole === "super_admin") {
    return (
      <div className="w-full max-w-none min-w-0 py-6">
        <Alert variant="destructive" className="rounded-2xl">
          <ShieldAlert className="h-4 w-4" />
          <AlertTitle className="font-semibold">Tenant Payroll Access Restricted</AlertTitle>
          <AlertDescription className="text-xs mt-1">
            Platform Super Admin accounts are restricted from accessing organization salary data,
            payroll runs, and financial disbursements. Switch to an authorized company Payroll Admin role.
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  if (!canViewPayroll || !routeGuard.allowed) {
    return (
      <div className="w-full max-w-none min-w-0 py-8">
        <EmptyState
          title="Access Restricted"
          description="You do not have permission to view the Payroll Dashboard. Please contact your system administrator for access."
          icon={AlertCircle}
        />
      </div>
    );
  }

  // Primary dashboard API failed and no cached dashboard snapshot is available
  if (dashboardError && !dashboardData && !loadingDashboard) {
    return (
      <div className="w-full max-w-none min-w-0 space-y-4 py-6">
        {periodsError && (
          <Alert variant="destructive" className="rounded-xl text-xs">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle className="font-semibold">Unable to Load Payroll Cycles</AlertTitle>
            <AlertDescription className="mt-1 flex items-center justify-between gap-2">
              <span>{periodsError.message}</span>
              <Button size="sm" variant="outline" onClick={handleRefresh} className="h-7 text-xs">
                Retry
              </Button>
            </AlertDescription>
          </Alert>
        )}
        <EmptyState
          title="Unable to Load Payroll Dashboard"
          description={`${dashboardError.message}${dashboardError.status ? ` (HTTP ${dashboardError.status})` : ""}`}
          icon={AlertCircle}
          action={
            <Button onClick={handleRefresh} className="gap-1.5">
              <RefreshCw className="h-4 w-4" />
              <span>Retry</span>
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div data-testid="payroll-dashboard-root" className="w-full max-w-none min-w-0 space-y-5">
      {/* ── Separated Period-Loading / Dashboard Warnings ──────────── */}
      {periodsError && (
        <Alert variant="destructive" className="rounded-xl text-xs">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle className="font-semibold">Payroll Cycle Loading Failed</AlertTitle>
          <AlertDescription className="mt-1 flex flex-wrap items-center justify-between gap-2">
            <span>{periodsError.message}</span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void fetchPeriods()}
              className="h-7 rounded-lg text-xs"
            >
              Retry Cycles
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {dashboardError && dashboardData && (
        <Alert variant="destructive" className="rounded-xl text-xs">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle className="font-semibold">Latest Refresh Failed</AlertTitle>
          <AlertDescription className="mt-1 flex flex-wrap items-center justify-between gap-2">
            <span>{dashboardError.message} (showing previous synchronized snapshot)</span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleRefresh}
              className="h-7 rounded-lg text-xs"
            >
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* ── Active Cycle Status Strip & View Switcher ──────────────── */}
      <div className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4 shadow-xs lg:flex-row lg:items-center lg:justify-between">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 sm:gap-6 flex-1 min-w-0">
          <div className="min-w-0">
            <div className="text-xs font-medium text-muted-foreground">Current Pay Period</div>
            <div className="mt-1 flex items-center gap-2 text-sm font-semibold text-foreground">
              <Calendar className="h-4 w-4 shrink-0 text-primary" />
              <span className="truncate">
                {selectedPeriod
                  ? selectedPeriod.name
                  : loadingPeriods
                    ? "Loading period…"
                    : "No active period"}
              </span>
              {selectedPeriod?.isLocked && (
                <Lock className="h-3.5 w-3.5 shrink-0 text-amber-600" aria-label="Locked cycle" />
              )}
            </div>
            {selectedPeriod?.payDate && (
              <div className="mt-0.5 text-[11px] text-muted-foreground">
                Pay date: {formatDate(selectedPeriod.payDate)}
              </div>
            )}
          </div>

          <div className="min-w-0">
            <div className="text-xs font-medium text-muted-foreground">Run Status</div>
            <div className="mt-1 flex items-center gap-2">
              <Badge
                variant="outline"
                className={`capitalize text-xs ${statusBadgeClass(statusToneKey)}`}
              >
                {currentStatus}
              </Badge>
            </div>
          </div>

          <div className="min-w-0">
            <div className="text-xs font-medium text-muted-foreground">Employees in Cycle</div>
            <div className="mt-1 text-sm font-semibold tabular-nums text-foreground">
              {dashboardData?.summary?.employeeCount ?? selectedPeriod?.employeeCount ?? "—"}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 justify-end shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleRefresh}
            disabled={loadingPeriods || loadingDashboard}
            className="h-8 gap-1.5 rounded-lg text-xs"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loadingPeriods || loadingDashboard ? "animate-spin" : ""}`}
            />
            <span>Refresh</span>
          </Button>
          <PayrollHubHeader viewMode={viewMode} onViewModeChange={setViewMode} />
        </div>
      </div>

      {/* ── View Mode: Modules (Discovery Dashboard) ────────────────── */}
      {viewMode === "modules" ? (
        <div className="space-y-6 animate-in fade-in duration-300">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {PAYROLL_MODULES_LIST.map((module) => {
              if (module.id === "payroll-dashboard") {
                return (
                  <ModuleCard
                    key={module.id}
                    module={module}
                    onClick={() => setViewMode("metrics")}
                  />
                );
              }
              return <ModuleCard key={module.id} module={module} />;
            })}
          </div>
        </div>
      ) : (
        /* ── View Mode: Payroll Metrics (Overview Dashboard) ──────── */
        <PayrollMetricsDashboard
          data={dashboardData}
          periods={filteredPeriods.length > 0 ? filteredPeriods : periods}
          selectedPeriodId={selectedPeriodId}
          onPeriodChange={handlePeriodSelect}
          isLoading={loadingDashboard || loadingPeriods}
          onRunPayrollClick={handleOpenRunModal}
          canRunPayroll={canRunPayroll}
          canApprovePayroll={canApprovePayroll}
          yearFilter={yearFilter}
          monthFilter={monthFilter}
          availableYears={availableYears}
          onYearFilterChange={setYearFilter}
          onMonthFilterChange={setMonthFilter}
          lastSyncedAt={lastSyncedAt}
        />
      )}

      {/* ── Run Payroll Confirmation Dialog ─────────────────────────── */}
      <Dialog
        open={confirmModalOpen}
        onOpenChange={(open) => {
          if (!isRunningPayroll) {
            setConfirmModalOpen(open);
            if (!open) {
              setRunModalError(null);
              runIdempotencyKeyRef.current = "";
            }
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-display text-lg">
              <Play className="h-4 w-4 text-primary" />
              Confirm Provisional Payroll Run
            </DialogTitle>
            <DialogDescription className="text-sm text-muted-foreground">
              Verify the pay period and employee count before starting provisional calculation.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-muted/35 p-4">
              <div>
                <div className="text-xs font-medium text-muted-foreground">Pay Period</div>
                <div className="mt-1 text-base font-semibold text-foreground">
                  {selectedPeriod ? selectedPeriod.name : "None selected"}
                </div>
                {selectedPeriod?.startDate && selectedPeriod?.endDate && (
                  <div className="mt-0.5 text-[11px] text-muted-foreground">
                    {formatDate(selectedPeriod.startDate)} – {formatDate(selectedPeriod.endDate)}
                  </div>
                )}
              </div>
              <div>
                <div className="text-xs font-medium text-muted-foreground">Employees</div>
                <div className="mt-1 text-base font-semibold tabular-nums text-foreground">
                  {dashboardData?.summary?.employeeCount ?? selectedPeriod?.employeeCount ?? "—"}
                </div>
              </div>
            </div>

            <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50/70 p-3.5 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/35 dark:text-amber-200">
              <div className="flex items-start gap-2.5">
                <Info className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300 mt-0.5" />
                <div className="space-y-1">
                  <p className="text-[13px] font-semibold text-amber-900 dark:text-amber-200">
                    Before you proceed
                  </p>
                  <ul className="list-disc pl-4 space-y-1 text-xs text-amber-800 dark:text-amber-200/90">
                    <li>
                      Processing generates <strong>provisional results</strong> for validation and approval.
                    </li>
                    <li>
                      Payroll is <strong>not finalized</strong> until approved in the review step.
                    </li>
                    <li>Bank payouts are <strong>not initiated</strong> by running calculation.</li>
                  </ul>
                </div>
              </div>
            </div>

            {selectedPeriod?.isLocked && (
              <Alert variant="destructive" className="py-2.5 text-xs">
                <Lock className="h-4 w-4" />
                <AlertDescription>
                  This payroll cycle is locked. Reopen the cycle before creating a new run.
                </AlertDescription>
              </Alert>
            )}

            {hasBlockingReadinessErrors ? (
              <Alert variant="destructive" className="py-2.5 text-xs">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>
                  There are blocking readiness errors reported by backend services. Please resolve
                  them before executing.
                </AlertDescription>
              </Alert>
            ) : null}

            {runModalError && (
              <Alert variant="destructive" className="py-2.5 text-xs">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{runModalError}</AlertDescription>
              </Alert>
            )}
          </div>

          <DialogFooter className="flex-row justify-end gap-2 sm:gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setConfirmModalOpen(false)}
              disabled={isRunningPayroll}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleConfirmRunPayroll}
              disabled={
                isRunningPayroll ||
                !selectedPeriodId ||
                Boolean(selectedPeriod?.isLocked) ||
                hasBlockingReadinessErrors
              }
            >
              {isRunningPayroll ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  <span>Initiating...</span>
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" />
                  <span>Confirm & Run</span>
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/**
 * Segmented View Switcher (Overview | All Modules)
 */
function PayrollHubHeader({
  viewMode,
  onViewModeChange,
}: {
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
}) {
  return (
    <div className="flex items-center justify-end">
      <div className="inline-flex items-center rounded-lg border border-border bg-muted/50 p-1">
        <Button
          variant={viewMode === "metrics" ? "default" : "ghost"}
          size="sm"
          onClick={() => onViewModeChange("metrics")}
          className="h-8 px-3 text-[13px] font-medium rounded-md cursor-pointer"
        >
          Overview
        </Button>
        <Button
          variant={viewMode === "modules" ? "default" : "ghost"}
          size="sm"
          onClick={() => onViewModeChange("modules")}
          className="h-8 px-3 text-[13px] font-medium rounded-md cursor-pointer"
        >
          All Modules
        </Button>
      </div>
    </div>
  );
}

export default PayrollDashboardPage;
