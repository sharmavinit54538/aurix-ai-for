"use client";

import { useState, useMemo, useCallback } from "react";
import { useRouterState } from "@tanstack/react-router";
import { useCurrentRole } from "@/lib/use-current-role";
import { hasPermission } from "@/lib/permissions";
import { EmployeeShiftsView } from "@/features/portal/employee/components/EmployeeShiftsView";
import { Clock, Plus, Search, Users, AlertCircle, RefreshCw, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  useShiftsQuery,
  useShiftQuery,
  useShiftEmployeesQuery,
  useCreateShift,
  useUpdateShift,
  useDeleteShift,
  useAssignShift,
} from "./hooks/useShifts";
import { ShiftCard } from "./components/ShiftCard";
import { ShiftStats } from "./components/ShiftStats";
import { ShiftFilters } from "./components/ShiftFilters";
import { ShiftFormDialog } from "./components/ShiftFormDialog";
import { AssignShiftDialog } from "./components/AssignShiftDialog";
import { DeleteShiftDialog } from "./components/DeleteShiftDialog";
import { ChangeRequestsPanel } from "./components/ChangeRequestsPanel";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import type { Shift, ShiftCreatePayload, ShiftAssignPayload, WeekDay } from "@/services/attendance/types";
import { formatHHmmTo12h, formatDateOnly } from "@/lib/datetime";

export function ShiftsPage() {
  const currentRole = useCurrentRole();
  const [managerSelfView, setManagerSelfView] = useState(false);

  if (currentRole === "employee") {
    return <EmployeeShiftsView />;
  }

  if (currentRole === "manager" && managerSelfView) {
    return (
      <div className="space-y-4">
        <div className="flex justify-end">
          <Button variant="outline" size="sm" onClick={() => setManagerSelfView(false)} className="text-xs">
            Back to Team Shifts & Approvals
          </Button>
        </div>
        <EmployeeShiftsView />
      </div>
    );
  }

  return (
    <ShiftsManagementView
      currentRole={currentRole}
      onOpenMyShift={currentRole === "manager" ? () => setManagerSelfView(true) : undefined}
    />
  );
}

function ShiftsManagementView({
  currentRole,
  onOpenMyShift,
}: {
  currentRole: string | null | undefined;
  onOpenMyShift?: () => void;
}) {
  const router = useRouterState();
  const canWrite =
    hasPermission(currentRole, "attendance:manage") ||
    hasPermission(currentRole, "hr:manage") ||
    hasPermission(currentRole, "workforce:manage");
  const canReviewRequests = canWrite || hasPermission(currentRole, "team:attendance");

  // Query params for server-side filtering
  const searchParams = router.location.search as Record<string, unknown>;
  const [page, setPage] = useState(searchParams?.page ? Number(searchParams.page) || 1 : 1);
  const [limit] = useState(20);

  // Client-side state
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | "day" | "night">("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");

  // Dialog states
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingShift, setEditingShift] = useState<Shift | null>(null);
  const [isAssignOpen, setIsAssignOpen] = useState(false);
  const [assignShift, setAssignShift] = useState<Shift | null>(null);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [shiftToDelete, setShiftToDelete] = useState<Shift | null>(null);
  const [detailShift, setDetailShift] = useState<Shift | null>(null);
  const [empSearch, setEmpSearch] = useState("");
  const [empPage, setEmpPage] = useState(1);

  // Active tab
  const [activeTab, setActiveTab] = useState<"shifts" | "change-requests">("shifts");

  // Queries
  const { data: shiftsData, isLoading, isError, error, refetch } = useShiftsQuery({
    search: search || undefined,
    is_active: statusFilter === "all" ? undefined : statusFilter === "active",
    night_shift: typeFilter === "all" ? undefined : typeFilter === "night",
    page,
    limit,
  });

  const detailShiftId = detailShift?.id ?? "";
  const { data: freshDetailShift } = useShiftQuery(detailShiftId);
  const {
    data: assignedEmployeesData,
    isLoading: loadingEmployees,
    isError: isEmployeesError,
    error: employeesError,
    refetch: refetchEmployees,
  } = useShiftEmployeesQuery(
    detailShiftId,
    { page: empPage, limit: 15, search: empSearch || undefined },
    { queryKey: ["shifts", "employees", detailShiftId, { page: empPage, limit: 15, search: empSearch || undefined }], enabled: !!detailShiftId } as any
  );

  // Mutations
  const createMutation = useCreateShift({
    onSuccess: () => {
      toast.success("Shift created successfully");
      refetch();
    },
    onError: (err) => toast.error(err.message),
  });

  const updateMutation = useUpdateShift({
    onSuccess: () => {
      toast.success("Shift updated successfully");
      refetch();
    },
    onError: (err) => toast.error(err.message),
  });

  const deleteMutation = useDeleteShift({
    onSuccess: (result) => {
      if (result.reassigned) {
        toast.success("Shift deleted and employees reassigned");
      } else {
        toast.success("Shift deleted successfully");
      }
      refetch();
    },
    onError: (err) => toast.error(err.message),
  });

  const assignMutation = useAssignShift({
    onSuccess: (result) => {
      if (result.skipped && result.skipped.length > 0) {
        toast.warning(`Assigned ${result.assigned_count} employees. ${result.skipped.length} skipped (${result.skipped.map((s) => s.reason).join(", ")}).`);
      } else {
        toast.success(`Assigned ${result.assigned_count} employees`);
      }
      refetch();
    },
    onError: (err) => toast.error(err.message),
  });

  const handleSearchChange = useCallback((value: string) => {
    setSearch(value);
    setPage(1);
  }, []);

  const handleTypeFilterChange = useCallback((value: "all" | "day" | "night") => {
    setTypeFilter(value);
    setPage(1);
  }, []);

  const handleStatusFilterChange = useCallback((value: "all" | "active" | "inactive") => {
    setStatusFilter(value);
    setPage(1);
  }, []);

  // Handlers
  const openCreateDialog = useCallback(() => {
    setEditingShift(null);
    setIsFormOpen(true);
  }, []);

  const openEditDialog = useCallback((shift: Shift) => {
    setEditingShift(shift);
    setIsFormOpen(true);
  }, []);

  const handleFormSubmit = useCallback(async (data: {
    name: string;
    code: string;
    startTime: string;
    endTime: string;
    gracePeriodMinutes: number;
    breakDurationMinutes: number;
    nightShift: boolean;
    nightPremiumPercent: number;
    workingDays: string[];
    description?: string;
    isActive: boolean;
  }) => {
    // Convert to snake_case for API
    const apiData: ShiftCreatePayload = {
      name: data.name,
      code: data.code,
      start_time: data.startTime,
      end_time: data.endTime,
      grace_period_minutes: data.gracePeriodMinutes,
      break_duration_minutes: data.breakDurationMinutes,
      night_shift: data.nightShift,
      night_premium_percent: data.nightPremiumPercent,
      working_days: data.workingDays as WeekDay[],
      description: data.description,
      is_active: data.isActive,
    };
    if (editingShift) {
      await updateMutation.mutateAsync({ id: editingShift.id, data: apiData });
    } else {
      await createMutation.mutateAsync(apiData);
    }
    setEditingShift(null);
  }, [editingShift, createMutation, updateMutation]);

  const openAssignDialog = useCallback((shift: Shift) => {
    if (!shift.is_active) {
      toast.error("Cannot assign employees to an inactive shift.");
      return;
    }
    setAssignShift(shift);
    setIsAssignOpen(true);
  }, []);

  const openDetailDialog = useCallback((shift: Shift) => {
    setDetailShift(shift);
    setEmpSearch("");
    setEmpPage(1);
  }, []);

  const handleAssign = useCallback(async (payload: { employeeIds: string[]; effectiveDate: string; notes?: string }) => {
    if (!assignShift) return;
    // Convert to snake_case for the API
    const apiPayload: ShiftAssignPayload = {
      employee_ids: payload.employeeIds,
      effective_date: payload.effectiveDate,
      notes: payload.notes,
    };
    await assignMutation.mutateAsync({ shiftId: assignShift.id, payload: apiPayload });
  }, [assignShift, assignMutation]);

  const openDeleteDialog = useCallback((shift: Shift) => {
    setShiftToDelete(shift);
    setIsDeleteOpen(true);
  }, []);

  const handleDelete = useCallback(async (reassignTo?: string) => {
    if (!shiftToDelete) return;
    await deleteMutation.mutateAsync({ id: shiftToDelete.id, reassignTo });
    setShiftToDelete(null);
  }, [shiftToDelete, deleteMutation]);

  const shifts = shiftsData?.items ?? [];
  const total = shiftsData?.total ?? 0;

  // Stats from loaded data
  const stats = useMemo(() => {
    const active = shifts.filter((s) => s.is_active).length;
    const night = shifts.filter((s) => s.night_shift).length;
    const assigned = shifts.reduce((sum, s) => sum + (s.assigned_employees_count || 0), 0);
    const defaultShiftName = shifts.find((s) => s.is_default)?.name ?? null;
    return { total: shifts.length, active, night, assigned, defaultShiftName };
  }, [shifts]);

  const displayedDetailShift = freshDetailShift ?? detailShift;

  return (
    <div className="space-y-6 pb-20">
      {/* ── Action Bar ── */}
      {(canWrite || onOpenMyShift) && (
        <div className="flex justify-end gap-2">
          {onOpenMyShift && (
            <Button variant="outline" onClick={onOpenMyShift} className="h-9 text-xs">
              View My Shift
            </Button>
          )}
          {canWrite && (
            <Button onClick={openCreateDialog} className="h-9 gap-1.5 text-xs bg-gradient-to-r from-indigo-500 to-purple-600 text-white shadow-lg shadow-indigo-500/20 hover:from-indigo-600 hover:to-purple-700">
              <Plus className="h-4 w-4" />
              Create Shift
            </Button>
          )}
        </div>
      )}

      {/* ── Stats ── */}
      <ShiftStats
        total={total}
        active={stats.active}
        night={stats.night}
        assigned={stats.assigned}
        defaultShiftName={stats.defaultShiftName}
        loading={isLoading}
      />

      {/* ── Tabs ── */}
      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as "shifts" | "change-requests")} className="space-y-4">
        <TabsList className="bg-card/60 border border-border p-1">
          <TabsTrigger value="shifts" className="gap-1.5 text-xs">
            <Clock className="h-3.5 w-3.5" /> Shifts ({total})
          </TabsTrigger>
          {canReviewRequests && (
            <TabsTrigger value="change-requests" className="gap-1.5 text-xs">
              <Users className="h-3.5 w-3.5" /> Change Requests
            </TabsTrigger>
          )}
        </TabsList>

        {/* ── Shifts Tab ── */}
        <TabsContent value="shifts" className="space-y-4">
          {/* Filters */}
          <ShiftFilters
            search={search}
            onSearchChange={handleSearchChange}
            typeFilter={typeFilter}
            onTypeFilterChange={handleTypeFilterChange}
            statusFilter={statusFilter}
            onStatusFilterChange={handleStatusFilterChange}
          />

          {/* List */}
          {isLoading && shifts.length === 0 ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3" aria-label="Loading shifts">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-56 animate-pulse rounded-2xl border border-border bg-card/40 p-5" />
              ))}
            </div>
          ) : isError ? (
            <div className="flex flex-col items-center justify-center p-12 border border-destructive/30 rounded-2xl bg-destructive/5 gap-3 text-center">
              <AlertCircle className="h-8 w-8 text-destructive" />
              <h3 className="font-semibold text-sm text-destructive">Failed to Load Shifts</h3>
              <p className="text-xs text-muted-foreground max-w-md">
                {error instanceof Error ? error.message : "Unable to load shift templates from backend."}
              </p>
              <Button variant="outline" size="sm" onClick={() => refetch()} className="gap-1.5 text-xs">
                <RefreshCw className="h-3.5 w-3.5" /> Retry
              </Button>
            </div>
          ) : shifts.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-16 border border-dashed border-border rounded-2xl bg-card/20 gap-3 text-center">
              <Clock className="h-10 w-10 text-muted-foreground/50" />
              <h3 className="font-semibold text-sm">No Shifts Found</h3>
              <p className="text-xs text-muted-foreground max-w-md">
                {total === 0
                  ? "No work shifts have been created yet."
                  : "No shifts match your search and filter criteria."}
              </p>
              {canWrite && total === 0 && (
                <Button size="sm" onClick={openCreateDialog} className="mt-2 text-xs gap-1.5">
                  <Plus className="h-3.5 w-3.5" /> Create First Shift
                </Button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {shifts.map((s) => (
                <ShiftCard
                  key={s.id}
                  shift={s}
                  onEdit={openEditDialog}
                  onAssign={openAssignDialog}
                  onDelete={openDeleteDialog}
                  onViewEmployees={openDetailDialog}
                  canEdit={canWrite}
                />
              ))}
            </div>
          )}

          {/* Pagination */}
          {total > limit && (
            <div className="flex items-center justify-center gap-2">
              <Button variant="outline" size="sm" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1 || isLoading}>
                Previous
              </Button>
              <span className="text-xs text-muted-foreground">Page {page} of {Math.ceil(total / limit)}</span>
              <Button variant="outline" size="sm" onClick={() => setPage((p) => Math.min(Math.ceil(total / limit), p + 1))} disabled={page >= Math.ceil(total / limit) || isLoading}>
                Next
              </Button>
            </div>
          )}
        </TabsContent>

        {/* ── Change Requests Tab ── */}
        {canReviewRequests && (
          <TabsContent value="change-requests" className="space-y-4">
            <ChangeRequestsPanel />
          </TabsContent>
        )}
      </Tabs>

      {/* ── Shift Details & Assigned Employees Dialog ── */}
      <Dialog open={!!detailShift} onOpenChange={(o) => { if (!o) setDetailShift(null); }}>
        <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {displayedDetailShift?.name}
              {displayedDetailShift?.code && (
                <Badge variant="outline" className="font-mono text-[10px]">
                  {displayedDetailShift.code}
                </Badge>
              )}
            </DialogTitle>
            <DialogDescription>
              {displayedDetailShift
                ? `${formatHHmmTo12h(displayedDetailShift.start_time)} – ${formatHHmmTo12h(displayedDetailShift.end_time)} · ${displayedDetailShift.work_hours}h net work · ${displayedDetailShift.grace_period_minutes}m grace`
                : ""}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <div className="flex items-center justify-between gap-2">
              <div className="relative flex-1">
                <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-2.5" />
                <Input
                  value={empSearch}
                  onChange={(e) => { setEmpSearch(e.target.value); setEmpPage(1); }}
                  placeholder="Search assigned employees..."
                  className="pl-8 h-8 text-xs"
                />
              </div>
              {canWrite && displayedDetailShift?.is_active && (
                <Button
                  size="sm"
                  className="h-8 text-xs gap-1"
                  onClick={() => {
                    const target = displayedDetailShift;
                    setDetailShift(null);
                    openAssignDialog(target);
                  }}
                >
                  <Users className="h-3.5 w-3.5" /> Assign More
                </Button>
              )}
            </div>

            <div className="rounded-xl border border-border bg-card/40 max-h-72 overflow-y-auto divide-y divide-border/50">
              {loadingEmployees ? (
                <div className="p-8 text-center text-xs text-muted-foreground flex items-center justify-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading assigned employees...
                </div>
              ) : isEmployeesError ? (
                <div className="p-6 text-center space-y-2">
                  <p className="text-xs text-destructive">
                    {employeesError instanceof Error ? employeesError.message : "Failed to load assigned employees."}
                  </p>
                  <Button variant="outline" size="sm" onClick={() => refetchEmployees()} className="h-7 text-xs gap-1">
                    <RefreshCw className="h-3 w-3" /> Retry
                  </Button>
                </div>
              ) : (assignedEmployeesData?.items ?? []).length === 0 ? (
                <div className="p-8 text-center text-xs text-muted-foreground">
                  No employees are currently assigned to this shift.
                </div>
              ) : (
                (assignedEmployeesData?.items ?? []).map((emp) => (
                  <div key={emp.id} className="flex items-center justify-between px-3.5 py-2.5 text-xs">
                    <div>
                      <div className="font-medium text-foreground">{emp.full_name}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {emp.department} · {emp.designation}
                      </div>
                    </div>
                    <Badge variant="outline" className="text-[10px] font-mono">
                      Since {formatDateOnly(emp.effective_date)}
                    </Badge>
                  </div>
                ))
              )}
            </div>

            {assignedEmployeesData && assignedEmployeesData.total > 15 && (
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>
                  Total assigned: {assignedEmployeesData.total}
                </span>
                <div className="flex gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs"
                    disabled={empPage <= 1}
                    onClick={() => setEmpPage((p) => Math.max(1, p - 1))}
                  >
                    Prev
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs"
                    disabled={empPage >= Math.ceil(assignedEmployeesData.total / 15)}
                    onClick={() => setEmpPage((p) => p + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setDetailShift(null)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Create / Edit Shift Dialog ── */}
      <ShiftFormDialog
        open={isFormOpen}
        onOpenChange={setIsFormOpen}
        onSubmit={handleFormSubmit}
        initialData={editingShift ? {
          name: editingShift.name,
          code: editingShift.code,
          startTime: editingShift.start_time,
          endTime: editingShift.end_time,
          gracePeriodMinutes: editingShift.grace_period_minutes,
          breakDurationMinutes: editingShift.break_duration_minutes,
          nightShift: editingShift.night_shift,
          nightPremiumPercent: editingShift.night_premium_percent,
          workingDays: editingShift.working_days,
          description: editingShift.description,
          isActive: editingShift.is_active,
        } : null}
        submitting={createMutation.isPending || updateMutation.isPending}
        isEditing={!!editingShift}
        assignedEmployeesCount={editingShift?.assigned_employees_count ?? 0}
        isDefault={editingShift?.is_default ?? false}
      />

      {/* ── Assign Shift Dialog ── */}
      <AssignShiftDialog
        open={isAssignOpen}
        onOpenChange={setIsAssignOpen}
        shift={assignShift}
        onAssign={handleAssign}
        assigning={assignMutation.isPending}
      />

      {/* ── Delete Confirmation Dialog ── */}
      <DeleteShiftDialog
        open={isDeleteOpen}
        onOpenChange={setIsDeleteOpen}
        shift={shiftToDelete}
        onConfirm={handleDelete}
        deleting={deleteMutation.isPending}
      />
    </div>
  );
}

export default ShiftsPage;