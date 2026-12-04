import { getShiftTypeDot } from "@/lib/color-maps";
import { statusBadgeClass } from "@/lib/status-styles";
import { useState, useMemo, useEffect, useCallback, useRef } from "react";
import { useRouterState } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import Papa from "papaparse";
import { useAurix } from "@/lib/aurix-store";
import { useCurrentRole } from "@/lib/use-current-role";
import { hasPermission } from "@/lib/permissions";
import { EmployeeRostersView } from "@/features/portal/employee/components/EmployeeRostersView";
import { buildSafeCsv } from "@/features/payroll/utils/csvProtection";
import {
  addDaysISO,
  formatDateOnly,
  getCurrentYearMonthDayInTz,
  getMonthRangeISO,
  getWeekDaysFromISO,
  isOvernight,
  isValidISODate,
  todayInTz,
} from "@/lib/datetime";
import {
  Plus,
  Upload,
  Download,
  Clock,
  AlertTriangle,
  CheckCircle2,
  X,
  Search,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Calendar,
  List,
  MapPin,
  Building2,
  User,
  Layers,
  Copy,
  Trash2,
  Edit,
  Loader2,
  AlertCircle,
  Moon,
  Palmtree,
  ShieldAlert,
  FileSpreadsheet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import apiInstance from "@/api/apiInstance";
import { attendanceApi } from "@/services/attendanceApi";
import {
  getRostersPaginated,
  createRosterPlan,
  getShiftViolations,
} from "@/services/attendance/rostersApi";
import { getEmployeeShiftOptions } from "@/services/attendance/shiftsApi";
import type {
  HolidayRecord,
  RosterEntryRecord,
  RosterCreatePayload,
  ShiftOption,
  ShiftViolationRecord,
} from "@/services/attendance/types";

export type RosterEntry = RosterEntryRecord;

export interface EmployeeItem {
  id: string;
  name: string;
  code: string;
  dept: string;
  role: string;
  mgr: string;
}

const FALLBACK_SHIFT_LABELS = [
  "Morning",
  "Evening",
  "Night",
  "Off Day",
  "Leave",
  "Holiday",
  "Training",
  "WFH",
  "Overtime",
] as const;

type ConflictItem = {
  id: string;
  entryId?: string;
  duplicateIds?: string[];
  employeeName: string;
  type: string;
  date: string;
  message: string;
  severity?: string;
};

type ImportPreviewRow = {
  rowNumber: number;
  employeeRaw: string;
  resolvedEmployeeId: string | null;
  resolvedEmployeeName: string;
  date: string;
  shift: string;
  startTime: string;
  endTime: string;
  location: string;
  status: "Approved" | "Pending" | "Rejected";
  validationStatus: "valid" | "duplicate" | "error";
  reason?: string;
};

export default function RostersPage() {
  const router = useRouterState();
  const pathname = router.location.pathname;
  const searchParams = router.location.search as Record<string, any>;
  const viewParam = searchParams?.view;
  const employeeIdParam = searchParams?.employeeId;

  const currentRole = useCurrentRole();
  const [showMyRoster, setShowMyRoster] = useState(false);

  const isEmployeeOnly =
    currentRole === "employee" ||
    viewParam === "my" ||
    pathname.startsWith("/dashboard/employee");

  if (isEmployeeOnly) {
    return <EmployeeRostersView employeeId={employeeIdParam || undefined} />;
  }

  if (currentRole === "manager" && showMyRoster) {
    return (
      <div className="space-y-4">
        <div className="flex justify-end">
          <Button variant="outline" size="sm" onClick={() => setShowMyRoster(false)} className="text-xs">
            Back to Team Roster Planner
          </Button>
        </div>
        <EmployeeRostersView employeeId={employeeIdParam || undefined} />
      </div>
    );
  }

  return (
    <RostersManagementView
      onOpenMyRoster={currentRole === "manager" ? () => setShowMyRoster(true) : undefined}
    />
  );
}

function RostersManagementView({ onOpenMyRoster }: { onOpenMyRoster?: () => void }) {
  const ws = useAurix();
  const queryClient = useQueryClient();
  const currentRole = useCurrentRole();
  const companyTz = ws.company?.timezone;
  const companyToday = todayInTz(companyTz);

  const canManageAdminRosters =
    hasPermission(currentRole, "attendance:manage") ||
    hasPermission(currentRole, "hr:manage") ||
    hasPermission(currentRole, "workforce:manage");
  const canManageTeamRosters = canManageAdminRosters || hasPermission(currentRole, "team:attendance");

  const [rosters, setRosters] = useState<RosterEntry[]>([]);
  const [rosterTotal, setRosterTotal] = useState(0);
  const [employees, setEmployees] = useState<EmployeeItem[]>([]);
  const [empPage, setEmpPage] = useState(1);
  const [empLimit] = useState(25);
  const [empTotal, setEmpTotal] = useState(0);
  const [shiftOptions, setShiftOptions] = useState<ShiftOption[]>([]);
  const [departmentsList, setDepartmentsList] = useState<string[]>([]);
  const [holidays, setHolidays] = useState<HolidayRecord[]>([]);
  const [serverViolations, setServerViolations] = useState<ShiftViolationRecord[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"calendar" | "list">("calendar");
  const [calendarView, setCalendarView] = useState<"Day" | "Week" | "Month" | "Timeline">("Week");
  const [anchorDate, setAnchorDate] = useState<string>(companyToday);

  // Filters
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [deptFilter, setDeptFilter] = useState("all");
  const [shiftFilter, setShiftFilter] = useState("all");
  const [locationFilter, setLocationFilter] = useState("all");
  const [managerFilter, setManagerFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  // Save/sync indicator + mutation locks
  const [autoSaveStatus, setAutoSaveStatus] = useState("Synced with server");
  const [savingAssign, setSavingAssign] = useState(false);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [creatingPlan, setCreatingPlan] = useState(false);
  const [deletingEntry, setDeletingEntry] = useState(false);
  const [updatingEntryIds, setUpdatingEntryIds] = useState<Record<string, boolean>>({});
  const [checkingViolations, setCheckingViolations] = useState(false);

  // Modals
  const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);
  const [entryToDelete, setEntryToDelete] = useState<RosterEntry | null>(null);

  // Conflict Resolution Preview Modal
  const [isConflictModalOpen, setIsConflictModalOpen] = useState(false);
  const [resolvingConflictId, setResolvingConflictId] = useState<string | null>(null);

  // Duplicate Schedule Modal
  const [duplicateSource, setDuplicateSource] = useState<RosterEntry | null>(null);
  const [duplicateEmployeeId, setDuplicateEmployeeId] = useState("");
  const [duplicateDate, setDuplicateDate] = useState("");
  const [duplicating, setDuplicating] = useState(false);

  // Import CSV Modal
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importPreviewRows, setImportPreviewRows] = useState<ImportPreviewRow[]>([]);
  const [importError, setImportError] = useState<string | null>(null);
  const [importingSchedule, setImportingSchedule] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Assign / Edit Form State (uses employee UUID, NOT emp.code)
  const [formEmployeeId, setFormEmployeeId] = useState("");
  const [formShift, setFormShift] = useState<string>("Morning");
  const [formShiftId, setFormShiftId] = useState<string>("");
  const [formDate, setFormDate] = useState<string>(companyToday);
  const [formStartTime, setFormStartTime] = useState("09:00");
  const [formEndTime, setFormEndTime] = useState("18:00");
  const [formBreak, setFormBreak] = useState("60 mins");
  const [formLocation, setFormLocation] = useState(ws.company?.city || "Office");
  const [formStatus, setFormStatus] = useState<RosterEntry["status"]>("Approved");
  const [formRecurring, setFormRecurring] = useState(false);
  const [formNotes, setFormNotes] = useState("");

  // Create Roster Plan Form
  const [createRosterName, setCreateRosterName] = useState("");
  const [createRosterDept, setCreateRosterDept] = useState("all");
  const [createRosterLocation, setCreateRosterLocation] = useState("");
  const [createRosterStart, setCreateRosterStart] = useState(companyToday);
  const [createRosterEnd, setCreateRosterEnd] = useState(() => addDaysISO(companyToday, 6));
  const [createRosterNotes, setCreateRosterNotes] = useState("");

  // Drag and drop state
  const [draggingEntryId, setDraggingEntryId] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setEmpPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const invalidateCrossModule = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ["rosters"] });
    queryClient.invalidateQueries({ queryKey: ["shifts"] });
    queryClient.invalidateQueries({ queryKey: ["attendance"] });
    queryClient.invalidateQueries({ queryKey: ["manager"] });
    queryClient.invalidateQueries({ queryKey: ["portal-self-service"] });
  }, [queryClient]);

  // Visible period range derived deterministically in company timezone
  const visiblePeriod = useMemo(() => {
    if (calendarView === "Day") {
      return {
        dateFrom: anchorDate,
        dateTo: anchorDate,
        days: [
          {
            dayName: formatDateOnly(anchorDate, { weekday: "short" }),
            dateStr: anchorDate,
            label: formatDateOnly(anchorDate, { day: "numeric", month: "short" }),
          },
        ],
      };
    }
    if (calendarView === "Month") {
      const [yStr, mStr] = anchorDate.split("-");
      const year = Number(yStr);
      const monthIdx0 = Number(mStr) - 1;
      const range = getMonthRangeISO(year, monthIdx0);
      const days = Array.from({ length: range.daysInMonth }, (_, i) => {
        const dateStr = `${yStr}-${mStr}-${String(i + 1).padStart(2, "0")}`;
        return {
          dayName: formatDateOnly(dateStr, { weekday: "short" }),
          dateStr,
          label: formatDateOnly(dateStr, { day: "numeric", month: "short" }),
        };
      });
      return {
        dateFrom: range.startISO,
        dateTo: range.endISO,
        days,
      };
    }
    const week = getWeekDaysFromISO(anchorDate);
    return {
      dateFrom: week[0].iso,
      dateTo: week[6].iso,
      days: week.map((d) => ({ dayName: d.dayShort, dateStr: d.iso, label: d.label })),
    };
  }, [anchorDate, calendarView]);

  const loadReferenceData = useCallback(async () => {
    const [shiftRes, deptRes] = await Promise.allSettled([
      getEmployeeShiftOptions(),
      apiInstance.get("/api/v1/departments"),
    ]);

    if (shiftRes.status === "fulfilled") {
      setShiftOptions(shiftRes.value);
    }

    if (deptRes.status === "fulfilled") {
      const raw = deptRes.value.data?.data ?? deptRes.value.data;
      const list = Array.isArray(raw) ? raw : Array.isArray(raw?.items) ? raw.items : [];
      const names = list
        .map((d: any) => String(d.name ?? d.department_name ?? d).trim())
        .filter(Boolean);
      setDepartmentsList(Array.from(new Set<string>(names)).sort());
    }
  }, []);

  const loadData = useCallback(
    async (showNotice = false) => {
      setLoading(true);
      setError(null);
      try {
        const empParams: Record<string, string | number> = {
          page: empPage,
          limit: empLimit,
        };
        if (debouncedSearch) empParams.search = debouncedSearch;
        if (deptFilter !== "all") empParams.department = deptFilter;

        const year = Number(visiblePeriod.dateFrom.slice(0, 4)) || getCurrentYearMonthDayInTz(companyTz).year;

        const [rosterRes, empRes, holRes] = await Promise.allSettled([
          getRostersPaginated({
            date_from: visiblePeriod.dateFrom,
            date_to: visiblePeriod.dateTo,
            department: deptFilter !== "all" ? deptFilter : undefined,
            location: locationFilter !== "all" ? locationFilter : undefined,
            shift: shiftFilter !== "all" ? shiftFilter : undefined,
            status: statusFilter !== "all" ? statusFilter : undefined,
            search: debouncedSearch || undefined,
            page: 1,
            limit: 500,
          }),
          currentRole === "manager" && !canManageAdminRosters
            ? apiInstance.get("/api/v1/managers/team", { params: empParams })
            : apiInstance.get("/api/v1/employees", { params: empParams }),
          attendanceApi.getHolidays({ year }),
        ]);

        if (rosterRes.status === "fulfilled") {
          setRosters(rosterRes.value.items);
          setRosterTotal(rosterRes.value.total);
        } else {
          const msg = rosterRes.reason instanceof Error ? rosterRes.reason.message : "Failed to load rosters from backend";
          setError(msg);
        }

        if (empRes.status === "fulfilled") {
          const data = empRes.value.data?.data ?? empRes.value.data;
          const rawList = Array.isArray(data) ? data : Array.isArray(data?.items) ? data.items : [];
          const parsed: EmployeeItem[] = rawList.map((e: any) => ({
            id: String(e.id || ""),
            name: e.full_name || `${e.first_name || ""} ${e.last_name || ""}`.trim() || e.name || "Employee",
            code: e.employee_id || e.code || String(e.id || "").slice(0, 8),
            dept: e.department || "General",
            role: e.designation || e.role || "Staff",
            mgr: e.manager_name || e.manager || "",
          }));
          setEmployees(parsed);
          setEmpTotal(Number(data?.total ?? parsed.length));
          if (parsed.length > 0 && !formEmployeeId) {
            setFormEmployeeId(parsed[0].id);
          }
        }

        if (holRes.status === "fulfilled") {
          setHolidays(holRes.value.filter((h) => h.status !== "Archived"));
        }

        if (showNotice) {
          if (rosterRes.status === "fulfilled") toast.success("Roster data refreshed from server");
          else toast.error("Failed to load rosters from backend");
        }
      } catch (err: any) {
        setError(err?.message || "Failed to load rosters");
      } finally {
        setLoading(false);
      }
    },
    [
      currentRole,
      canManageAdminRosters,
      empPage,
      empLimit,
      debouncedSearch,
      deptFilter,
      locationFilter,
      shiftFilter,
      statusFilter,
      visiblePeriod.dateFrom,
      visiblePeriod.dateTo,
      companyTz,
      formEmployeeId,
    ]
  );

  useEffect(() => {
    loadReferenceData();
  }, [loadReferenceData]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const holidayMapByDate = useMemo(() => {
    const map = new Map<string, HolidayRecord[]>();
    holidays.forEach((h) => {
      const existing = map.get(h.date) ?? [];
      existing.push(h);
      map.set(h.date, existing);
    });
    return map;
  }, [holidays]);

  const availableDepartments = useMemo(() => {
    const set = new Set<string>(departmentsList);
    employees.forEach((e) => { if (e.dept) set.add(e.dept); });
    rosters.forEach((r) => { if (r.department) set.add(r.department); });
    return Array.from(set).sort();
  }, [departmentsList, employees, rosters]);

  const availableManagers = useMemo(() => {
    const set = new Set<string>();
    employees.forEach((e) => { if (e.mgr && e.mgr.trim()) set.add(e.mgr.trim()); });
    rosters.forEach((r) => { if (r.manager && r.manager !== "—" && r.manager.trim()) set.add(r.manager.trim()); });
    return Array.from(set).sort();
  }, [employees, rosters]);

  const availableLocations = useMemo(() => {
    const set = new Set<string>();
    if (ws.company?.city) set.add(ws.company.city);
    rosters.forEach((r) => { if (r.location && r.location !== "—" && r.location.trim()) set.add(r.location.trim()); });
    return Array.from(set).sort();
  }, [rosters, ws.company?.city]);

  const availableShiftNames = useMemo(() => {
    const set = new Set<string>(FALLBACK_SHIFT_LABELS);
    shiftOptions.forEach((opt) => set.add(opt.name));
    rosters.forEach((r) => { if (r.shift) set.add(r.shift); });
    return Array.from(set);
  }, [shiftOptions, rosters]);

  const filteredRosters = useMemo(() => {
    return rosters.filter((r) => {
      if (
        search &&
        !`${r.employeeName} ${r.department} ${r.shift}`.toLowerCase().includes(search.toLowerCase())
      ) {
        return false;
      }
      if (deptFilter !== "all" && r.department.toLowerCase() !== deptFilter.toLowerCase()) return false;
      if (shiftFilter !== "all" && r.shift.toLowerCase() !== shiftFilter.toLowerCase()) return false;
      if (locationFilter !== "all" && r.location.toLowerCase() !== locationFilter.toLowerCase()) return false;
      if (managerFilter !== "all" && r.manager.toLowerCase() !== managerFilter.toLowerCase()) return false;
      if (statusFilter !== "all" && r.status.toLowerCase() !== statusFilter.toLowerCase()) return false;
      return true;
    });
  }, [rosters, search, deptFilter, shiftFilter, locationFilter, managerFilter, statusFilter]);

  const conflictList = useMemo<ConflictItem[]>(() => {
    const list: ConflictItem[] = [];
    const dayMap = new Map<string, RosterEntry[]>();

    rosters.forEach((r) => {
      const key = `${r.employeeId}|${r.date}`;
      const existing = dayMap.get(key) || [];
      existing.push(r);
      dayMap.set(key, existing);
    });

    dayMap.forEach((entriesForDay) => {
      if (entriesForDay.length > 1) {
        const first = entriesForDay[0];
        list.push({
          id: `ds-${first.employeeId}-${first.date}`,
          duplicateIds: entriesForDay.slice(1).map((e) => e.id),
          entryId: entriesForDay[entriesForDay.length - 1].id,
          employeeName: first.employeeName || first.employeeId,
          type: "Double Shift Conflict",
          date: first.date,
          message: `${first.employeeName || "Employee"} has ${entriesForDay.length} conflicting shift entries on ${first.date}.`,
        });
      }
    });

    rosters.forEach((r) => {
      const dayHolidays = holidayMapByDate.get(r.date) ?? [];
      if (dayHolidays.length > 0 && r.shift !== "Holiday" && r.shift !== "Off Day" && r.shift !== "Leave") {
        const hol = dayHolidays[0];
        if (hol.type !== "Optional") {
          list.push({
            id: `hc-${r.id}`,
            entryId: r.id,
            employeeName: r.employeeName || r.employeeId,
            type: "Holiday Schedule Conflict",
            date: r.date,
            message: `${r.employeeName || "Employee"} is scheduled "${r.shift}" on holiday "${hol.name}" (${r.date}).`,
          });
        }
      }
      if (r.shift === "Leave" && (r.workingHours || 0) > 0) {
        list.push({
          id: `lc-${r.id}`,
          entryId: r.id,
          employeeName: r.employeeName || r.employeeId,
          type: "Leave Conflict",
          date: r.date,
          message: `${r.employeeName || "Employee"} has working hours logged against a Leave entry on ${r.date}.`,
        });
      }
    });

    serverViolations.forEach((v, idx) => {
      list.push({
        id: `srv-${v.id || idx}`,
        employeeName: v.employee_name || v.employee_id || "Employee",
        type: v.violation_type || "Shift Violation",
        date: v.date || "—",
        severity: v.severity,
        message: v.message || "Shift rule violation detected by server",
      });
    });

    return list;
  }, [rosters, holidayMapByDate, serverViolations]);

  const stats = useMemo(() => {
    const assignedCount = new Set(filteredRosters.filter((r) => r.shift !== "Off Day").map((r) => r.employeeId)).size;
    const offDaysCount = filteredRosters.filter((r) => r.shift === "Off Day").length;
    const overtimeHours = filteredRosters
      .filter((r) => r.shift === "Overtime")
      .reduce((sum, r) => sum + (r.workingHours || 0), 0);
    const pendingCount = filteredRosters.filter((r) => r.status === "Pending").length;
    const denom = empTotal || employees.length;
    const coverage = denom > 0 ? `${Math.min(100, Math.round((assignedCount / denom) * 100))}%` : "—";

    return {
      totalEntries: rosterTotal || filteredRosters.length,
      employeesAssigned: assignedCount,
      offDays: offDaysCount,
      coverage,
      overtime: overtimeHours,
      pending: pendingCount,
      conflicts: conflictList.length,
    };
  }, [filteredRosters, empTotal, employees.length, rosterTotal, conflictList.length]);

  const handleNavigatePeriod = (dir: -1 | 1) => {
    if (calendarView === "Day") {
      setAnchorDate((prev) => addDaysISO(prev, dir));
    } else if (calendarView === "Month") {
      const [yStr, mStr] = anchorDate.split("-");
      let y = Number(yStr);
      let m = Number(mStr) + dir;
      if (m < 1) { m = 12; y -= 1; }
      if (m > 12) { m = 1; y += 1; }
      setAnchorDate(`${y}-${String(m).padStart(2, "0")}-01`);
    } else {
      setAnchorDate((prev) => addDaysISO(prev, dir * 7));
    }
  };

  const handleResetFilters = () => {
    setSearch("");
    setDeptFilter("all");
    setShiftFilter("all");
    setLocationFilter("all");
    setManagerFilter("all");
    setStatusFilter("all");
    setAnchorDate(companyToday);
    setEmpPage(1);
  };

  const handleSyncShiftViolations = async () => {
    if (checkingViolations) return;
    setCheckingViolations(true);
    try {
      const res = await getShiftViolations({
        start_date: visiblePeriod.dateFrom,
        end_date: visiblePeriod.dateTo,
        department: deptFilter !== "all" ? deptFilter : undefined,
      });
      setServerViolations(res.items);
      toast.success(`Shift rule audit complete: ${res.total} server violation(s) found`);
    } catch (err: any) {
      toast.error(err?.message || "Shift violation audit endpoint is unavailable");
    } finally {
      setCheckingViolations(false);
    }
  };

  const handleAssignShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingAssign) return;
    const emp = employees.find((item) => item.id === formEmployeeId || item.code === formEmployeeId);
    if (!emp) {
      toast.error("Please select an employee");
      return;
    }
    if (!isValidISODate(formDate)) {
      toast.error("Please select a valid YYYY-MM-DD schedule date");
      return;
    }

    const isNonWorking = formShift === "Off Day" || formShift === "Leave" || formShift === "Holiday";
    if (!isNonWorking && formStartTime === formEndTime) {
      toast.error("Start time and end time cannot be the same");
      return;
    }

    let workingHrs = 0;
    if (!isNonWorking && /^\d{2}:\d{2}$/.test(formStartTime) && /^\d{2}:\d{2}$/.test(formEndTime)) {
      const [sh, sm] = formStartTime.split(":").map(Number);
      const [eh, em] = formEndTime.split(":").map(Number);
      const totalMins = eh * 60 + em > sh * 60 + sm ? eh * 60 + em - (sh * 60 + sm) : eh * 60 + em + 1440 - (sh * 60 + sm);
      const breakMatch = formBreak.match(/\d+/);
      const breakMins = breakMatch ? Number(breakMatch[0]) : 0;
      workingHrs = Math.max(0, Math.round(((totalMins - breakMins) / 60) * 10) / 10);
    }

    setSavingAssign(true);
    setAutoSaveStatus("Saving changes...");
    try {
      const payload: RosterCreatePayload = {
        employeeId: emp.id,
        shiftId: formShiftId || undefined,
        date: formDate,
        shift: formShift,
        startTime: isNonWorking ? "00:00" : formStartTime,
        endTime: isNonWorking ? "00:00" : formEndTime,
        workingHours: workingHrs,
        breakTime: isNonWorking ? "0 mins" : formBreak,
        location: formLocation.trim() || ws.company?.city || "Office",
        status: formStatus,
        recurring: editingEntryId ? undefined : formRecurring,
        notes: formNotes.trim() || undefined,
      };

      if (editingEntryId) {
        const updated = await attendanceApi.updateRoster(editingEntryId, payload);
        setRosters((prev) => prev.map((r) => (r.id === editingEntryId ? updated : r)));
        toast.success(`Updated schedule for ${emp.name} on ${formDate}`);
      } else {
        const created = await attendanceApi.createRoster(payload);
        setRosters((prev) => [created, ...prev]);
        toast.success(`Assigned "${formShift}" to ${emp.name} on ${formDate}`);
      }

      setIsAssignModalOpen(false);
      setEditingEntryId(null);
      setAutoSaveStatus("Synced with server");
      invalidateCrossModule();
    } catch (err: any) {
      setAutoSaveStatus("Sync error — changes unsaved");
      toast.error(err?.message || "Failed to save roster entry to backend");
    } finally {
      setSavingAssign(false);
    }
  };

  const handleCreateRosterPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingPlan) return;
    if (!createRosterName.trim()) {
      toast.error("Roster plan name is required");
      return;
    }
    if (!isValidISODate(createRosterStart) || !isValidISODate(createRosterEnd)) {
      toast.error("Please select valid start and end dates");
      return;
    }
    if (createRosterEnd < createRosterStart) {
      toast.error("End date cannot be earlier than start date");
      return;
    }

    setCreatingPlan(true);
    try {
      const created = await createRosterPlan({
        name: createRosterName.trim(),
        department: createRosterDept !== "all" ? createRosterDept : undefined,
        location: createRosterLocation.trim() || undefined,
        start_date: createRosterStart,
        end_date: createRosterEnd,
        notes: createRosterNotes.trim() || undefined,
      });
      toast.success(`Created roster plan "${created.name}" (${created.status})`);
      setIsCreateModalOpen(false);
      setCreateRosterName("");
      setCreateRosterNotes("");
      invalidateCrossModule();
      await loadData();
    } catch (err: any) {
      toast.error(err?.message || "Failed to create roster plan on backend");
    } finally {
      setCreatingPlan(false);
    }
  };

  const handleRemoveDuplicateConflict = async (conflict: ConflictItem) => {
    const targetId = conflict.duplicateIds?.[0] ?? conflict.entryId;
    if (!targetId || resolvingConflictId) return;
    setResolvingConflictId(conflict.id);
    setAutoSaveStatus("Saving changes...");
    try {
      await attendanceApi.deleteRoster(targetId);
      setRosters((prev) => prev.filter((r) => r.id !== targetId));
      toast.success(`Removed duplicate conflict entry for ${conflict.employeeName}`);
      setAutoSaveStatus("Synced with server");
      invalidateCrossModule();
    } catch (err: any) {
      setAutoSaveStatus("Sync error — changes unsaved");
      toast.error(err?.message || "Failed to resolve conflict on backend");
    } finally {
      setResolvingConflictId(null);
    }
  };

  const handleStatusDecision = async (nextStatus: "Approved" | "Rejected", entry: RosterEntry) => {
    if (updatingEntryIds[entry.id]) return;
    const prevSnapshot = entry;
    setUpdatingEntryIds((prev) => ({ ...prev, [entry.id]: true }));
    setAutoSaveStatus("Saving changes...");
    setRosters((prev) => prev.map((r) => (r.id === entry.id ? { ...r, status: nextStatus } : r)));

    try {
      const saved = await attendanceApi.updateRoster(entry.id, { status: nextStatus });
      setRosters((prev) => prev.map((r) => (r.id === entry.id ? saved : r)));
      toast.success(`Roster entry ${nextStatus.toLowerCase()} for ${entry.employeeName}`);
      setAutoSaveStatus("Synced with server");
      invalidateCrossModule();
    } catch (err: any) {
      // Roll back optimistic state on backend failure
      setRosters((prev) => prev.map((r) => (r.id === entry.id ? prevSnapshot : r)));
      setAutoSaveStatus("Sync error — rolled back");
      toast.error(err?.message || `Failed to mark entry as ${nextStatus}`);
    } finally {
      setUpdatingEntryIds((prev) => {
        const copy = { ...prev };
        delete copy[entry.id];
        return copy;
      });
    }
  };

  const handleOpenEdit = (entry: RosterEntry) => {
    setEditingEntryId(entry.id);
    setFormEmployeeId(entry.employeeId);
    setFormShiftId(entry.shiftId || "");
    setFormShift(entry.shift);
    setFormDate(entry.date);
    setFormStartTime(entry.startTime === "—" ? "09:00" : entry.startTime);
    setFormEndTime(entry.endTime === "—" ? "18:00" : entry.endTime);
    setFormBreak(entry.breakTime || "60 mins");
    setFormLocation(entry.location && entry.location !== "—" ? entry.location : ws.company?.city || "Office");
    setFormStatus(entry.status);
    setFormNotes(entry.notes || "");
    setIsAssignModalOpen(true);
  };

  const handleOpenDuplicate = (entry: RosterEntry) => {
    setDuplicateSource(entry);
    setDuplicateEmployeeId(entry.employeeId);
    setDuplicateDate(addDaysISO(entry.date, 1));
  };

  const confirmDuplicateEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!duplicateSource || duplicating) return;
    if (!duplicateEmployeeId || !isValidISODate(duplicateDate)) {
      toast.error("Valid target employee and date are required");
      return;
    }

    const existsSameDay = rosters.some(
      (r) => r.employeeId === duplicateEmployeeId && r.date === duplicateDate
    );
    if (existsSameDay) {
      toast.error(`Conflict: selected employee already has a schedule entry on ${duplicateDate}. Pick a different date or edit the existing entry.`);
      return;
    }

    setDuplicating(true);
    setAutoSaveStatus("Saving changes...");
    try {
      const created = await attendanceApi.createRoster({
        employeeId: duplicateEmployeeId,
        shiftId: duplicateSource.shiftId,
        date: duplicateDate,
        shift: duplicateSource.shift,
        startTime: duplicateSource.startTime,
        endTime: duplicateSource.endTime,
        workingHours: duplicateSource.workingHours,
        breakTime: duplicateSource.breakTime,
        location: duplicateSource.location,
        status: "Pending",
      });
      setRosters((prev) => [created, ...prev]);
      toast.success(`Duplicated schedule to ${duplicateDate} (Pending)`);
      setAutoSaveStatus("Synced with server");
      setDuplicateSource(null);
      invalidateCrossModule();
    } catch (err: any) {
      setAutoSaveStatus("Sync error — changes unsaved");
      toast.error(err?.message || "Failed to duplicate schedule entry");
    } finally {
      setDuplicating(false);
    }
  };

  const confirmDeleteEntry = async () => {
    if (!entryToDelete || deletingEntry) return;
    setDeletingEntry(true);
    setAutoSaveStatus("Saving changes...");
    try {
      await attendanceApi.deleteRoster(entryToDelete.id);
      setRosters((prev) => prev.filter((r) => r.id !== entryToDelete.id));
      setIsDeleteConfirmOpen(false);
      toast.success(`Deleted schedule for ${entryToDelete.employeeName}`);
      setAutoSaveStatus("Synced with server");
      invalidateCrossModule();
    } catch (err: any) {
      setAutoSaveStatus("Sync error — changes unsaved");
      toast.error(err?.message || "Failed to delete schedule on backend");
    } finally {
      setDeletingEntry(false);
    }
  };

  const handleDragStart = (id: string) => {
    setDraggingEntryId(id);
  };

  const handleDropCell = async (targetEmployeeUuid: string, dateStr: string) => {
    if (!draggingEntryId || !canManageTeamRosters) return;
    const entryToMove = rosters.find((r) => r.id === draggingEntryId);
    setDraggingEntryId(null);
    if (!entryToMove) return;

    if (entryToMove.employeeId === targetEmployeeUuid && entryToMove.date === dateStr) return;

    const targetEmployee = employees.find(
      (item) => item.id === targetEmployeeUuid || item.code === targetEmployeeUuid
    );
    if (!targetEmployee) return;

    const conflictOnTarget = rosters.find(
      (r) => r.id !== entryToMove.id && r.employeeId === targetEmployee.id && r.date === dateStr
    );
    if (conflictOnTarget) {
      toast.error(`Conflict: ${targetEmployee.name} already has "${conflictOnTarget.shift}" assigned on ${dateStr}.`);
      return;
    }

    const previousSnapshot = rosters;
    setAutoSaveStatus("Saving reassignment...");
    setRosters((prev) =>
      prev.map((r) =>
        r.id === entryToMove.id
          ? {
              ...r,
              employeeId: targetEmployee.id,
              employeeName: targetEmployee.name,
              department: targetEmployee.dept,
              designation: targetEmployee.role,
              date: dateStr,
            }
          : r
      )
    );

    try {
      const updated = await attendanceApi.updateRoster(entryToMove.id, {
        employeeId: targetEmployee.id,
        date: dateStr,
      });
      setRosters((prev) => prev.map((r) => (r.id === entryToMove.id ? updated : r)));
      toast.success(`Reassigned ${entryToMove.shift} to ${targetEmployee.name} on ${dateStr}`);
      setAutoSaveStatus("Synced with server");
      invalidateCrossModule();
    } catch (err: any) {
      // Explicit UI rollback on failure
      setRosters(previousSnapshot);
      setAutoSaveStatus("Reassignment failed — rolled back");
      toast.error(err?.message || "Failed to reassign shift on backend; changes rolled back");
    }
  };

  const handleExportCsv = () => {
    const csv = buildSafeCsv(
      ["Employee", "Employee ID", "Department", "Date", "Shift", "Start Time", "End Time", "Working Hours", "Break", "Location", "Manager", "Status"],
      filteredRosters.map((r) => [
        r.employeeName,
        r.employeeId,
        r.department,
        r.date,
        r.shift,
        r.startTime,
        r.endTime,
        r.workingHours ?? 0,
        r.breakTime,
        r.location,
        r.manager,
        r.status,
      ])
    );
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `ofc360_rosters_${visiblePeriod.dateFrom}_to_${visiblePeriod.dateTo}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);
    toast.success(`Exported ${filteredRosters.length} roster entries (formula-safe CSV)`);
  };

  const downloadImportTemplate = (e: React.MouseEvent) => {
    e.preventDefault();
    const sampleEmp = employees[0]?.id || employees[0]?.code || "EMPLOYEE_UUID";
    const csv = buildSafeCsv(
      ["employee_id", "date", "shift", "start_time", "end_time", "location", "status"],
      [[sampleEmp, companyToday, "Morning", "09:00", "18:00", ws.company?.city || "HQ", "Approved"]]
    );
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", "roster_import_template.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);
    toast.success("Downloaded roster CSV template");
  };

  const handleScheduleFileChange = (file: File) => {
    setImportFile(file);
    setImportError(null);
    setImportPreviewRows([]);

    if (!file.name.toLowerCase().endsWith(".csv")) {
      setImportError("Only UTF-8 CSV files (.csv) are supported.");
      return;
    }

    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const text = String(ev.target?.result ?? "");
        const parsed = Papa.parse<Record<string, string>>(text, {
          header: true,
          skipEmptyLines: "greedy",
          transformHeader: (h) => h.trim().toLowerCase(),
        });
        const fields = parsed.meta.fields ?? [];
        const hasEmp = fields.some((f) => ["employee_id", "employee", "employee_code", "id"].includes(f));
        const hasDate = fields.some((f) => ["date", "roster_date"].includes(f));
        const hasShift = fields.some((f) => ["shift", "shift_name"].includes(f));

        if (!hasEmp || !hasDate || !hasShift) {
          setImportError("Missing mandatory CSV columns: employee_id, date, shift.");
          return;
        }
        if (parsed.data.length === 0) {
          setImportError("CSV file contains zero data rows.");
          return;
        }

        const existingKeys = new Set(rosters.map((r) => `${r.employeeId}|${r.date}`));
        const seenKeys = new Set<string>();

        const rows: ImportPreviewRow[] = parsed.data.map((raw, i) => {
          const rowNum = i + 2;
          const empRaw = (raw.employee_id ?? raw.employee ?? raw.employee_code ?? raw.id ?? "").trim();
          const dateRaw = (raw.date ?? raw.roster_date ?? "").trim();
          const shiftRaw = (raw.shift ?? raw.shift_name ?? "").trim();
          const startTime = (raw.start_time ?? "09:00").trim().slice(0, 5);
          const endTime = (raw.end_time ?? "18:00").trim().slice(0, 5);
          const location = (raw.location ?? ws.company?.city ?? "Office").trim();
          const statusRaw = (raw.status ?? "Pending").trim();
          const status: "Approved" | "Pending" | "Rejected" =
            statusRaw === "Approved" || statusRaw === "Rejected" ? statusRaw : "Pending";

          const matchedEmp = employees.find(
            (e) =>
              e.id === empRaw ||
              e.code.toLowerCase() === empRaw.toLowerCase() ||
              e.name.toLowerCase() === empRaw.toLowerCase()
          );

          const errs: string[] = [];
          if (!matchedEmp && !/^[0-9a-f-]{36}$/i.test(empRaw)) {
            errs.push(`Unknown employee "${empRaw}"`);
          }
          if (!isValidISODate(dateRaw)) errs.push("Invalid YYYY-MM-DD date");
          if (!shiftRaw) errs.push("Missing shift");

          const resolvedId = matchedEmp?.id ?? (/^[0-9a-f-]{36}$/i.test(empRaw) ? empRaw : null);
          const key = resolvedId ? `${resolvedId}|${dateRaw}` : "";

          let validationStatus: ImportPreviewRow["validationStatus"] = "valid";
          let reason: string | undefined;

          if (errs.length > 0) {
            validationStatus = "error";
            reason = errs.join("; ");
          } else if (existingKeys.has(key) || seenKeys.has(key)) {
            validationStatus = "duplicate";
            reason = "Existing schedule conflict";
          } else if (key) {
            seenKeys.add(key);
          }

          return {
            rowNumber: rowNum,
            employeeRaw: empRaw,
            resolvedEmployeeId: resolvedId,
            resolvedEmployeeName: matchedEmp?.name || empRaw,
            date: dateRaw,
            shift: shiftRaw,
            startTime,
            endTime,
            location,
            status,
            validationStatus,
            reason,
          };
        });

        setImportPreviewRows(rows);
      } catch {
        setImportError("Failed to parse CSV file.");
      }
    };
    reader.readAsText(file);
  };

  const validScheduleRows = useMemo(
    () => importPreviewRows.filter((r) => r.validationStatus === "valid"),
    [importPreviewRows]
  );

  const handleConfirmScheduleImport = async () => {
    if (importingSchedule || validScheduleRows.length === 0) return;
    setImportingSchedule(true);
    let created = 0;
    let skipped = importPreviewRows.filter((r) => r.validationStatus === "duplicate").length;
    let rejected = importPreviewRows.filter((r) => r.validationStatus === "error").length;

    for (const row of validScheduleRows) {
      if (!row.resolvedEmployeeId) {
        rejected++;
        continue;
      }
      try {
        await attendanceApi.createRoster({
          employeeId: row.resolvedEmployeeId,
          date: row.date,
          shift: row.shift,
          startTime: row.startTime,
          endTime: row.endTime,
          workingHours: row.shift === "Off Day" || row.shift === "Leave" || row.shift === "Holiday" ? 0 : 8,
          breakTime: "60 mins",
          location: row.location,
          status: row.status,
        });
        created++;
      } catch (err: any) {
        if (err?.status === 409) skipped++;
        else rejected++;
      }
    }

    setImportingSchedule(false);
    invalidateCrossModule();
    await loadData();

    if (created > 0 && skipped === 0 && rejected === 0) {
      toast.success(`Imported ${created} roster entries successfully.`);
    } else if (created > 0) {
      toast.warning(`Partial import: ${created} imported, ${skipped} skipped (conflicts), ${rejected} rejected.`);
    } else {
      toast.error(`Import failed: 0 created (${skipped} skipped, ${rejected} rejected).`);
    }

    if (created > 0) {
      setIsImportModalOpen(false);
      setImportFile(null);
      setImportPreviewRows([]);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const highlightText = (text: string, searchStr: string) => {
    if (!searchStr) return text;
    const escaped = searchStr.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const parts = text.split(new RegExp(`(${escaped})`, "gi"));
    return (
      <span>
        {parts.map((part, i) =>
          part.toLowerCase() === searchStr.toLowerCase() ? (
            <mark key={i} className="bg-primary/20 text-foreground px-0.5 rounded">
              {part}
            </mark>
          ) : (
            part
          )
        )}
      </span>
    );
  };

  const getShiftBadgeStyle = (shift: RosterEntry["shift"]) => {
    switch (shift) {
      case "Morning":
        return "bg-primary/10 text-primary border-primary/20";
      case "Evening":
        return "bg-muted text-foreground border-border";
      case "Night":
        return "bg-primary/15 text-primary border-primary/30";
      case "Off Day":
        return "bg-muted text-muted-foreground border-border";
      case "Leave":
        return "bg-destructive/10 text-destructive border-destructive/20";
      case "Holiday":
        return "bg-amber-500/15 text-amber-500 border-amber-500/30";
      case "Training":
        return "bg-muted text-foreground border-border";
      case "WFH":
        return "bg-primary/10 text-primary border-primary/20";
      case "Overtime":
        return "bg-muted text-foreground border-border";
      default:
        return "";
    }
  };

  const gridDays = calendarView === "Day" ? visiblePeriod.days : getWeekDaysFromISO(anchorDate).map((d) => ({ dayName: d.dayShort, dateStr: d.iso, label: d.label }));

  return (
    <div className="space-y-6">
      {/* Header toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-muted-foreground flex items-center gap-2">
          <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" />
          <span>{autoSaveStatus}</span>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          {onOpenMyRoster && (
            <Button variant="outline" size="sm" onClick={onOpenMyRoster} className="h-9 border-border text-xs">
              My Roster
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={handleSyncShiftViolations}
            disabled={checkingViolations}
            className="h-9 border-border text-xs gap-1.5"
          >
            {checkingViolations ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldAlert className="h-3.5 w-3.5" />}
            Audit Conflicts
          </Button>
          {canManageTeamRosters && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsImportModalOpen(true)}
              className="h-9 border-border text-xs"
            >
              <Upload className="mr-2 h-3.5 w-3.5" />
              Import Schedule
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportCsv}
            className="h-9 border-border text-xs"
          >
            <Download className="mr-2 h-3.5 w-3.5" />
            Export
          </Button>
          {canManageTeamRosters && (
            <Button
              size="sm"
              onClick={() => setIsCreateModalOpen(true)}
              className="h-9 text-xs"
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              Create Roster Plan
            </Button>
          )}
        </div>
      </div>

      {/* Error Alert Banner */}
      {error && (
        <div className="flex items-center justify-between rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-xs text-destructive">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <Button variant="outline" size="sm" onClick={() => loadData(true)} className="h-7 text-xs gap-1 border-destructive/40">
            <RefreshCw className="h-3 w-3" /> Retry
          </Button>
        </div>
      )}

      {/* Dashboard Statistics Cards */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4 lg:grid-cols-7">
        {[
          { label: "Total Entries", value: stats.totalEntries, prog: stats.totalEntries > 0 ? 100 : 0, sub: "In current range" },
          { label: "Employees Scheduled", value: stats.employeesAssigned, prog: stats.employeesAssigned > 0 ? 100 : 0, sub: `${stats.employeesAssigned} staff` },
          { label: "Off / Unassigned", value: stats.offDays, prog: 0, sub: `${stats.offDays} off days` },
          { label: "Coverage", value: stats.coverage, prog: parseInt(stats.coverage, 10) || 0, sub: "Assigned ratio" },
          { label: "Overtime Hours", value: `${stats.overtime}h`, prog: stats.overtime > 0 ? 50 : 0, sub: `${stats.overtime}h logged` },
          { label: "Pending Approvals", value: stats.pending, prog: stats.pending > 0 ? 80 : 0, sub: stats.pending > 0 ? "Requires action" : "Clean" },
          { label: "Conflicts Detected", value: stats.conflicts, isDestructive: stats.conflicts > 0, prog: Math.min(100, stats.conflicts * 15), sub: stats.conflicts > 0 ? `${stats.conflicts} warnings` : "Clean" },
        ].map((c, i) => (
          <div
            key={i}
            className="group relative overflow-hidden rounded-xl border border-border bg-card p-4 transition-all duration-300 hover:shadow-sm"
          >
            <span className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground block truncate">
              {c.label}
            </span>
            <div className="mt-2 flex items-baseline justify-between">
              <span className="font-display text-xl font-bold tracking-tight text-foreground">
                {loading ? "…" : c.value}
              </span>
              <span className="text-[9px] text-muted-foreground">{c.sub}</span>
            </div>
            <div className="mt-3 h-1 w-full bg-border rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  c.isDestructive ? "bg-destructive" : "bg-primary"
                }`}
                style={{ width: `${c.prog}%` }}
              />
            </div>
          </div>
        ))}
      </div>

      {/* Filters Panel */}
      <div className="rounded-2xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2 flex-1">
            <div className="relative min-w-[200px] flex-1 md:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search employee, dept, shift…"
                className="h-9 pl-9 border-border text-xs focus:ring-1 focus:ring-ring focus:border-border"
              />
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1.5 text-xs text-muted-foreground">
              <Building2 className="h-3 w-3" />
              <span>Dept:</span>
              <select
                value={deptFilter}
                onChange={(e) => { setDeptFilter(e.target.value); setEmpPage(1); }}
                className="bg-transparent font-medium text-foreground outline-none cursor-pointer"
              >
                <option value="all" className="bg-background">All Departments</option>
                {availableDepartments.map((d) => (
                  <option key={d} value={d} className="bg-background">{d}</option>
                ))}
              </select>
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1.5 text-xs text-muted-foreground">
              <Clock className="h-3 w-3" />
              <span>Shift:</span>
              <select
                value={shiftFilter}
                onChange={(e) => setShiftFilter(e.target.value)}
                className="bg-transparent font-medium text-foreground outline-none cursor-pointer text-xs"
              >
                <option value="all" className="bg-background">All Shifts</option>
                {availableShiftNames.map((st) => (
                  <option key={st} value={st} className="bg-background">{st}</option>
                ))}
              </select>
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1.5 text-xs text-muted-foreground">
              <MapPin className="h-3 w-3" />
              <span>Location:</span>
              <select
                value={locationFilter}
                onChange={(e) => setLocationFilter(e.target.value)}
                className="bg-transparent font-medium text-foreground outline-none cursor-pointer"
              >
                <option value="all" className="bg-background">All Locations</option>
                {availableLocations.map((loc) => (
                  <option key={loc} value={loc} className="bg-background">{loc}</option>
                ))}
              </select>
            </div>

            {availableManagers.length > 0 && (
              <div className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1.5 text-xs text-muted-foreground">
                <User className="h-3 w-3" />
                <span>Manager:</span>
                <select
                  value={managerFilter}
                  onChange={(e) => setManagerFilter(e.target.value)}
                  className="bg-transparent font-medium text-foreground outline-none cursor-pointer"
                >
                  <option value="all" className="bg-background">All Managers</option>
                  {availableManagers.map((mgr) => (
                    <option key={mgr} value={mgr} className="bg-background">{mgr}</option>
                  ))}
                </select>
              </div>
            )}

            <div className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1.5 text-xs text-muted-foreground">
              <span>Status:</span>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="bg-transparent font-medium text-foreground outline-none cursor-pointer"
              >
                <option value="all" className="bg-background">All Statuses</option>
                <option value="Approved" className="bg-background">Approved</option>
                <option value="Pending" className="bg-background">Pending</option>
                <option value="Rejected" className="bg-background">Rejected</option>
              </select>
            </div>

            <Button
              variant="ghost"
              size="sm"
              onClick={handleResetFilters}
              className="h-8 text-xs text-muted-foreground hover:text-foreground hover:bg-muted"
            >
              <RefreshCw className="mr-1.5 h-3 w-3" />
              Reset Filters
            </Button>
          </div>

          {/* View switcher */}
          <div className="flex border border-border rounded-lg bg-card p-0.5 overflow-hidden">
            <button
              onClick={() => setViewMode("calendar")}
              className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-medium transition-all ${
                viewMode === "calendar"
                  ? "bg-primary text-primary-foreground shadow"
                  : "text-muted-foreground hover:text-foreground"
              }`}
              aria-label="Scheduler calendar view"
            >
              <Calendar className="h-3.5 w-3.5" />
              Scheduler
            </button>
            <button
              onClick={() => setViewMode("list")}
              className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-medium transition-all ${
                viewMode === "list"
                  ? "bg-primary text-primary-foreground shadow"
                  : "text-muted-foreground hover:text-foreground"
              }`}
              aria-label="List view table"
            >
              <List className="h-3.5 w-3.5" />
              List Table
            </button>
          </div>
        </div>
      </div>

      {/* Main content split panel */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-4">
        <div className="lg:col-span-3 space-y-6">
          {viewMode === "calendar" ? (
            <div className="overflow-hidden rounded-2xl border border-border bg-card">
              {/* Planner Header Controls */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4 bg-muted/20">
                <div className="flex items-center gap-2.5">
                  <h3 className="font-display text-sm font-semibold tracking-tight text-foreground">
                    {calendarView === "Day"
                      ? "Daily Shift Planner"
                      : calendarView === "Month"
                        ? "Monthly Roster Overview"
                        : "Weekly Shift Planner"}
                  </h3>
                  <span className="text-[10px] text-muted-foreground bg-muted border border-border px-2 py-0.5 rounded-md font-mono">
                    {visiblePeriod.dateFrom === visiblePeriod.dateTo
                      ? visiblePeriod.dateFrom
                      : `${visiblePeriod.dateFrom} → ${visiblePeriod.dateTo}`}
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <div className="flex border border-border rounded-lg p-0.5 bg-card text-[11px]">
                    {(["Day", "Week", "Month", "Timeline"] as const).map((v) => (
                      <button
                        key={v}
                        onClick={() => setCalendarView(v)}
                        className={`px-2.5 py-1 rounded ${
                          calendarView === v ? "bg-muted font-bold text-foreground" : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {v}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1 text-muted-foreground">
                    <button
                      onClick={() => handleNavigatePeriod(-1)}
                      className="rounded border border-border p-1 hover:bg-accent"
                      aria-label="Previous period"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => setAnchorDate(companyToday)}
                      className="rounded border border-border px-2 py-1 text-[11px] hover:bg-accent"
                    >
                      Today
                    </button>
                    <button
                      onClick={() => handleNavigatePeriod(1)}
                      className="rounded border border-border p-1 hover:bg-accent"
                      aria-label="Next period"
                    >
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              {loading && rosters.length === 0 && employees.length === 0 ? (
                <div className="p-6 space-y-3" aria-label="Loading rosters">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <div key={i} className="h-14 animate-pulse rounded-xl bg-muted/40" />
                  ))}
                </div>
              ) : calendarView === "Month" ? (
                <div className="p-4">
                  <div className="grid grid-cols-7 gap-2 text-center text-[10px] font-semibold uppercase tracking-wider text-muted-foreground pb-2">
                    {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
                      <div key={d}>{d}</div>
                    ))}
                  </div>
                  <div className="grid grid-cols-7 gap-2">
                    {(() => {
                      const [yStr, mStr] = anchorDate.split("-");
                      const range = getMonthRangeISO(Number(yStr), Number(mStr) - 1);
                      const leading = Array.from({ length: range.firstWeekdayIndex0Mon }, (_, i) => (
                        <div key={`pad-${i}`} className="min-h-[84px] rounded-xl bg-muted/10 border border-border/30" />
                      ));
                      const cells = visiblePeriod.days.map((d) => {
                        const dayRosters = filteredRosters.filter((r) => r.date === d.dateStr);
                        const dayHols = holidayMapByDate.get(d.dateStr) ?? [];
                        const isToday = d.dateStr === companyToday;
                        return (
                          <div
                            key={d.dateStr}
                            onClick={() => {
                              setAnchorDate(d.dateStr);
                              setCalendarView("Day");
                            }}
                            className={`min-h-[84px] rounded-xl border p-2 text-xs cursor-pointer hover:border-primary/50 transition-colors ${
                              isToday ? "border-primary bg-primary/5" : "border-border bg-card/50"
                            }`}
                          >
                            <div className="flex items-center justify-between font-mono text-[11px]">
                              <span className={isToday ? "font-bold text-primary" : "text-foreground"}>{Number(d.dateStr.slice(-2))}</span>
                              {dayHols.length > 0 && (
                                <span title={dayHols[0].name}>
                                  <Palmtree className="h-3 w-3 text-amber-500" />
                                </span>
                              )}
                            </div>
                            <div className="mt-1.5 space-y-1">
                              {dayHols.slice(0, 1).map((h) => (
                                <div key={h.id} className="truncate rounded bg-amber-500/15 px-1 py-0.5 text-[9px] text-amber-500 font-medium">
                                  {h.name}
                                </div>
                              ))}
                              {dayRosters.length > 0 && (
                                <div className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                                  {dayRosters.length} assigned
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      });
                      return [...leading, ...cells];
                    })()}
                  </div>
                </div>
              ) : (
                /* Day / Week / Timeline Interactive Drag-and-Drop Grid */
                <div className="overflow-x-auto">
                  <div className="min-w-[760px] divide-y divide-border text-xs">
                    <div
                      className="grid bg-muted/15 font-semibold text-muted-foreground border-b border-border"
                      style={{
                        gridTemplateColumns: `200px repeat(${gridDays.length}, minmax(0, 1fr))`,
                      }}
                    >
                      <div className="px-3.5 py-3 flex items-center">Employee / Role</div>
                      {gridDays.map((d) => {
                        const isToday = d.dateStr === companyToday;
                        const dayHols = holidayMapByDate.get(d.dateStr) ?? [];
                        return (
                          <div
                            key={d.dateStr}
                            className={`py-2.5 px-1.5 border-l border-border text-center flex flex-col items-center justify-center ${
                              isToday ? "bg-primary/5 text-primary font-bold" : ""
                            }`}
                          >
                            <span className="text-[10px] uppercase tracking-wider">{d.dayName}</span>
                            <span className={`text-xs mt-0.5 rounded-full px-2 py-0.5 ${isToday ? "bg-primary/15 border border-primary/25 text-primary" : "text-foreground/90"}`}>
                              {d.label}
                            </span>
                            {dayHols.length > 0 && (
                              <span
                                className="mt-0.5 text-[9px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-500 truncate max-w-full"
                                title={`${dayHols[0].type} Holiday: ${dayHols[0].name}`}
                              >
                                {dayHols[0].name}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {employees.length === 0 ? (
                      <div className="p-8 text-center text-xs text-muted-foreground">
                        {loading ? "Loading employees from backend..." : "No employees found matching your filter."}
                      </div>
                    ) : (
                      employees.map((emp) => {
                        const initials = emp.name
                          .split(" ")
                          .filter(Boolean)
                          .slice(0, 2)
                          .map((n) => n.charAt(0))
                          .join("");
                        return (
                          <div
                            key={emp.id}
                            className="grid hover:bg-muted/5 transition-colors items-stretch"
                            style={{
                              gridTemplateColumns: `200px repeat(${gridDays.length}, minmax(0, 1fr))`,
                            }}
                          >
                            <div className="px-3.5 py-3 flex items-center gap-2.5 min-w-0">
                              <div className="h-8 w-8 shrink-0 rounded-full bg-primary/15 border border-primary/25 text-[11px] font-bold text-primary flex items-center justify-center uppercase">
                                {initials}
                              </div>
                              <div className="flex flex-col min-w-0 flex-1">
                                <span className="font-semibold text-xs text-foreground leading-snug truncate">
                                  {emp.name}
                                </span>
                                <span className="text-[10px] text-muted-foreground truncate mt-0.5">
                                  {emp.role}
                                </span>
                              </div>
                            </div>

                            {gridDays.map((day) => {
                              const isToday = day.dateStr === companyToday;
                              const cellEntries = filteredRosters.filter(
                                (r) =>
                                  (r.employeeId === emp.id || r.employeeId === emp.code || r.employeeName === emp.name) &&
                                  r.date === day.dateStr
                              );
                              const cellConflicts = conflictList.filter(
                                (c) => (c.employeeName === emp.name || c.employeeName === emp.id) && c.date === day.dateStr
                              );
                              const dayHolidays = holidayMapByDate.get(day.dateStr) ?? [];

                              return (
                                <div
                                  key={day.dateStr}
                                  onDragOver={(e) => e.preventDefault()}
                                  onDrop={() => handleDropCell(emp.id, day.dateStr)}
                                  className={`p-2 min-h-[76px] flex flex-col justify-center gap-1 border-l border-border relative group/cell ${
                                    isToday ? "bg-primary/5" : ""
                                  }`}
                                >
                                  {cellEntries.length > 0 ? (
                                    cellEntries.map((entry) => {
                                      const badgeStyle = getShiftBadgeStyle(entry.shift);
                                      const entryOvernight =
                                        entry.isOvernight ||
                                        (entry.startTime !== "00:00" &&
                                          entry.startTime !== "—" &&
                                          isOvernight(entry.startTime, entry.endTime));
                                      return (
                                        <div
                                          key={entry.id}
                                          draggable={canManageTeamRosters}
                                          onDragStart={() => handleDragStart(entry.id)}
                                          onClick={() => canManageTeamRosters && handleOpenEdit(entry)}
                                          className={`w-full rounded-lg border p-2 text-[11px] font-medium leading-tight flex flex-col gap-1 cursor-grab active:cursor-grabbing hover:scale-[1.01] hover:shadow-sm transition-all ${badgeStyle}`}
                                        >
                                          <div className="flex items-center justify-between gap-1">
                                            <span className="font-semibold truncate flex items-center gap-1">
                                              {entryOvernight && <Moon className="h-3 w-3 shrink-0" />}
                                              {entry.shift}
                                            </span>
                                            {cellConflicts.length > 0 && (
                                              <span title={cellConflicts[0].message}>
                                                <AlertTriangle className="h-3 w-3 text-destructive shrink-0" />
                                              </span>
                                            )}
                                          </div>
                                          <div className="flex items-center justify-between text-[9px] opacity-80 font-mono whitespace-nowrap">
                                            <span>
                                              {entry.startTime === "—" || entry.startTime === "00:00"
                                                ? entry.shift
                                                : `${entry.startTime}-${entry.endTime}${entryOvernight ? " +1d" : ""}`}
                                            </span>
                                            {entry.status === "Pending" && (
                                              <span className="rounded bg-amber-500/20 text-amber-500 px-1 text-[8px]">Pending</span>
                                            )}
                                          </div>
                                        </div>
                                      );
                                    })
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={!canManageTeamRosters}
                                      onClick={() => {
                                        setEditingEntryId(null);
                                        setFormEmployeeId(emp.id);
                                        setFormShift(dayHolidays.length > 0 ? "Holiday" : "Morning");
                                        setFormShiftId("");
                                        setFormDate(day.dateStr);
                                        setFormStartTime("09:00");
                                        setFormEndTime("18:00");
                                        setFormStatus("Approved");
                                        setIsAssignModalOpen(true);
                                      }}
                                      className={`w-full flex-1 min-h-[56px] rounded-lg border border-dashed border-border/60 opacity-50 group-hover/cell:opacity-100 flex flex-col items-center justify-center text-muted-foreground hover:border-primary hover:text-primary hover:bg-primary/5 transition-all text-[11px] disabled:pointer-events-none`}
                                    >
                                      {dayHolidays.length > 0 ? (
                                        <span className="text-[10px] text-amber-500 font-medium">{dayHolidays[0].type} Holiday</span>
                                      ) : (
                                        <span className="inline-flex items-center"><Plus className="h-3 w-3 mr-1" /> Assign</span>
                                      )}
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              {/* Server-Side Employee Pagination */}
              {empTotal > empLimit && (
                <div className="flex items-center justify-between border-t border-border px-5 py-3 text-xs text-muted-foreground">
                  <span>
                    Showing {(empPage - 1) * empLimit + 1}–{Math.min(empPage * empLimit, empTotal)} of {empTotal} employees
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={empPage <= 1 || loading}
                      onClick={() => setEmpPage((p) => Math.max(1, p - 1))}
                      className="h-7 text-xs"
                    >
                      Previous
                    </Button>
                    <span>Page {empPage} / {Math.ceil(empTotal / empLimit)}</span>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={empPage >= Math.ceil(empTotal / empLimit) || loading}
                      onClick={() => setEmpPage((p) => p + 1)}
                      className="h-7 text-xs"
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* List View Table */
            <div className="overflow-hidden rounded-2xl border border-border bg-card">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-muted/30 font-semibold uppercase tracking-wider text-muted-foreground border-b border-border text-[10px]">
                    <tr>
                      <th className="px-5 py-3">Employee</th>
                      <th className="px-5 py-3">Department</th>
                      <th className="px-5 py-3">Date</th>
                      <th className="px-5 py-3">Shift Pattern</th>
                      <th className="px-5 py-3">Timing</th>
                      <th className="px-5 py-3">Hours</th>
                      <th className="px-5 py-3">Location</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRosters.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="px-5 py-10 text-center text-muted-foreground">
                          No roster entries match the active date range and filters.
                        </td>
                      </tr>
                    ) : (
                      filteredRosters.map((entry) => {
                        const isPending = entry.status === "Pending";
                        const isUpdating = !!updatingEntryIds[entry.id];
                        const badgeStyle = getShiftBadgeStyle(entry.shift);
                        return (
                          <tr
                            key={entry.id}
                            className="border-b border-border transition-colors hover:bg-muted/10 group"
                          >
                            <td className="px-5 py-3 font-semibold text-foreground">
                              {highlightText(entry.employeeName || entry.employeeId, search)}
                            </td>
                            <td className="px-5 py-3 text-muted-foreground">{entry.department}</td>
                            <td className="px-5 py-3 text-muted-foreground font-mono">{entry.date}</td>
                            <td className="px-5 py-3">
                              <Badge variant="outline" className={`text-[9px] font-semibold py-0.5 px-1.5 ${badgeStyle}`}>
                                {entry.shift}
                              </Badge>
                            </td>
                            <td className="px-5 py-3 font-mono text-muted-foreground">
                              {entry.startTime} – {entry.endTime}
                              {entry.isOvernight && <span className="ml-1 text-indigo-400">(Overnight)</span>}
                            </td>
                            <td className="px-5 py-3 text-muted-foreground">
                              {entry.workingHours != null && entry.workingHours > 0 ? `${entry.workingHours} hrs` : "—"}
                            </td>
                            <td className="px-5 py-3 text-muted-foreground truncate max-w-[110px]">
                              {entry.location}
                            </td>
                            <td className="px-5 py-3">
                              <Badge
                                variant="outline"
                                className={`text-[9px] py-0.5 px-1.5 font-medium ${statusBadgeClass(entry.status)}`}
                              >
                                {entry.status}
                              </Badge>
                            </td>
                            <td className="px-5 py-3 text-right">
                              {canManageTeamRosters && (
                                <div className="flex items-center justify-end gap-1.5">
                                  {isPending && (
                                    <>
                                      <button
                                        onClick={() => handleStatusDecision("Approved", entry)}
                                        disabled={isUpdating}
                                        className="rounded p-1 border border-border text-emerald-600 dark:text-emerald-400 hover:bg-muted/50 disabled:opacity-50"
                                        title="Approve Shift"
                                        aria-label={`Approve ${entry.employeeName}`}
                                      >
                                        <CheckCircle2 className="h-3 w-3" />
                                      </button>
                                      <button
                                        onClick={() => handleStatusDecision("Rejected", entry)}
                                        disabled={isUpdating}
                                        className="rounded p-1 border border-destructive/30 text-destructive hover:bg-destructive/10 disabled:opacity-50"
                                        title="Reject Shift"
                                        aria-label={`Reject ${entry.employeeName}`}
                                      >
                                        <X className="h-3 w-3" />
                                      </button>
                                    </>
                                  )}
                                  <button
                                    onClick={() => handleOpenEdit(entry)}
                                    disabled={isUpdating}
                                    className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
                                    title="Edit"
                                    aria-label={`Edit ${entry.employeeName}`}
                                  >
                                    <Edit className="h-3 w-3" />
                                  </button>
                                  <button
                                    onClick={() => handleOpenDuplicate(entry)}
                                    disabled={isUpdating}
                                    className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
                                    title="Duplicate to another date/employee"
                                    aria-label={`Duplicate ${entry.employeeName}`}
                                  >
                                    <Copy className="h-3 w-3" />
                                  </button>
                                  <button
                                    onClick={() => {
                                      setEntryToDelete(entry);
                                      setIsDeleteConfirmOpen(true);
                                    }}
                                    disabled={isUpdating}
                                    className="rounded p-1 text-muted-foreground hover:bg-destructive/15 hover:text-destructive"
                                    title="Delete"
                                    aria-label={`Delete ${entry.employeeName}`}
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Real Roster Analytics Section (no hardcoded static heatmaps) */}
          <div className="rounded-2xl border border-border bg-card p-5 space-y-6">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-primary" />
              <h3 className="font-display text-sm font-semibold tracking-tight text-foreground">
                Roster Allocation Analytics
              </h3>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-3">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Shift Distribution (Loaded Entries)
                </span>
                {filteredRosters.length > 0 ? (
                  <div className="space-y-2.5">
                    {Array.from(
                      filteredRosters.reduce((acc, r) => {
                        acc.set(r.shift, (acc.get(r.shift) ?? 0) + 1);
                        return acc;
                      }, new Map<string, number>())
                    )
                      .slice(0, 5)
                      .map(([label, count]) => {
                        const pctVal = Math.round((count / filteredRosters.length) * 100);
                        return (
                          <div key={label} className="space-y-1 text-xs">
                            <div className="flex justify-between text-[11px] font-medium">
                              <span className="text-muted-foreground">{label}</span>
                              <span className="font-semibold text-foreground">{count} entries ({pctVal}%)</span>
                            </div>
                            <div className="h-2 w-full bg-border rounded-full overflow-hidden">
                              <div className="h-full rounded-full bg-primary" style={{ width: `${pctVal}%` }} />
                            </div>
                          </div>
                        );
                      })}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground py-6 text-center border border-dashed border-border rounded-lg">
                    No active shifts scheduled in this range.
                  </p>
                )}
              </div>

              <div className="space-y-3">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Daily Schedule Density (Current Period)
                </span>
                {gridDays.length > 0 ? (
                  <div className="space-y-2">
                    {gridDays.slice(0, 7).map((d) => {
                      const countForDay = filteredRosters.filter((r) => r.date === d.dateStr && r.shift !== "Off Day").length;
                      const denom = Math.max(1, empTotal || employees.length || filteredRosters.length);
                      const pct = Math.min(100, Math.round((countForDay / denom) * 100));
                      return (
                        <div key={d.dateStr} className="flex items-center gap-2 text-[11px]">
                          <span className="w-16 font-mono text-muted-foreground shrink-0">{d.dayName} {d.dateStr.slice(8)}</span>
                          <div className="flex-1 h-2 bg-border rounded-full overflow-hidden">
                            <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${pct}%` }} />
                          </div>
                          <span className="w-12 text-right font-mono text-foreground">{countForDay}</span>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground py-6 text-center border border-dashed border-border rounded-lg">
                    No active shift density data recorded yet.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Right sidebar area */}
        <div className="space-y-6">
          {/* Real Conflict Guard Panel */}
          <div className="rounded-2xl border border-border bg-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold tracking-tight text-foreground">
                Schedule Conflict Guard
              </h3>
              {conflictList.length > 0 && (
                <Badge variant="destructive" className="text-[9px] py-0 px-1.5">
                  {conflictList.length} Warning
                </Badge>
              )}
            </div>

            <div className="space-y-3">
              {conflictList.slice(0, 5).map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-destructive/20 bg-destructive/10 p-3 space-y-1.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-1.5 font-semibold text-destructive">
                    <span className="flex items-center gap-1 leading-none">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      {item.type}
                    </span>
                    <span className="text-[9px] opacity-75 font-mono">{item.date}</span>
                  </div>
                  <p className="text-[10px] text-muted-foreground leading-normal">{item.message}</p>
                </div>
              ))}

              {conflictList.length > 0 ? (
                <Button
                  variant="outline"
                  onClick={() => setIsConflictModalOpen(true)}
                  className="w-full h-9 text-xs"
                >
                  Preview & Resolve Conflicts
                </Button>
              ) : (
                <div className="p-4 text-center rounded-xl bg-card border border-border text-foreground flex flex-col items-center gap-1">
                  <CheckCircle2 className="h-5 w-5 text-primary" />
                  <span className="font-semibold text-xs mt-1">No Schedule Conflicts</span>
                  <p className="text-[9px] text-muted-foreground">
                    Verified {rosters.length} roster entries across active period.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Today's Schedule */}
          <div className="rounded-2xl border border-border bg-card p-5">
            <h3 className="font-display text-sm font-semibold tracking-tight text-foreground mb-4">
              Today's Schedule ({companyToday})
            </h3>
            {(() => {
              const todayItems = rosters.filter((r) => r.date === companyToday);
              if (todayItems.length === 0) {
                return <p className="text-xs text-muted-foreground text-center py-4">No shifts scheduled for today.</p>;
              }
              return (
                <div className="space-y-3 text-xs">
                  {todayItems.slice(0, 6).map((shift) => (
                    <div key={shift.id} className="flex items-start gap-2.5 pb-2.5 border-b border-border last:border-b-0 last:pb-0">
                      <span className={`h-2 w-2 rounded-full mt-1.5 shrink-0 ${getShiftTypeDot(shift.shift)}`} />
                      <div className="flex-1 min-w-0">
                        <div className="flex justify-between items-baseline font-semibold text-foreground">
                          <span className="truncate">{shift.employeeName}</span>
                          <span className="text-[9px] text-muted-foreground font-mono font-medium">{shift.startTime} - {shift.endTime}</span>
                        </div>
                        <p className="text-[10px] text-muted-foreground mt-0.5">{shift.shift} · {shift.department}</p>
                      </div>
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>
        </div>
      </div>

      {/* Assign / Edit Shift Modal */}
      <Dialog open={isAssignModalOpen} onOpenChange={(o) => { if (!savingAssign) { setIsAssignModalOpen(o); if (!o) setEditingEntryId(null); } }}>
        <DialogContent className="max-w-md border border-border bg-card p-6 shadow-lg sm:rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-display text-base font-semibold tracking-tight text-foreground">
              {editingEntryId ? "Edit Scheduled Shift" : "Assign Workforce Shift"}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Persist shift assignment and timings directly to the backend.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleAssignShift} className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3.5">
              <div className="space-y-1">
                <label className="font-semibold text-muted-foreground">Employee *</label>
                <select
                  value={formEmployeeId}
                  onChange={(e) => setFormEmployeeId(e.target.value)}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs text-foreground outline-none focus:ring-1 focus:ring-ring"
                  disabled={!!editingEntryId}
                >
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name} ({emp.code})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-muted-foreground">Shift Pattern *</label>
                <select
                  value={formShift}
                  onChange={(e) => {
                    const name = e.target.value;
                    setFormShift(name);
                    const matched = shiftOptions.find((o) => o.name === name);
                    if (matched) {
                      setFormShiftId(matched.id);
                      setFormStartTime(matched.start_time);
                      setFormEndTime(matched.end_time);
                    } else {
                      setFormShiftId("");
                    }
                  }}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs text-foreground outline-none focus:ring-1 focus:ring-ring font-medium"
                >
                  {availableShiftNames.map((st) => (
                    <option key={st} value={st}>{st}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-muted-foreground">Schedule Date *</label>
                <input
                  type="date"
                  value={formDate}
                  onChange={(e) => setFormDate(e.target.value)}
                  required
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs text-foreground outline-none focus:ring-1 focus:ring-ring"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-muted-foreground">Work Location</label>
                <Input
                  value={formLocation}
                  onChange={(e) => setFormLocation(e.target.value)}
                  placeholder={ws.company?.city || "Office / Remote"}
                  className="h-9 text-xs border-border"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-muted-foreground">Start Time</label>
                <Input
                  type="time"
                  value={formStartTime}
                  onChange={(e) => setFormStartTime(e.target.value)}
                  className="h-9 text-xs border-border"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-muted-foreground">End Time</label>
                <Input
                  type="time"
                  value={formEndTime}
                  onChange={(e) => setFormEndTime(e.target.value)}
                  className="h-9 text-xs border-border"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-muted-foreground">Break Duration</label>
                <Input
                  value={formBreak}
                  onChange={(e) => setFormBreak(e.target.value)}
                  placeholder="e.g. 60 mins"
                  className="h-9 text-xs border-border"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-muted-foreground">Status</label>
                <select
                  value={formStatus}
                  onChange={(e) => setFormStatus(e.target.value as any)}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs text-foreground outline-none focus:ring-1 focus:ring-ring font-medium"
                >
                  <option value="Approved">Approved</option>
                  <option value="Pending">Pending</option>
                  <option value="Rejected">Rejected</option>
                </select>
              </div>
            </div>

            {!editingEntryId && (
              <div className="flex items-center justify-between py-2 border-t border-border">
                <label className="font-medium text-foreground cursor-pointer" htmlFor="rec-shift">
                  Recurring Weekly Schedule
                </label>
                <input
                  type="checkbox"
                  id="rec-shift"
                  checked={formRecurring}
                  onChange={(e) => setFormRecurring(e.target.checked)}
                  className="h-4 w-4 rounded text-primary focus:ring-primary accent-primary"
                />
              </div>
            )}

            <DialogFooter className="pt-2 border-t border-border gap-2">
              <Button type="button" variant="ghost" disabled={savingAssign} onClick={() => setIsAssignModalOpen(false)} className="h-9 text-xs">
                Cancel
              </Button>
              <Button type="submit" disabled={savingAssign} className="h-9 text-xs gap-1.5">
                {savingAssign && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {editingEntryId ? "Update Schedule" : "Save Schedule"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Create Roster Plan Modal */}
      <Dialog open={isCreateModalOpen} onOpenChange={(o) => { if (!creatingPlan) setIsCreateModalOpen(o); }}>
        <DialogContent className="max-w-md border border-border bg-card p-6 shadow-lg sm:rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-display text-base font-semibold tracking-tight text-foreground">
              Create Roster Plan
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Persist a new shift plan window in the backend.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateRosterPlan} className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3.5">
              <div className="col-span-2 space-y-1">
                <label className="font-semibold text-muted-foreground">Plan Name *</label>
                <Input
                  value={createRosterName}
                  onChange={(e) => setCreateRosterName(e.target.value)}
                  placeholder="e.g. Support Team Week 26"
                  required
                  className="h-9 text-xs border-border"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-muted-foreground">Department Scope</label>
                <select
                  value={createRosterDept}
                  onChange={(e) => setCreateRosterDept(e.target.value)}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs text-foreground outline-none focus:ring-1 focus:ring-ring"
                >
                  <option value="all">All Departments</option>
                  {availableDepartments.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-muted-foreground">Location</label>
                <Input
                  value={createRosterLocation}
                  onChange={(e) => setCreateRosterLocation(e.target.value)}
                  placeholder={ws.company?.city || "Optional location"}
                  className="h-9 text-xs border-border"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-muted-foreground">Start Date *</label>
                <input
                  type="date"
                  value={createRosterStart}
                  onChange={(e) => setCreateRosterStart(e.target.value)}
                  required
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs text-foreground outline-none focus:ring-1 focus:ring-ring"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-muted-foreground">End Date *</label>
                <input
                  type="date"
                  value={createRosterEnd}
                  onChange={(e) => setCreateRosterEnd(e.target.value)}
                  required
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs text-foreground outline-none focus:ring-1 focus:ring-ring"
                />
              </div>

              <div className="col-span-2 space-y-1">
                <label className="font-semibold text-muted-foreground">Notes / Handover Details</label>
                <textarea
                  value={createRosterNotes}
                  onChange={(e) => setCreateRosterNotes(e.target.value)}
                  placeholder="Key schedule rules or standby instructions..."
                  rows={2}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs text-foreground outline-none focus:ring-1 focus:ring-ring"
                />
              </div>
            </div>

            <DialogFooter className="pt-2 border-t border-border gap-2">
              <Button type="button" variant="ghost" disabled={creatingPlan} onClick={() => setIsCreateModalOpen(false)} className="h-9 text-xs">
                Cancel
              </Button>
              <Button type="submit" disabled={creatingPlan} className="h-9 text-xs gap-1.5">
                {creatingPlan && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Save Roster Plan
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Conflict Resolution Preview Modal */}
      <Dialog open={isConflictModalOpen} onOpenChange={setIsConflictModalOpen}>
        <DialogContent className="max-w-lg border border-border bg-card p-6 shadow-lg sm:rounded-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Conflict Resolution Preview</DialogTitle>
            <DialogDescription className="text-xs">
              Review detected scheduling conflicts and explicitly confirm any persisted backend resolution. Employees are never marked off automatically.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2 text-xs">
            {conflictList.length === 0 ? (
              <p className="text-muted-foreground text-center py-4">All conflicts resolved.</p>
            ) : (
              conflictList.map((c) => (
                <div key={c.id} className="rounded-xl border border-border bg-muted/20 p-3 flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="font-semibold text-destructive flex items-center gap-1.5">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      {c.type} · <span className="font-mono">{c.date}</span>
                    </div>
                    <p className="text-muted-foreground">{c.message}</p>
                  </div>
                  {c.duplicateIds && c.duplicateIds.length > 0 && canManageTeamRosters && (
                    <Button
                      size="sm"
                      variant="destructive"
                      disabled={resolvingConflictId === c.id}
                      onClick={() => handleRemoveDuplicateConflict(c)}
                      className="h-7 text-[11px] shrink-0"
                    >
                      {resolvingConflictId === c.id ? "Removing..." : "Remove Duplicate"}
                    </Button>
                  )}
                </div>
              ))
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setIsConflictModalOpen(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Duplicate Schedule Modal */}
      <Dialog open={!!duplicateSource} onOpenChange={(o) => { if (!o && !duplicating) setDuplicateSource(null); }}>
        <DialogContent className="max-w-md border border-border bg-card p-6 shadow-lg sm:rounded-2xl">
          <DialogHeader>
            <DialogTitle>Duplicate Schedule Entry</DialogTitle>
            <DialogDescription className="text-xs">
              Copy <strong className="text-foreground">{duplicateSource?.shift}</strong> ({duplicateSource?.startTime} – {duplicateSource?.endTime}) to a new date or employee without overwriting the source row.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={confirmDuplicateEntry} className="space-y-3 text-xs py-1">
            <div className="space-y-1">
              <label className="font-semibold text-muted-foreground">Target Employee *</label>
              <select
                value={duplicateEmployeeId}
                onChange={(e) => setDuplicateEmployeeId(e.target.value)}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs text-foreground"
              >
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>{emp.name} ({emp.code})</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-muted-foreground">Target Date *</label>
              <input
                type="date"
                value={duplicateDate}
                onChange={(e) => setDuplicateDate(e.target.value)}
                required
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs text-foreground"
              />
            </div>
            <DialogFooter className="pt-2 border-t border-border gap-2">
              <Button type="button" variant="ghost" disabled={duplicating} onClick={() => setDuplicateSource(null)}>Cancel</Button>
              <Button type="submit" disabled={duplicating} className="gap-1.5">
                {duplicating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Create Copy
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Import Schedule Modal */}
      <Dialog open={isImportModalOpen} onOpenChange={(o) => { if (!importingSchedule) setIsImportModalOpen(o); }}>
        <DialogContent className="max-w-2xl border border-border bg-card p-6 shadow-lg sm:rounded-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Import Schedule from CSV</DialogTitle>
            <DialogDescription className="text-xs">
              Upload a validated CSV schedule (`employee_id, date, shift`). Conflicts and invalid dates are flagged before persistence.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 text-xs">
            <div
              onClick={() => !importingSchedule && fileInputRef.current?.click()}
              className="border-2 border-dashed border-border rounded-2xl p-6 text-center cursor-pointer hover:bg-muted/20 flex flex-col items-center gap-2"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv"
                className="hidden"
                onChange={(e) => e.target.files?.[0] && handleScheduleFileChange(e.target.files[0])}
              />
              <FileSpreadsheet className="h-6 w-6 text-emerald-500" />
              <span className="font-semibold">{importFile ? importFile.name : "Click to select roster .csv file"}</span>
            </div>
            <div className="flex justify-between items-center text-[10px]">
              <span className="text-muted-foreground">Dates must use YYYY-MM-DD format.</span>
              <a href="#roster-template" onClick={downloadImportTemplate} className="text-blue-400 hover:underline font-semibold">
                Download sample template
              </a>
            </div>
            {importError && (
              <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-destructive">{importError}</div>
            )}
            {importPreviewRows.length > 0 && (
              <div className="max-h-56 overflow-y-auto rounded-lg border border-border">
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-muted/20 border-b border-border sticky top-0">
                    <tr><th className="px-3 py-1.5">Row</th><th className="px-3 py-1.5">Employee</th><th className="px-3 py-1.5">Date</th><th className="px-3 py-1.5">Shift</th><th className="px-3 py-1.5">Validation</th></tr>
                  </thead>
                  <tbody>
                    {importPreviewRows.map((r) => (
                      <tr key={r.rowNumber} className="border-b border-border/50">
                        <td className="px-3 py-1.5 font-mono">#{r.rowNumber}</td>
                        <td className="px-3 py-1.5">{r.resolvedEmployeeName}</td>
                        <td className="px-3 py-1.5 font-mono">{r.date}</td>
                        <td className="px-3 py-1.5">{r.shift}</td>
                        <td className="px-3 py-1.5">
                          {r.validationStatus === "valid" ? (
                            <span className="text-emerald-400 font-semibold">Valid</span>
                          ) : (
                            <span className={r.validationStatus === "duplicate" ? "text-amber-400" : "text-destructive"}>
                              {r.reason}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          <DialogFooter className="pt-2 border-t border-border gap-2">
            <Button variant="ghost" size="sm" disabled={importingSchedule} onClick={() => setIsImportModalOpen(false)}>Cancel</Button>
            <Button size="sm" disabled={importingSchedule || validScheduleRows.length === 0} onClick={handleConfirmScheduleImport} className="gap-1.5">
              {importingSchedule && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Import {validScheduleRows.length} Valid Rows
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Modal */}
      <Dialog open={isDeleteConfirmOpen} onOpenChange={(o) => { if (!deletingEntry) setIsDeleteConfirmOpen(o); }}>
        <DialogContent className="max-w-md border border-border bg-card p-6 shadow-lg sm:rounded-2xl">
          <DialogHeader className="flex flex-row items-start gap-4">
            <div className="rounded-full bg-destructive/10 p-2 text-destructive shrink-0 mt-1">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <DialogTitle className="font-display text-base font-semibold tracking-tight text-foreground">
                Delete Schedule Row
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Are you sure you want to delete the schedule entry for{" "}
                <span className="font-bold text-foreground">"{entryToDelete?.employeeName}"</span> on {entryToDelete?.date}?
              </DialogDescription>
            </div>
          </DialogHeader>
          <p className="text-xs text-muted-foreground leading-normal px-1">
            Deleting this roster row permanently removes the shift assignment from backend storage.
          </p>
          <DialogFooter className="pt-2 border-t border-border gap-2">
            <Button type="button" variant="ghost" disabled={deletingEntry} onClick={() => setIsDeleteConfirmOpen(false)} className="h-9 text-xs">
              Cancel
            </Button>
            <Button type="button" disabled={deletingEntry} onClick={confirmDeleteEntry} className="h-9 bg-destructive text-destructive-foreground hover:bg-destructive/90 text-xs gap-1.5">
              {deletingEntry && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Confirm Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
