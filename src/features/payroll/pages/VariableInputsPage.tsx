/**
 * OFC360 — Variable Payroll Inputs & Adjustments Page
 * Route: /dashboard/payroll/variable-inputs
 *
 * Enterprise payroll input ledger supporting:
 * - Normalized backend API integration & master batch lookup enrichment (no N+1, no UUID leak)
 * - 9 full-dataset KPI cards separating earnings, reimbursements, pending queue, and counts
 * - Contextual Units/Quantity, INR amounts, dual Approval & Processing statuses, audit timestamps
 * - Functional View Details drawer, Three-Dot status/permission action menu, Create modal w/ OT calc
 * - Multi-dimensional search, filters, sorting, pagination, formula-safe CSV export, RBAC isolation
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Award,
  Banknote,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coins,
  Download,
  Filter,
  Layers,
  Plus,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  TrendingUp,
  Upload,
  XCircle,
} from "lucide-react";
import { GlassCard, StatCard } from "@/components/hrms/Shared";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { EmployeeAvatar } from "@/features/admin/employees/components/EmployeeAvatar";
import { useAurix } from "@/lib/aurix-store";
import { formatCount, formatDate } from "@/lib/format";
import { checkRouteAccess } from "@/lib/route-guards";
import { useCurrentRole } from "@/lib/use-current-role";
import { payrollApi } from "@/services/payrollApi";
import type { PayrollPeriod } from "@/services/payroll/types";
import { toast } from "sonner";
import {
  enrichVariableInputWithLookups,
  variableInputsApi,
  type CreateVariableInputPayload,
} from "../api/variableInputsApi";
import {
  ApproveRejectVariableInputDialog,
  CreateVariableInputDialog,
  VariableInputActionMenu,
  VariableInputDetailsDrawer,
} from "../components/VariableInputDialogs";
import type {
  BulkVariableInputPreviewResult,
  VariableInputsSummaryMetrics,
  VariableMasterComponent,
  VariableMasterEmployee,
  VariableMasterRun,
  VariablePayrollInput,
} from "../types/variableInputs";
import { buildSafeCsv } from "../utils/csvProtection";
import { formatPaiseToINR } from "../utils/money";
import {
  formatInputTypeLabel,
  formatProcessingStatusLabel,
  formatUnitsWithType,
  formatVariableStatusLabel,
  getVariableStatusBadgeClass,
} from "../utils/variableInputHelpers";

interface FilterState {
  search: string;
  payrollMonth: string;
  payrollYear: string;
  employeeId: string;
  department: string;
  type: string;
  status: string;
  processingStatus: string;
  dateFrom: string;
  dateTo: string;
  minAmount: string;
  maxAmount: string;
}

const EMPTY_FILTERS: FilterState = {
  search: "",
  payrollMonth: "",
  payrollYear: "",
  employeeId: "",
  department: "",
  type: "all",
  status: "",
  processingStatus: "",
  dateFrom: "",
  dateTo: "",
  minAmount: "",
  maxAmount: "",
};

type SortKey = "employeeName" | "type" | "units" | "amountPaise" | "createdAt" | "status";

interface MasterMetadataState {
  employees: VariableMasterEmployee[];
  employeesById: Map<string, VariableMasterEmployee>;
  departments: string[];
  departmentsById: Map<string, string>;
  components: VariableMasterComponent[];
  componentsById: Map<string, VariableMasterComponent>;
  runs: VariableMasterRun[];
  runsById: Map<string, VariableMasterRun>;
}

function getHttpStatus(err: unknown): number | undefined {
  if (err && typeof err === "object" && "response" in err) {
    return (err as { response?: { status?: number } }).response?.status;
  }
  return undefined;
}

function getErrorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === "object" && "response" in err) {
    const data = (err as { response?: { data?: { message?: string; detail?: string } } })
      .response?.data;
    if (typeof data?.message === "string" && data.message.trim()) return data.message;
    if (typeof data?.detail === "string" && data.detail.trim()) return data.detail;
  }
  return err instanceof Error && err.message ? err.message : fallback;
}

const TYPE_PILLS = [
  "all",
  "overtime",
  "bonus",
  "incentive",
  "commission",
  "reimbursement",
  "arrears",
  "adjustment",
  "deduction",
  "lop",
];

export default function VariableInputsPage() {
  const { user } = useAurix();
  const roleFromHook = useCurrentRole();
  const effectiveRole = roleFromHook ?? user?.role ?? null;
  const routeCheck = checkRouteAccess("/dashboard/payroll/variable-inputs", effectiveRole);
  const isAuthorized = routeCheck.allowed && effectiveRole !== "super_admin";
  const canApprove = effectiveRole === "hr_admin";

  // ── Core List, Period & Metadata State ─────────────────────────────
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [backendUnavailable, setBackendUnavailable] = useState(false);
  const [rawInputs, setRawInputs] = useState<VariablePayrollInput[]>([]);
  const [backendTotal, setBackendTotal] = useState(0);
  const [backendSummary, setBackendSummary] = useState<VariableInputsSummaryMetrics | null>(null);
  const [periodDataset, setPeriodDataset] = useState<VariablePayrollInput[] | null>(null);

  const [periods, setPeriods] = useState<PayrollPeriod[]>([]);
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>("");
  const [loadingPeriods, setLoadingPeriods] = useState(true);
  const [periodsInitialized, setPeriodsInitialized] = useState(false);
  const [metadata, setMetadata] = useState<MasterMetadataState | null>(null);

  // ── Filter / Search / Sort / Pagination State ──────────────────────
  const [draftFilters, setDraftFilters] = useState<FilterState>(EMPTY_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState<FilterState>(EMPTY_FILTERS);
  const [showMoreFilters, setShowMoreFilters] = useState(false);
  const [sortBy, setSortBy] = useState<SortKey>("createdAt");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

  // ── Modals & Drawer State ──────────────────────────────────────────
  const [detailInput, setDetailInput] = useState<VariablePayrollInput | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [creating, setCreating] = useState(false);

  const [auditMode, setAuditMode] = useState<"approve" | "reject" | null>(null);
  const [auditTarget, setAuditTarget] = useState<VariablePayrollInput | null>(null);
  const [submittingAudit, setSubmittingAudit] = useState(false);

  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkFile, setBulkFile] = useState<File | null>(null);
  const [bulkPreview, setBulkPreview] = useState<BulkVariableInputPreviewResult | null>(null);
  const [parsingBulk, setParsingBulk] = useState(false);
  const [applyingBulk, setApplyingBulk] = useState(false);

  const metadataLoadedRef = useRef(false);

  const fetchPeriodsAndMetadata = useCallback(async () => {
    if (!isAuthorized) return;
    setLoadingPeriods(true);
    try {
      const [periodsRes, metaRes] = await Promise.allSettled([
        payrollApi.getPeriods(),
        variableInputsApi.getMasterMetadata(),
      ]);
      if (periodsRes.status === "fulfilled") {
        const list = periodsRes.value || [];
        setPeriods(list);
        if (list.length > 0) {
          const current = list.find((p) => p.isCurrent) || list[0];
          setSelectedPeriodId((prev) => prev || current.id);
        }
      }
      if (metaRes.status === "fulfilled") {
        setMetadata(metaRes.value);
        metadataLoadedRef.current = true;
      }
    } finally {
      setLoadingPeriods(false);
      setPeriodsInitialized(true);
    }
  }, [isAuthorized]);

  const loadInputs = useCallback(async () => {
    if (!isAuthorized) return;
    setLoading(true);
    setLoadError(null);
    setBackendUnavailable(false);
    try {
      const res = await variableInputsApi.getVariableInputs({
        periodId: selectedPeriodId && selectedPeriodId !== "all" ? selectedPeriodId : undefined,
        payrollMonth: appliedFilters.payrollMonth ? Number(appliedFilters.payrollMonth) : undefined,
        payrollYear: appliedFilters.payrollYear ? Number(appliedFilters.payrollYear) : undefined,
        employeeId: appliedFilters.employeeId || undefined,
        department: appliedFilters.department || undefined,
        type: appliedFilters.type !== "all" ? appliedFilters.type : undefined,
        status: appliedFilters.status || undefined,
        processingStatus: appliedFilters.processingStatus || undefined,
        dateFrom: appliedFilters.dateFrom || undefined,
        dateTo: appliedFilters.dateTo || undefined,
        minAmount: appliedFilters.minAmount ? Number(appliedFilters.minAmount) : undefined,
        maxAmount: appliedFilters.maxAmount ? Number(appliedFilters.maxAmount) : undefined,
        sortBy,
        sortDir,
        search: appliedFilters.search.trim() || undefined,
        page,
        limit,
      });

      const items = res?.items || [];
      setRawInputs(items);
      setBackendTotal(res?.total ?? items.length);
      setBackendSummary(res?.summary ?? null);

      const hasTypeOrSearchFilter =
        appliedFilters.type !== "all" ||
        appliedFilters.search.trim() !== "" ||
        appliedFilters.status !== "" ||
        appliedFilters.department !== "" ||
        appliedFilters.employeeId !== "";

      if (!res?.summary && !hasTypeOrSearchFilter && items.length >= (res?.total ?? items.length)) {
        setPeriodDataset(items);
      } else if (!res?.summary && (res?.total ?? 0) > items.length && (res?.total ?? 0) <= 500) {
        void variableInputsApi
          .getVariableInputs({
            periodId: selectedPeriodId && selectedPeriodId !== "all" ? selectedPeriodId : undefined,
            page: 1,
            limit: 500,
          })
          .then((fullRes) => {
            if (Array.isArray(fullRes?.items)) setPeriodDataset(fullRes.items);
          })
          .catch(() => setPeriodDataset(null));
      }
    } catch (err: unknown) {
      const status = getHttpStatus(err);
      if (status === 404 || status === 501) {
        setBackendUnavailable(true);
        setLoadError(`Variable inputs request failed (HTTP ${status}). Verify the endpoint and your access.`);
      } else if (status === 401 || status === 403) {
        setLoadError("You do not have permission to view variable payroll inputs.");
      } else {
        setLoadError(getErrorMessage(err, "Unable to Load Variable Inputs"));
      }
      setRawInputs([]);
      setBackendSummary(null);
    } finally {
      setLoading(false);
    }
  }, [isAuthorized, selectedPeriodId, appliedFilters, sortBy, sortDir, page, limit]);

  useEffect(() => {
    if (!isAuthorized) return;
    if (!metadataLoadedRef.current) {
      void fetchPeriodsAndMetadata();
    }
  }, [isAuthorized, fetchPeriodsAndMetadata]);

  useEffect(() => {
    if (!isAuthorized || !periodsInitialized) return;
    void loadInputs();
  }, [isAuthorized, periodsInitialized, loadInputs]);

  const periodsById = useMemo(() => {
    const map = new Map<string, { name: string; month?: number; year?: number }>();
    for (const p of periods) {
      map.set(p.id, { name: p.name, month: p.periodMonth, year: p.periodYear });
    }
    return map;
  }, [periods]);

  const enrichedInputs = useMemo(
    () =>
      rawInputs.map((item) =>
        enrichVariableInputWithLookups(item, {
          employeesById: metadata?.employeesById,
          departmentsById: metadata?.departmentsById,
          componentsById: metadata?.componentsById,
          runsById: metadata?.runsById,
          periodsById,
        })
      ),
    [rawInputs, metadata, periodsById]
  );

  // Client-side filter/sort safety net for fields the backend query may not filter server-side
  const filteredAndSortedInputs = useMemo(() => {
    const q = appliedFilters.search.trim().toLowerCase();
    const minPaise = appliedFilters.minAmount ? Number(appliedFilters.minAmount) * 100 : null;
    const maxPaise = appliedFilters.maxAmount ? Number(appliedFilters.maxAmount) * 100 : null;

    const filtered = enrichedInputs.filter((inp) => {
      if (q) {
        const hay = `${inp.employeeName} ${inp.employeeCode} ${inp.description} ${inp.referenceCode || ""} ${inp.department}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (appliedFilters.type !== "all" && inp.type !== appliedFilters.type) return false;
      if (appliedFilters.status && inp.status !== appliedFilters.status) return false;
      if (appliedFilters.processingStatus && inp.processingStatus !== appliedFilters.processingStatus) {
        return false;
      }
      if (appliedFilters.employeeId && inp.employeeId !== appliedFilters.employeeId) return false;
      if (
        appliedFilters.department &&
        inp.department.toLowerCase() !== appliedFilters.department.toLowerCase()
      ) {
        return false;
      }
      if (
        appliedFilters.payrollMonth &&
        inp.payrollMonth !== Number(appliedFilters.payrollMonth)
      ) {
        return false;
      }
      if (
        appliedFilters.payrollYear &&
        inp.payrollYear !== Number(appliedFilters.payrollYear)
      ) {
        return false;
      }
      if (appliedFilters.dateFrom && (!inp.createdAt || inp.createdAt.slice(0, 10) < appliedFilters.dateFrom)) {
        return false;
      }
      if (appliedFilters.dateTo && (!inp.createdAt || inp.createdAt.slice(0, 10) > appliedFilters.dateTo)) {
        return false;
      }
      if (minPaise !== null && Number.isFinite(minPaise)) {
        if (inp.amountPaise === null || inp.amountPaise < minPaise) return false;
      }
      if (maxPaise !== null && Number.isFinite(maxPaise)) {
        if (inp.amountPaise === null || inp.amountPaise > maxPaise) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      const dir = sortDir === "asc" ? 1 : -1;
      switch (sortBy) {
        case "amountPaise":
          return ((a.amountPaise ?? -1) - (b.amountPaise ?? -1)) * dir;
        case "units":
          return ((a.units ?? -1) - (b.units ?? -1)) * dir;
        case "type":
          return a.type.localeCompare(b.type) * dir;
        case "status":
          return a.status.localeCompare(b.status) * dir;
        case "employeeName":
          return (a.employeeName || "").localeCompare(b.employeeName || "") * dir;
        case "createdAt":
        default:
          return (a.createdAt || "").localeCompare(b.createdAt || "") * dir;
      }
    });
  }, [enrichedInputs, appliedFilters, sortBy, sortDir]);

  // ── Full-Dataset KPI Calculation (Separating categories; null on failure) ──
  const kpis = useMemo(() => {
    if (loadError) return null;
    if (backendSummary) return backendSummary;

    const baseListRaw = periodDataset
      ? periodDataset
      : backendTotal <= rawInputs.length &&
          appliedFilters.type === "all" &&
          !appliedFilters.search.trim()
        ? rawInputs
        : null;

    if (!baseListRaw) return null;

    const list = baseListRaw.map((item) =>
      enrichVariableInputWithLookups(item, {
        employeesById: metadata?.employeesById,
        departmentsById: metadata?.departmentsById,
        componentsById: metadata?.componentsById,
        runsById: metadata?.runsById,
        periodsById,
      })
    );

    const isEligibleApproved = (i: VariablePayrollInput) =>
      i.status === "approved" || i.status === "processed" || i.status === "consumed";

    const sumPaise = (subset: VariablePayrollInput[]) =>
      subset.some((x) => x.amountPaise !== null)
        ? subset.reduce((acc, x) => acc + (x.amountPaise ?? 0), 0)
        : null;

    // Separate earnings vs reimbursements vs deductions cleanly
    const approvedEarnings = list.filter((i) => isEligibleApproved(i) && i.category === "earning");
    const approvedDeductions = list.filter((i) => isEligibleApproved(i) && i.category === "deduction");
    const pendingItems = list.filter((i) => i.status === "pending_approval");
    const bonusItems = list.filter((i) => i.type === "bonus" && isEligibleApproved(i));
    const incentiveItems = list.filter((i) => i.type === "incentive" && isEligibleApproved(i));
    const overtimeItems = list.filter((i) => i.type === "overtime" && isEligibleApproved(i));
    const reimbItems = list.filter((i) => i.type === "reimbursement" && isEligibleApproved(i));

    return {
      totalInputs: Math.max(list.length, backendTotal),
      totalApprovedAmountPaise: sumPaise(approvedEarnings),
      totalApprovedEarningsPaise: sumPaise(approvedEarnings),
      totalApprovedDeductionsPaise: sumPaise(approvedDeductions),
      pendingApprovalAmountPaise: sumPaise(pendingItems),
      totalBonusAmountPaise: sumPaise(bonusItems),
      totalIncentiveAmountPaise: sumPaise(incentiveItems),
      totalOvertimeAmountPaise: sumPaise(overtimeItems),
      totalReimbursementAmountPaise: sumPaise(reimbItems),
      processedCount: list.filter(
        (i) => i.status === "processed" || i.status === "consumed" || i.processingStatus === "processed" || i.processingStatus === "finalized"
      ).length,
      rejectedCount: list.filter((i) => i.status === "rejected").length,
      pendingCount: pendingItems.length,
      approvedCount: list.filter((i) => i.status === "approved").length,
      source: "dataset_computed" as const,
    };
  }, [loadError, backendSummary, periodDataset, backendTotal, rawInputs, appliedFilters, metadata, periodsById]);

  const handleCreateInput = async (payload: CreateVariableInputPayload) => {
    setCreating(true);
    try {
      await variableInputsApi.createVariableInput(payload);
      toast.success("Variable input created successfully.");
      setCreateModalOpen(false);
      await loadInputs();
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, "Failed to create variable input"));
    } finally {
      setCreating(false);
    }
  };

  const handleAuditConfirm = async (remarksOrReason: string) => {
    if (!auditTarget || !auditMode) return;
    setSubmittingAudit(true);
    try {
      if (auditMode === "approve") {
        await variableInputsApi.approveVariableInput(
          auditTarget.id,
          remarksOrReason || "Approved by payroll reviewer."
        );
        toast.success("Variable input approved for payroll calculation.");
      } else {
        await variableInputsApi.rejectVariableInput(auditTarget.id, remarksOrReason);
        toast.warning("Variable input rejected.");
      }
      setAuditMode(null);
      setAuditTarget(null);
      await loadInputs();
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, `Failed to ${auditMode} variable input`));
    } finally {
      setSubmittingAudit(false);
    }
  };

  const handleBulkUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBulkFile(file);
    setParsingBulk(true);
    try {
      const preview = await variableInputsApi.previewBulkVariableInputs(file);
      setBulkPreview(preview);
      toast.info(
        `Bulk inputs parsed: ${preview.validRows} valid, ${preview.invalidRows} errors.`
      );
    } catch (err: unknown) {
      const status = getHttpStatus(err);
      if (status === 404 || status === 501) {
        toast.error("Bulk variable input service unavailable — backend pending");
      } else {
        toast.error(getErrorMessage(err, "Failed to parse variable inputs spreadsheet"));
      }
    } finally {
      setParsingBulk(false);
    }
  };

  const handleApplyBulk = async () => {
    if (!bulkPreview || applyingBulk) return;
    setApplyingBulk(true);
    try {
      const res = await variableInputsApi.applyBulkVariableInputs(bulkPreview.previewToken);
      toast.success(`Bulk inputs applied: ${res.appliedCount} entries recorded.`);
      setBulkModalOpen(false);
      setBulkPreview(null);
      setBulkFile(null);
      await loadInputs();
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, "Failed to apply bulk inputs"));
    } finally {
      setApplyingBulk(false);
    }
  };

  const handleExportCsv = () => {
    if (filteredAndSortedInputs.length === 0) {
      toast.info("No variable input records available to export.");
      return;
    }
    const headers = [
      "Employee Code",
      "Employee Name",
      "Department",
      "Input Type",
      "Category",
      "Description",
      "Units / Quantity",
      "Amount (INR)",
      "Approval Status",
      "Processing Status",
      "Created Date",
    ];
    const rows = filteredAndSortedInputs.map((inp) => [
      inp.employeeCode || "Not Available",
      inp.employeeName || "Employee Unavailable",
      inp.department || "Not Available",
      formatInputTypeLabel(inp.type, inp.typeRaw),
      inp.category,
      inp.description || "—",
      formatUnitsWithType(inp),
      inp.amountFormatted !== "—" ? inp.amountFormatted : "Amount Not Configured",
      formatVariableStatusLabel(inp.status, inp.statusRaw),
      formatProcessingStatusLabel(inp.processingStatus, inp.processingStatusRaw),
      inp.createdAt ? formatDate(inp.createdAt) : "Date Not Available",
    ]);
    const csv = buildSafeCsv(headers, rows);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ofc360-variable-inputs-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
    toast.success("Variable inputs exported cleanly.");
  };

  const toggleSort = (key: SortKey) => {
    if (sortBy === key) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(key);
      setSortDir("asc");
    }
    setPage(1);
  };

  const applyFilters = () => {
    setPage(1);
    setAppliedFilters(draftFilters);
  };

  const resetFilters = () => {
    setPage(1);
    setDraftFilters(EMPTY_FILTERS);
    setAppliedFilters(EMPTY_FILTERS);
  };

  // ── RBAC / Tenant Isolation Screen ─────────────────────────────────
  if (!isAuthorized) {
    return (
      <div className="mx-auto max-w-4xl p-6">
        <GlassCard className="border-rose-500/30 bg-rose-500/5 p-6">
          <div className="flex items-start gap-3">
            <ShieldAlert className="h-6 w-6 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <h1 className="text-base font-bold text-foreground">
                Access Denied — Tenant Payroll Isolation
              </h1>
              <p className="mt-1 text-xs text-muted-foreground">
                {effectiveRole === "super_admin"
                  ? "Super Admin platform accounts are strictly restricted from tenant company variable payroll operations."
                  : routeCheck.reason || "You do not have permission to view or approve variable payroll inputs."}
              </p>
            </div>
          </div>
        </GlassCard>
      </div>
    );
  }

  const totalPages = Math.max(1, Math.ceil((backendTotal || filteredAndSortedInputs.length) / limit));

  const renderSortIcon = (key: SortKey) => {
    if (sortBy !== key) return <ArrowUpDown className="h-3 w-3 opacity-50" />;
    return sortDir === "asc" ? (
      <ArrowUp className="h-3 w-3 text-primary" />
    ) : (
      <ArrowDown className="h-3 w-3 text-primary" />
    );
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-6 p-4 sm:p-6 lg:p-8">
      {/* ── Page Header ────────────────────────────────────────────── */}
      <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 border-b border-border/70 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-2xl font-bold tracking-tight text-foreground">
              Variable Payroll Inputs & Adjustments
            </h1>
            <Badge
              variant="outline"
              className="text-xs font-semibold border-primary/30 bg-primary/10 text-primary"
            >
              Cycle Adjustments
            </Badge>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Manage overtime, bonuses, incentives, commissions, reimbursements, deductions, and LOP with maker-checker governance.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
          <div className="flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
            <select
              aria-label="Payroll Period"
              value={selectedPeriodId}
              onChange={(e) => {
                setSelectedPeriodId(e.target.value);
                setPage(1);
              }}
              disabled={loadingPeriods}
              className="rounded-xl border border-input bg-background px-2.5 py-1.5 text-xs font-mono min-w-[200px]"
            >
              <option value="">All Payroll Periods</option>
              {periods.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({formatDate(p.startDate)} – {formatDate(p.endDate)})
                </option>
              ))}
            </select>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              void fetchPeriodsAndMetadata();
              void loadInputs();
            }}
            className="h-8 gap-1.5 text-xs rounded-xl"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading || !periodsInitialized ? "animate-spin" : ""}`}
            />
            <span>Refresh</span>
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleExportCsv}
            disabled={filteredAndSortedInputs.length === 0}
            className="h-8 gap-1.5 text-xs rounded-xl"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export CSV</span>
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setBulkModalOpen(true)}
            className="h-8 gap-1.5 text-xs rounded-xl"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Bulk CSV</span>
          </Button>

          <Button
            type="button"
            size="sm"
            onClick={() => setCreateModalOpen(true)}
            className="h-8 gap-1.5 text-xs rounded-xl"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Input</span>
          </Button>
        </div>
      </div>

      {/* ── API Error / Unavailable Alerts ─────────────────────────── */}
      {backendUnavailable && (
        <Alert className="border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle className="font-semibold text-sm">
            Variable Inputs API Unavailable
          </AlertTitle>
          <AlertDescription className="text-xs mt-1">
            <code>GET /api/v2/payroll/variable-inputs</code> returned 404/501. No fabricated records are displayed.
          </AlertDescription>
        </Alert>
      )}

      {loadError && !backendUnavailable && (
        <Alert variant="destructive" className="rounded-2xl text-xs">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle className="text-xs font-semibold">Unable to Load Variable Inputs</AlertTitle>
          <AlertDescription className="mt-1 flex items-center justify-between gap-2">
            <span>{loadError}</span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void loadInputs()}
              className="h-7 rounded-lg text-xs"
            >
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* ── 9 Enterprise KPI Cards (Earnings / Reimbursements Separated) ── */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <StatCard
          label="Total Variable Inputs"
          value={
            kpis?.totalInputs !== null && kpis?.totalInputs !== undefined
              ? formatCount(kpis.totalInputs)
              : "—"
          }
          hint="Matching period scope"
          icon={Layers}
          accent="brand"
        />
        <StatCard
          label="Total Approved Amount"
          value={
            kpis?.totalApprovedAmountPaise !== null && kpis?.totalApprovedAmountPaise !== undefined
              ? formatPaiseToINR(kpis.totalApprovedAmountPaise)
              : "—"
          }
          hint="Approved earnings (excl. reimb.)"
          icon={CheckCircle2}
          accent="success"
        />
        <StatCard
          label="Pending Approval Amount"
          value={
            kpis?.pendingApprovalAmountPaise !== null &&
            kpis?.pendingApprovalAmountPaise !== undefined
              ? formatPaiseToINR(kpis.pendingApprovalAmountPaise)
              : "—"
          }
          hint={
            kpis?.pendingCount !== null && kpis?.pendingCount !== undefined
              ? `${formatCount(kpis.pendingCount)} awaiting review`
              : "Awaiting checker sign-off"
          }
          icon={Clock}
          accent="warning"
        />
        <StatCard
          label="Total Bonus Amount"
          value={
            kpis?.totalBonusAmountPaise !== null && kpis?.totalBonusAmountPaise !== undefined
              ? formatPaiseToINR(kpis.totalBonusAmountPaise)
              : "—"
          }
          hint="Approved bonus payouts"
          icon={Award}
          accent="brand"
        />
        <StatCard
          label="Total Incentive Amount"
          value={
            kpis?.totalIncentiveAmountPaise !== null &&
            kpis?.totalIncentiveAmountPaise !== undefined
              ? formatPaiseToINR(kpis.totalIncentiveAmountPaise)
              : "—"
          }
          hint="Performance incentives"
          icon={TrendingUp}
          accent="success"
        />
        <StatCard
          label="Total Overtime Amount"
          value={
            kpis?.totalOvertimeAmountPaise !== null &&
            kpis?.totalOvertimeAmountPaise !== undefined
              ? formatPaiseToINR(kpis.totalOvertimeAmountPaise)
              : "—"
          }
          hint="Approved overtime payouts"
          icon={Coins}
          accent="brand"
        />
        <StatCard
          label="Total Reimbursement Amount"
          value={
            kpis?.totalReimbursementAmountPaise !== null &&
            kpis?.totalReimbursementAmountPaise !== undefined
              ? formatPaiseToINR(kpis.totalReimbursementAmountPaise)
              : "—"
          }
          hint="Separate non-salary claims"
          icon={Receipt}
          accent="muted"
        />
        <StatCard
          label="Processed Inputs"
          value={
            kpis?.processedCount !== null && kpis?.processedCount !== undefined
              ? formatCount(kpis.processedCount)
              : "—"
          }
          hint="Included in payroll run"
          icon={Banknote}
          accent="success"
        />
        <StatCard
          label="Rejected Inputs"
          value={
            kpis?.rejectedCount !== null && kpis?.rejectedCount !== undefined
              ? formatCount(kpis.rejectedCount)
              : "—"
          }
          hint="Excluded from payroll"
          icon={XCircle}
          accent="danger"
        />
      </div>

      {/* ── Search, Input Type Pills & Advanced Filter Panel ────────── */}
      <GlassCard className="p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="relative flex-1 min-w-[240px] max-w-md">
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              id="variable-input-search"
              type="search"
              placeholder="Search employee name, code, description, or reference..."
              value={draftFilters.search}
              onChange={(e) => setDraftFilters((prev) => ({ ...prev, search: e.target.value }))}
              onKeyDown={(e) => {
                if (e.key === "Enter") applyFilters();
              }}
              className="pl-8 h-9 rounded-xl text-xs"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowMoreFilters((prev) => !prev)}
              className="h-9 gap-1.5 rounded-xl text-xs"
            >
              <Filter className="h-3.5 w-3.5" />
              <span>{showMoreFilters ? "Hide Filters" : "More Filters"}</span>
            </Button>
            <Button type="button" size="sm" onClick={applyFilters} className="h-9 rounded-xl px-4 text-xs">
              Apply Filters
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={resetFilters}
              className="h-9 gap-1 rounded-xl text-xs text-muted-foreground"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </Button>
          </div>
        </div>

        {/* Input Type Filter Strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
          {TYPE_PILLS.map((t) => (
            <Button
              key={t}
              type="button"
              size="sm"
              variant={appliedFilters.type === t ? "default" : "outline"}
              onClick={() => {
                setDraftFilters((prev) => ({ ...prev, type: t }));
                setAppliedFilters((prev) => ({ ...prev, type: t }));
                setPage(1);
              }}
              className="rounded-xl text-xs h-7 capitalize whitespace-nowrap"
            >
              {t === "all" ? "All Types" : t.replace(/_/g, " ")}
            </Button>
          ))}
        </div>

        {showMoreFilters && (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 border-t border-border/60 pt-3 text-xs">
            <div>
              <label className="text-[11px] font-medium text-muted-foreground">Department</label>
              <select
                aria-label="Filter by Department"
                value={draftFilters.department}
                onChange={(e) =>
                  setDraftFilters((prev) => ({ ...prev, department: e.target.value }))
                }
                className="mt-1 h-8 w-full rounded-lg border border-input bg-background px-2 text-xs"
              >
                <option value="">All Departments</option>
                {(metadata?.departments || []).map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[11px] font-medium text-muted-foreground">Employee</label>
              <select
                aria-label="Filter by Employee"
                value={draftFilters.employeeId}
                onChange={(e) =>
                  setDraftFilters((prev) => ({ ...prev, employeeId: e.target.value }))
                }
                className="mt-1 h-8 w-full rounded-lg border border-input bg-background px-2 text-xs"
              >
                <option value="">All Employees</option>
                {(metadata?.employees || []).map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.fullName || e.employeeCode} ({e.employeeCode || "—"})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[11px] font-medium text-muted-foreground">Approval Status</label>
              <select
                aria-label="Filter by Approval Status"
                value={draftFilters.status}
                onChange={(e) => setDraftFilters((prev) => ({ ...prev, status: e.target.value }))}
                className="mt-1 h-8 w-full rounded-lg border border-input bg-background px-2 text-xs"
              >
                <option value="">All Statuses</option>
                <option value="draft">Draft</option>
                <option value="pending_approval">Pending Approval</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
                <option value="processed">Processed</option>
                <option value="consumed">Consumed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>

            <div>
              <label className="text-[11px] font-medium text-muted-foreground">Processing Status</label>
              <select
                aria-label="Filter by Processing Status"
                value={draftFilters.processingStatus}
                onChange={(e) =>
                  setDraftFilters((prev) => ({ ...prev, processingStatus: e.target.value }))
                }
                className="mt-1 h-8 w-full rounded-lg border border-input bg-background px-2 text-xs"
              >
                <option value="">All Processing States</option>
                <option value="not_processed">Not Processed</option>
                <option value="queued">Queued for Payroll</option>
                <option value="processed">Processed</option>
                <option value="finalized">Finalized / Locked</option>
                <option value="excluded">Excluded</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <div>
                <label className="text-[11px] font-medium text-muted-foreground">Month</label>
                <Input
                  type="number"
                  min={1}
                  max={12}
                  placeholder="1–12"
                  value={draftFilters.payrollMonth}
                  onChange={(e) =>
                    setDraftFilters((prev) => ({ ...prev, payrollMonth: e.target.value }))
                  }
                  className="mt-1 h-8 rounded-lg text-xs"
                />
              </div>
              <div>
                <label className="text-[11px] font-medium text-muted-foreground">Year</label>
                <Input
                  type="number"
                  min={2020}
                  max={2100}
                  placeholder="2026"
                  value={draftFilters.payrollYear}
                  onChange={(e) =>
                    setDraftFilters((prev) => ({ ...prev, payrollYear: e.target.value }))
                  }
                  className="mt-1 h-8 rounded-lg text-xs"
                />
              </div>
            </div>

            <div>
              <label className="text-[11px] font-medium text-muted-foreground">Created From</label>
              <Input
                type="date"
                value={draftFilters.dateFrom}
                onChange={(e) =>
                  setDraftFilters((prev) => ({ ...prev, dateFrom: e.target.value }))
                }
                className="mt-1 h-8 rounded-lg text-xs"
              />
            </div>

            <div>
              <label className="text-[11px] font-medium text-muted-foreground">Created To</label>
              <Input
                type="date"
                value={draftFilters.dateTo}
                onChange={(e) =>
                  setDraftFilters((prev) => ({ ...prev, dateTo: e.target.value }))
                }
                className="mt-1 h-8 rounded-lg text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <div>
                <label className="text-[11px] font-medium text-muted-foreground">Min ₹</label>
                <Input
                  type="number"
                  placeholder="Min"
                  value={draftFilters.minAmount}
                  onChange={(e) =>
                    setDraftFilters((prev) => ({ ...prev, minAmount: e.target.value }))
                  }
                  className="mt-1 h-8 rounded-lg text-xs font-mono"
                />
              </div>
              <div>
                <label className="text-[11px] font-medium text-muted-foreground">Max ₹</label>
                <Input
                  type="number"
                  placeholder="Max"
                  value={draftFilters.maxAmount}
                  onChange={(e) =>
                    setDraftFilters((prev) => ({ ...prev, maxAmount: e.target.value }))
                  }
                  className="mt-1 h-8 rounded-lg text-xs font-mono"
                />
              </div>
            </div>
          </div>
        )}
      </GlassCard>

      {/* ── Variable Inputs Table ──────────────────────────────────── */}
      <GlassCard className="overflow-hidden p-0">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1040px] text-left text-xs">
            <thead className="bg-muted/40 text-muted-foreground border-b border-border/70 uppercase tracking-wider text-[11px] font-semibold">
              <tr>
                <th className="px-4 py-3.5">
                  <button
                    type="button"
                    onClick={() => toggleSort("employeeName")}
                    className="inline-flex items-center gap-1 hover:text-foreground"
                  >
                    Employee {renderSortIcon("employeeName")}
                  </button>
                </th>
                <th className="px-4 py-3.5">
                  <button
                    type="button"
                    onClick={() => toggleSort("type")}
                    className="inline-flex items-center gap-1 hover:text-foreground"
                  >
                    Input Type {renderSortIcon("type")}
                  </button>
                </th>
                <th className="px-4 py-3.5">Description / Reason</th>
                <th className="px-4 py-3.5 font-mono">
                  <button
                    type="button"
                    onClick={() => toggleSort("units")}
                    className="inline-flex items-center gap-1 hover:text-foreground"
                  >
                    Units / Qty {renderSortIcon("units")}
                  </button>
                </th>
                <th className="px-4 py-3.5 font-mono text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort("amountPaise")}
                    className="inline-flex items-center gap-1 hover:text-foreground ml-auto"
                  >
                    Amount (INR) {renderSortIcon("amountPaise")}
                  </button>
                </th>
                <th className="px-4 py-3.5">
                  <button
                    type="button"
                    onClick={() => toggleSort("status")}
                    className="inline-flex items-center gap-1 hover:text-foreground"
                  >
                    Status {renderSortIcon("status")}
                  </button>
                </th>
                <th className="px-4 py-3.5">
                  <button
                    type="button"
                    onClick={() => toggleSort("createdAt")}
                    className="inline-flex items-center gap-1 hover:text-foreground"
                  >
                    Created Date {renderSortIcon("createdAt")}
                  </button>
                </th>
                <th className="px-4 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {loading || !periodsInitialized ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={`skeleton-${i}`}>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <Skeleton className="h-8 w-8 rounded-full" />
                        <div className="space-y-1.5">
                          <Skeleton className="h-3.5 w-32" />
                          <Skeleton className="h-3 w-20" />
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3"><Skeleton className="h-5 w-20 rounded-full" /></td>
                    <td className="px-4 py-3"><Skeleton className="h-3.5 w-44" /></td>
                    <td className="px-4 py-3"><Skeleton className="h-3.5 w-16" /></td>
                    <td className="px-4 py-3"><Skeleton className="h-3.5 w-20 ml-auto" /></td>
                    <td className="px-4 py-3"><Skeleton className="h-5 w-24 rounded-full" /></td>
                    <td className="px-4 py-3"><Skeleton className="h-3.5 w-24" /></td>
                    <td className="px-4 py-3"><Skeleton className="h-7 w-24 ml-auto" /></td>
                  </tr>
                ))
              ) : filteredAndSortedInputs.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-muted-foreground">
                    <Banknote className="h-8 w-8 mx-auto mb-2 text-muted-foreground/60" />
                    <p className="font-semibold text-foreground text-sm">
                      {loadError ? "Unable to Load Variable Inputs" : "No Variable Inputs Found"}
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {loadError
                        ? loadError
                        : backendUnavailable
                          ? "The variable inputs request failed. Retry or contact your administrator."
                          : "Adjust your search/filters or click 'New Input' to add overtime, bonus, incentive, or reimbursement entries."}
                    </p>
                  </td>
                </tr>
              ) : (
                filteredAndSortedInputs.map((inp) => (
                  <tr key={inp.id} className="hover:bg-muted/40 transition-colors">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <EmployeeAvatar
                          src={inp.profileImage}
                          name={inp.employeeName || inp.employeeCode || "Employee"}
                          className="h-8 w-8 rounded-full object-cover shrink-0 border border-border/70"
                          fallbackClassName="h-8 w-8 rounded-full inline-flex items-center justify-center bg-primary/10 font-semibold text-primary text-[11px] shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="font-semibold text-foreground truncate">
                            {inp.employeeName || "Employee Unavailable"}
                          </div>
                          <div className="text-[11px] text-muted-foreground font-mono truncate">
                            {inp.employeeCode || "Code Not Available"}
                            {inp.department ? ` • ${inp.department}` : ""}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-3">
                      <Badge variant="outline" className="text-[10px] font-medium whitespace-nowrap">
                        {formatInputTypeLabel(inp.type, inp.typeRaw)}
                      </Badge>
                    </td>

                    <td className="px-4 py-3 max-w-xs">
                      <div className="text-foreground/90 truncate" title={inp.description}>
                        {inp.description || "—"}
                      </div>
                      {inp.reason && inp.reason !== inp.description && (
                        <div className="text-[10px] text-muted-foreground truncate">
                          {inp.reason}
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-3 font-mono whitespace-nowrap">
                      {formatUnitsWithType(inp)}
                    </td>

                    <td className="px-4 py-3 font-mono font-semibold text-right text-foreground tabular-nums whitespace-nowrap">
                      {inp.amountFormatted !== "—" ? (
                        inp.amountFormatted
                      ) : (
                        <span className="font-sans font-normal text-muted-foreground">
                          Amount Not Configured
                        </span>
                      )}
                    </td>

                    <td className="px-4 py-3">
                      <div className="space-y-0.5">
                        <Badge
                          variant="outline"
                          className={`text-[10px] font-medium whitespace-nowrap ${getVariableStatusBadgeClass(inp.status)}`}
                        >
                          {formatVariableStatusLabel(inp.status, inp.statusRaw)}
                        </Badge>
                        {inp.processingStatus !== "unknown" &&
                          inp.processingStatus !== "not_processed" &&
                          inp.status !== "processed" &&
                          inp.status !== "consumed" && (
                            <div className="text-[10px] text-muted-foreground">
                              {formatProcessingStatusLabel(
                                inp.processingStatus,
                                inp.processingStatusRaw
                              )}
                            </div>
                          )}
                      </div>
                    </td>

                    <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">
                      {inp.createdAt ? formatDate(inp.createdAt) : "Date Not Available"}
                    </td>

                    <td className="px-4 py-3 text-right">
                      <VariableInputActionMenu
                        input={inp}
                        canApprove={canApprove}
                        onViewDetails={(item) => {
                          setDetailInput(item);
                          setDrawerOpen(true);
                        }}
                        onOpenApprove={(item) => {
                          setAuditTarget(item);
                          setAuditMode("approve");
                        }}
                        onOpenReject={(item) => {
                          setAuditTarget(item);
                          setAuditMode("reject");
                        }}
                      />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* ── Pagination Footer ─────────────────────────────────────── */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 px-4 py-3 text-xs text-muted-foreground">
          <div>
            Showing{" "}
            <strong className="text-foreground">
              {filteredAndSortedInputs.length > 0 ? (page - 1) * limit + 1 : 0}–
              {(page - 1) * limit + filteredAndSortedInputs.length}
            </strong>{" "}
            of{" "}
            <strong className="text-foreground">
              {formatCount(backendTotal || filteredAndSortedInputs.length)}
            </strong>{" "}
            records
          </div>

          <div className="flex items-center gap-3">
            <label className="flex items-center gap-1.5">
              <span>Rows:</span>
              <select
                aria-label="Rows per page"
                value={limit}
                onChange={(e) => {
                  setLimit(Number(e.target.value));
                  setPage(1);
                }}
                className="h-7 rounded-lg border border-input bg-background px-2 text-xs text-foreground"
              >
                <option value={10}>10</option>
                <option value={20}>20</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
            </label>

            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="h-7 px-2 rounded-lg text-xs gap-1"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Prev
              </Button>
              <span className="px-2 tabular-nums">
                Page {page} / {totalPages}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="h-7 px-2 rounded-lg text-xs gap-1"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </div>
      </GlassCard>

      {/* ── Variable Input Details Drawer ──────────────────────────── */}
      <VariableInputDetailsDrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        input={detailInput}
        canApprove={canApprove}
        onOpenApprove={(item) => {
          setAuditTarget(item);
          setAuditMode("approve");
        }}
        onOpenReject={(item) => {
          setAuditTarget(item);
          setAuditMode("reject");
        }}
      />

      {/* ── Create Variable Input Dialog ───────────────────────────── */}
      <CreateVariableInputDialog
        open={createModalOpen}
        onOpenChange={setCreateModalOpen}
        periods={periods}
        defaultPeriodId={selectedPeriodId}
        employees={metadata?.employees || []}
        components={metadata?.components || []}
        submitting={creating}
        onCreate={handleCreateInput}
      />

      {/* ── Approve / Reject Audit Dialog ──────────────────────────── */}
      <ApproveRejectVariableInputDialog
        mode={auditMode}
        input={auditTarget}
        submitting={submittingAudit}
        onClose={() => {
          setAuditMode(null);
          setAuditTarget(null);
        }}
        onConfirm={handleAuditConfirm}
      />

      {/* ── Bulk Import Modal ──────────────────────────────────────── */}
      <Dialog open={bulkModalOpen} onOpenChange={setBulkModalOpen}>
        <DialogContent className="sm:max-w-lg rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">
              Bulk Variable Inputs Upload (CSV)
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Upload a CSV file containing overtime, bonuses, incentives, or adjustments for multiple employees.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            <div className="rounded-xl border border-dashed border-border/80 p-6 text-center space-y-2">
              <Upload className="h-6 w-6 mx-auto text-primary" />
              <div>
                <label className="font-semibold cursor-pointer text-primary hover:underline">
                  {parsingBulk ? "Validating CSV..." : "Choose CSV File"}
                  <input
                    id="bulk-var-input"
                    type="file"
                    accept=".csv"
                    onChange={(e) => void handleBulkUpload(e)}
                    className="hidden"
                  />
                </label>
                {bulkFile && (
                  <p className="text-[11px] font-mono text-foreground mt-1">{bulkFile.name}</p>
                )}
                <p className="text-[10px] text-muted-foreground mt-1">
                  Required columns: EmployeeCode, InputType, Amount, Units, Description
                </p>
              </div>
            </div>

            {bulkPreview && (
              <div className="space-y-3 pt-2 border-t border-border/60">
                <div className="flex items-center justify-between font-semibold text-foreground">
                  <span>Validation Preview</span>
                  <span>Total Amount: {bulkPreview.totalAmountFormatted}</span>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                    <span className="font-bold">{bulkPreview.validRows}</span> Valid Rows
                  </div>
                  <div className="p-2 rounded-lg bg-rose-500/10 text-rose-700 dark:text-rose-300">
                    <span className="font-bold">{bulkPreview.invalidRows}</span> Errors
                  </div>
                  <div className="p-2 rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-300">
                    <span className="font-bold">{bulkPreview.duplicateRows}</span> Duplicates
                  </div>
                </div>

                {bulkPreview.errors.length > 0 && (
                  <div className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-3 space-y-1">
                    <span className="font-semibold text-rose-600">Row Errors (Skipped)</span>
                    <ul className="list-disc pl-4 text-[10px] text-muted-foreground space-y-0.5">
                      {bulkPreview.errors.slice(0, 3).map((err, i) => (
                        <li key={i}>
                          Row {err.rowNumber} ({err.employeeCode}): {err.errorMessage}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setBulkModalOpen(false);
                setBulkPreview(null);
              }}
              className="rounded-xl text-xs"
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!bulkPreview || bulkPreview.validRows === 0 || applyingBulk}
              onClick={() => void handleApplyBulk()}
              className="rounded-xl text-xs"
            >
              {applyingBulk ? "Applying..." : `Apply ${bulkPreview?.validRows || 0} Records`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
