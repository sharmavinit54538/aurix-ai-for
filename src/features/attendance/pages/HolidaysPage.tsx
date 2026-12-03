import { useState, useMemo, useEffect, useRef } from "react";
import { useRouterState } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import Papa from "papaparse";
import { useAurix } from "@/lib/aurix-store";
import { useCurrentRole } from "@/lib/use-current-role";
import { hasPermission } from "@/lib/permissions";
import { MONTH_NAMES } from "@/lib/constants";
import { EmployeeHolidaysView } from "@/features/portal/employee/components/EmployeeHolidaysView";
import { buildSafeCsv } from "@/features/payroll/utils/csvProtection";
import {
  getCurrentYearMonthDayInTz,
  isValidISODate,
  formatDateOnly,
  getMonthRangeISO,
  parseDateISO,
  todayInTz,
} from "@/lib/datetime";
import {
  Palmtree,
  Plus,
  Check,
  Download,
  Upload,
  Trash2,
  Edit,
  Copy,
  Archive,
  Eye,
  Calendar,
  CalendarDays,
  List,
  Search,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  Globe,
  Building2,
  CheckCircle2,
  AlertTriangle,
  Printer,
  Loader2,
  AlertCircle,
} from "lucide-react";
import { PageHeader } from "@/components/aurix/DashboardShell";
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
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import {
  attendanceApi,
  HolidayRecord,
  HolidayCreatePayload,
} from "@/services/attendanceApi";

export type Holiday = HolidayRecord;

type HolidayImportPreviewRow = {
  rowNumber: number;
  name: string;
  date: string;
  type: "Public" | "Company" | "Regional" | "Optional";
  office: string;
  description: string;
  recurring: boolean;
  notes: string;
  status: "valid" | "duplicate" | "error";
  reason?: string;
};

const VALID_HOLIDAY_TYPES: Array<"Public" | "Company" | "Regional" | "Optional"> = [
  "Public",
  "Company",
  "Regional",
  "Optional",
];

function parseImportHolidayType(raw: string): "Public" | "Company" | "Regional" | "Optional" | null {
  const val = raw.trim().toLowerCase();
  if (!val) return null;
  if (val === "public" || val === "national" || val === "national holiday" || val === "public holiday") return "Public";
  if (val === "company" || val === "company holiday") return "Company";
  if (val === "regional" || val === "regional holiday") return "Regional";
  if (val === "optional" || val === "floating" || val === "optional holiday") return "Optional";
  return null;
}

const PRESET_COLORS = [
  { value: "#3B82F6", label: "Blue (Public)" },
  { value: "#10B981", label: "Green (Company)" },
  { value: "#F59E0B", label: "Amber (Regional)" },
  { value: "#8B5CF6", label: "Purple (Optional)" },
  { value: "#EC4899", label: "Pink" },
  { value: "#EF4444", label: "Red" },
];

// Deterministic UTC date-only formatters (SSR-safe, never timezone-shifted)
function fmtShortDate(dateStr: string) {
  return formatDateOnly(dateStr, { month: "short", day: "numeric" });
}

function fmtWeekday(dateStr: string) {
  return formatDateOnly(dateStr, { weekday: "long" });
}

export default function HolidaysPage() {
  const ws = useAurix();
  const router = useRouterState();
  const pathname = router.location.pathname;
  const searchParams = router.location.search as Record<string, any>;
  const viewParam = searchParams?.view;
  const currentRole = useCurrentRole();
  const isEmployee =
    currentRole === "employee" ||
    viewParam === "my" ||
    pathname.startsWith("/dashboard/employee");

  if (isEmployee) {
    return <EmployeeHolidaysView branch={ws.company?.city || undefined} />;
  }

  return <HolidaysManagementView />;
}

function HolidaysManagementView() {
  const ws = useAurix();
  const queryClient = useQueryClient();
  const currentRole = useCurrentRole();
  const companyTz = ws.company?.timezone;
  const companyBranch = ws.company?.city || undefined;

  const canWrite =
    hasPermission(currentRole, "attendance:manage") ||
    hasPermission(currentRole, "hr:manage") ||
    hasPermission(currentRole, "workforce:manage");

  const orgDate = useMemo(() => getCurrentYearMonthDayInTz(companyTz), [companyTz]);
  const sysYear = orgDate.year;
  const sysMonth = orgDate.monthIndex;
  const sysDay = orgDate.day;

  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"calendar" | "list">("calendar");

  // Operation locks to prevent double-submit
  const [savingHoliday, setSavingHoliday] = useState(false);
  const [deletingHoliday, setDeletingHoliday] = useState(false);
  const [archivingId, setArchivingId] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);

  // Filters
  const [search, setSearch] = useState("");
  const [officeFilter, setOfficeFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [yearFilter, setYearFilter] = useState("all");

  // Selection & Details Drawers
  const [selectedHoliday, setSelectedHoliday] = useState<Holiday | null>(null);
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);

  // Add / Edit / Duplicate Modal
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"add" | "edit" | "duplicate">("add");
  const [editingHolidayId, setEditingHolidayId] = useState<string | null>(null);

  // Form Fields (persisted backend fields only)
  const [formName, setFormName] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formDate, setFormDate] = useState(() => orgDate.iso);
  const [formOffice, setFormOffice] = useState("All Offices");
  const [formType, setFormType] = useState<"Public" | "Company" | "Regional" | "Optional">("Public");
  const [formColor, setFormColor] = useState("#3B82F6");
  const [formRecurring, setFormRecurring] = useState(false);
  const [formNotes, setFormNotes] = useState("");

  // Import Modal
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importedFile, setImportedFile] = useState<File | null>(null);
  const [importPreviewData, setImportPreviewData] = useState<HolidayImportPreviewRow[]>([]);
  const [importParseError, setImportParseError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Delete Confirmation Dialog
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);
  const [holidayToDelete, setHolidayToDelete] = useState<Holiday | null>(null);

  // Calendar Navigation (defaults cleanly to organization current year & month)
  const [calendarYear, setCalendarYear] = useState<number>(orgDate.year);
  const [calendarMonth, setCalendarMonth] = useState<number>(orgDate.monthIndex);

  const invalidateRelatedCaches = () => {
    queryClient.invalidateQueries({ queryKey: ["holidays"] });
    queryClient.invalidateQueries({ queryKey: ["rosters"] });
    queryClient.invalidateQueries({ queryKey: ["attendance"] });
    queryClient.invalidateQueries({ queryKey: ["shifts"] });
    queryClient.invalidateQueries({ queryKey: ["manager"] });
  };

  const loadHolidays = async (showNotice = false) => {
    setLoading(true);
    setError(null);
    try {
      const year = yearFilter !== "all" ? Number(yearFilter) : calendarYear;
      const branch = officeFilter !== "all" ? officeFilter : undefined;
      const data = await attendanceApi.getHolidays({ year, branch });
      setHolidays(data);
      if (showNotice) toast.success("Holidays refreshed from backend");
    } catch (err: any) {
      const msg = err?.message || "Failed to load holidays from server";
      setError(msg);
      if (showNotice) toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHolidays();
  }, [calendarYear, yearFilter, officeFilter]);

  useEffect(() => {
    if (yearFilter !== "all") {
      const parsed = parseInt(yearFilter, 10);
      if (!Number.isNaN(parsed)) setCalendarYear(parsed);
    }
  }, [yearFilter]);

  const officeOptions = useMemo(() => {
    const set = new Set<string>();
    if (companyBranch?.trim()) set.add(companyBranch.trim());
    holidays.forEach((h) => {
      if (h.office && h.office !== "All Offices") set.add(h.office);
    });
    return Array.from(set).sort();
  }, [holidays, companyBranch]);

  const yearOptions = useMemo(() => {
    const set = new Set<number>([sysYear - 1, sysYear, sysYear + 1]);
    holidays.forEach((h) => {
      const y = Number(h.date?.slice(0, 4));
      if (Number.isInteger(y) && y > 1900) set.add(y);
    });
    return Array.from(set).sort((a, b) => a - b);
  }, [holidays, sysYear]);

  const filteredHolidays = useMemo(() => {
    return holidays.filter((h) => {
      if (
        search &&
        !h.name.toLowerCase().includes(search.toLowerCase()) &&
        !h.description.toLowerCase().includes(search.toLowerCase())
      ) {
        return false;
      }
      if (officeFilter !== "all" && h.office !== "All Offices" && h.office.toLowerCase() !== officeFilter.toLowerCase()) {
        return false;
      }
      if (typeFilter !== "all" && h.type.toLowerCase() !== typeFilter.toLowerCase()) {
        return false;
      }
      if (yearFilter !== "all") {
        const holidayYear = h.date.split("-")[0];
        if (holidayYear !== yearFilter) return false;
      }
      return true;
    });
  }, [holidays, search, officeFilter, typeFilter, yearFilter]);

  const stats = useMemo(() => {
    const active = holidays.filter((h) => h.status === "Active");
    const upcoming = active.filter((h) => h.date >= orgDate.iso);
    const publicH = active.filter((h) => h.type === "Public");
    const companyH = active.filter((h) => h.type === "Company");
    const optionalH = active.filter((h) => h.type === "Optional");
    return {
      total: active.length,
      upcoming: upcoming.length,
      public: publicH.length,
      company: companyH.length,
      optional: optionalH.length,
    };
  }, [holidays, orgDate.iso]);

  const timelineHolidays = useMemo(() => {
    const active = holidays.filter((h) => h.status === "Active");
    const upcoming = active.filter((h) => h.date >= orgDate.iso).sort((a, b) => a.date.localeCompare(b.date));

    const todayList: Holiday[] = [];
    const tomorrowList: Holiday[] = [];
    const nextWeekList: Holiday[] = [];
    const nextMonthList: Holiday[] = [];
    const laterList: Holiday[] = [];
    const sysUtc = Date.UTC(sysYear, sysMonth, sysDay);

    upcoming.forEach((h) => {
      const hParsed = parseDateISO(h.date);
      if (!hParsed) return;
      const diffDays = Math.round((hParsed.getTime() - sysUtc) / (1000 * 60 * 60 * 24));
      if (diffDays === 0) todayList.push(h);
      else if (diffDays === 1) tomorrowList.push(h);
      else if (diffDays <= 7) nextWeekList.push(h);
      else if (diffDays <= 30) nextMonthList.push(h);
      else laterList.push(h);
    });

    return { today: todayList, tomorrow: tomorrowList, nextWeek: nextWeekList, nextMonth: nextMonthList, later: laterList };
  }, [holidays, orgDate.iso, sysYear, sysMonth, sysDay]);

  const categoryCounts = useMemo(() => {
    const active = holidays.filter((h) => h.status === "Active");
    return {
      Public: active.filter((h) => h.type === "Public").length,
      Company: active.filter((h) => h.type === "Company").length,
      Regional: active.filter((h) => h.type === "Regional").length,
      Optional: active.filter((h) => h.type === "Optional").length,
    };
  }, [holidays]);

  const calendarCells = useMemo(() => {
    const range = getMonthRangeISO(calendarYear, calendarMonth);
    const totalDays = range.daysInMonth;
    // Standard Sunday=0 calendar header ["Sun", "Mon", ...]
    const firstDay = new Date(Date.UTC(calendarYear, calendarMonth, 1)).getUTCDay();
    const prevMonth = calendarMonth === 0 ? 11 : calendarMonth - 1;
    const prevYear = calendarMonth === 0 ? calendarYear - 1 : calendarYear;
    const prevMonthDays = getMonthRangeISO(prevYear, prevMonth).daysInMonth;
    const prevCells = [];
    for (let i = firstDay - 1; i >= 0; i--) {
      prevCells.push({ day: prevMonthDays - i, month: prevMonth, year: prevYear, isPadding: true });
    }
    const currentCells = [];
    for (let i = 1; i <= totalDays; i++) {
      currentCells.push({ day: i, month: calendarMonth, year: calendarYear, isPadding: false });
    }
    const nextMonth = calendarMonth === 11 ? 0 : calendarMonth + 1;
    const nextYear = calendarMonth === 11 ? calendarYear + 1 : calendarYear;
    const nextCellsCount = 42 - prevCells.length - currentCells.length;
    const nextCells = [];
    for (let i = 1; i <= nextCellsCount; i++) {
      nextCells.push({ day: i, month: nextMonth, year: nextYear, isPadding: true });
    }
    return [...prevCells, ...currentCells, ...nextCells];
  }, [calendarYear, calendarMonth]);

  const resetFilters = () => {
    setSearch("");
    setOfficeFilter("all");
    setTypeFilter("all");
    setYearFilter("all");
    setCalendarYear(orgDate.year);
    setCalendarMonth(orgDate.monthIndex);
  };

  const handlePrevMonth = () => {
    if (calendarMonth === 0) { setCalendarMonth(11); setCalendarYear((y) => y - 1); }
    else setCalendarMonth((m) => m - 1);
  };

  const handleNextMonth = () => {
    if (calendarMonth === 11) { setCalendarMonth(0); setCalendarYear((y) => y + 1); }
    else setCalendarMonth((m) => m + 1);
  };

  const isSameDay = (dateStr: string, cellYear: number, cellMonth: number, cellDay: number) => {
    const [hYear, hMonth, hDay] = dateStr.split("-").map(Number);
    return hYear === cellYear && hMonth - 1 === cellMonth && hDay === cellDay;
  };

  const openHolidayDetails = (holiday: Holiday) => {
    setSelectedHoliday(holiday);
    setIsDetailsOpen(true);
  };

  const openAddModal = (mode: "add" | "edit" | "duplicate", holiday?: Holiday, overrideDate?: string) => {
    if (!canWrite) return;
    setModalMode(mode);
    if (mode === "add") {
      setEditingHolidayId(null);
      setFormName("");
      setFormDescription("");
      setFormDate(overrideDate || todayInTz(companyTz));
      setFormOffice("All Offices");
      setFormType("Public");
      setFormColor("#3B82F6");
      setFormRecurring(false);
      setFormNotes("");
    } else if (holiday) {
      setEditingHolidayId(mode === "edit" ? holiday.id : null);
      setFormName(mode === "duplicate" ? `${holiday.name} (Copy)` : holiday.name);
      setFormDescription(holiday.description || "");
      setFormDate(holiday.date);
      setFormOffice(holiday.office || "All Offices");
      setFormType(holiday.type);
      setFormColor(holiday.color || "#3B82F6");
      setFormRecurring(holiday.recurring);
      setFormNotes(holiday.notes || "");
    }
    setIsAddModalOpen(true);
  };

  // Save Holiday to backend
  const handleSaveHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingHoliday) return;
    const trimmedName = formName.trim();
    if (!trimmedName) {
      toast.error("Holiday name is required");
      return;
    }
    if (!isValidISODate(formDate)) {
      toast.error("Please provide a valid holiday date (YYYY-MM-DD)");
      return;
    }

    const normOffice = (formOffice.trim() || "All Offices").toLowerCase();
    const hasDuplicate = holidays.some((h) => {
      if (modalMode === "edit" && h.id === editingHolidayId) return false;
      return h.date === formDate && (h.office || "All Offices").toLowerCase() === normOffice;
    });
    if (hasDuplicate) {
      toast.error(`A holiday already exists on ${formDate} for "${formOffice.trim() || "All Offices"}".`);
      return;
    }

    setSavingHoliday(true);
    try {
      const payload: HolidayCreatePayload = {
        name: trimmedName,
        description: formDescription.trim(),
        date: formDate,
        type: formType,
        office: formOffice.trim() || "All Offices",
        branch: formOffice.trim() || "All Offices",
        color: formColor,
        recurring: formRecurring,
        everyYear: formRecurring,
        applyToAll: !formOffice.trim() || normOffice === "all offices",
        notes: formNotes.trim(),
      };

      if (modalMode === "add" || modalMode === "duplicate") {
        await attendanceApi.createHoliday(payload);
        toast.success(`Holiday "${trimmedName}" created successfully`);
      } else if (modalMode === "edit" && editingHolidayId) {
        await attendanceApi.updateHoliday(editingHolidayId, payload);
        toast.success(`Holiday "${trimmedName}" updated successfully`);
      }
      setIsAddModalOpen(false);
      invalidateRelatedCaches();
      await loadHolidays();
    } catch (err: any) {
      toast.error(err?.message || "Failed to save holiday to backend");
    } finally {
      setSavingHoliday(false);
    }
  };

  const triggerDeleteHoliday = (holiday: Holiday) => {
    if (!canWrite) return;
    setHolidayToDelete(holiday);
    setIsDeleteConfirmOpen(true);
  };

  const confirmDeleteHoliday = async () => {
    if (!holidayToDelete || deletingHoliday) return;
    setDeletingHoliday(true);
    try {
      await attendanceApi.deleteHoliday(holidayToDelete.id);
      setIsDeleteConfirmOpen(false);
      setIsDetailsOpen(false);
      toast.success(`Deleted holiday "${holidayToDelete.name}"`);
      invalidateRelatedCaches();
      await loadHolidays();
    } catch (err: any) {
      toast.error(err?.message || "Failed to delete holiday on backend");
    } finally {
      setDeletingHoliday(false);
    }
  };

  const toggleArchiveHoliday = async (holiday: Holiday) => {
    if (!canWrite || archivingId) return;
    const nextStatus = holiday.status === "Active" ? "Archived" : "Active";
    setArchivingId(holiday.id);
    try {
      if (nextStatus === "Archived") {
        await attendanceApi.archiveHoliday(holiday.id);
      } else {
        await attendanceApi.restoreHoliday(holiday.id);
      }
      toast.success(`Holiday "${holiday.name}" ${nextStatus === "Archived" ? "archived" : "restored"} on backend`);
      setIsDetailsOpen(false);
      invalidateRelatedCaches();
      await loadHolidays();
    } catch (err: any) {
      toast.error(err?.message || `Failed to ${nextStatus === "Archived" ? "archive" : "restore"} holiday`);
    } finally {
      setArchivingId(null);
    }
  };

  // Export — uses backend API with formula-safe client CSV fallback if export route unavailable
  const exportHolidaysCSV = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const year = yearFilter !== "all" ? Number(yearFilter) : calendarYear;
      const branch = officeFilter !== "all" ? officeFilter : undefined;
      let blob: Blob | null = null;
      let usedFallback = false;

      try {
        blob = await attendanceApi.exportHolidays({ year, branch });
      } catch (err: any) {
        if (err?.code === "ENDPOINT_UNAVAILABLE" || err?.status === 404 || err?.status === 405 || err?.status === 501) {
          const csvString = buildSafeCsv(
            ["Name", "Date", "Type", "Office / Branch", "Status", "Recurring", "Description"],
            filteredHolidays.map((h) => [
              h.name,
              h.date,
              h.type,
              h.office || "All Offices",
              h.status,
              h.recurring ? "Yes" : "No",
              h.description || "",
            ])
          );
          blob = new Blob([csvString], { type: "text/csv;charset=utf-8;" });
          usedFallback = true;
        } else {
          throw err;
        }
      }

      if (!blob) throw new Error("No export data available");
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", `ofc360_holidays_${todayInTz(companyTz)}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
      toast.success(
        usedFallback
          ? "Exported filtered holidays as formula-safe CSV"
          : "CSV export completed successfully"
      );
    } catch (err: any) {
      toast.error(err?.message || "Failed to export holidays");
    } finally {
      setExporting(false);
    }
  };

  const downloadSampleTemplate = (e: React.MouseEvent) => {
    e.preventDefault();
    const csv = buildSafeCsv(
      ["holiday_name", "holiday_date", "holiday_type", "branch", "description", "is_recurring"],
      [
        ["New Year's Day", `${sysYear}-01-01`, "Public", "All Offices", "Annual statutory holiday", "true"],
        ["Company Foundation Day", `${sysYear}-08-15`, "Company", companyBranch || "All Offices", "Organization anniversary", "true"],
      ]
    );
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", "holidays_import_template.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);
    toast.success("Sample CSV template downloaded");
  };

  const handleDragOver = (e: React.DragEvent) => e.preventDefault();
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files[0]) processImportedFile(e.dataTransfer.files[0]);
  };
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) processImportedFile(e.target.files[0]);
  };

  const processImportedFile = (file: File) => {
    setImportedFile(file);
    setImportParseError(null);
    setImportPreviewData([]);

    const lower = file.name.toLowerCase();
    if (lower.endsWith(".xlsx") || lower.endsWith(".xls")) {
      setImportParseError("Excel (.xlsx/.xls) preview is not supported in browser. Please save as UTF-8 CSV and re-upload.");
      return;
    }
    if (!lower.endsWith(".csv")) {
      setImportParseError("Unsupported file format. Please upload a .csv file.");
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const content = String(e.target?.result ?? "");
        if (!content.trim()) {
          setImportParseError("The selected CSV file is empty.");
          return;
        }

        const parsed = Papa.parse<Record<string, string>>(content, {
          header: true,
          skipEmptyLines: "greedy",
          transformHeader: (h) => h.trim().toLowerCase(),
        });

        const fields = parsed.meta.fields ?? [];
        const hasNameCol = fields.some((f) => ["name", "holiday", "holiday_name", "title"].includes(f));
        const hasDateCol = fields.some((f) => ["date", "holiday_date", "day"].includes(f));
        const hasTypeCol = fields.some((f) => ["type", "holiday_type", "category"].includes(f));

        if (!hasNameCol || !hasDateCol || !hasTypeCol) {
          setImportParseError(
            "Missing required CSV headers. Required columns: holiday_name (or name), holiday_date (or date), holiday_type (or type)."
          );
          return;
        }

        if (parsed.data.length === 0) {
          setImportParseError("CSV file contains no data rows.");
          return;
        }

        const existingKeys = new Set(
          holidays.map((h) => `${h.date}|${(h.office || "All Offices").toLowerCase()}`)
        );
        const seenInCsv = new Set<string>();

        const previewRows: HolidayImportPreviewRow[] = parsed.data.map((raw, idx) => {
          const rowNum = idx + 2; // 1-based accounting for header row
          const rawName = (raw.holiday_name ?? raw.name ?? raw.holiday ?? raw.title ?? "").trim();
          const rawDate = (raw.holiday_date ?? raw.date ?? raw.day ?? "").trim();
          const rawType = (raw.holiday_type ?? raw.type ?? raw.category ?? "").trim();
          const office = (raw.branch ?? raw.office ?? raw.location ?? "").trim() || "All Offices";
          const description = (raw.description ?? raw.desc ?? "").trim();
          const notes = (raw.notes ?? "").trim();
          const recurringRaw = (raw.is_recurring ?? raw.recurring ?? "").trim().toLowerCase();
          const recurring = recurringRaw === "true" || recurringRaw === "1" || recurringRaw === "yes";

          const parsedType = parseImportHolidayType(rawType);
          const errors: string[] = [];
          if (!rawName) errors.push("Missing holiday name");
          if (!isValidISODate(rawDate)) errors.push("Invalid or missing date (YYYY-MM-DD required)");
          if (!parsedType) errors.push(`Invalid type "${rawType || "(empty)"}"`);

          const dupKey = `${rawDate}|${office.toLowerCase()}`;
          let status: HolidayImportPreviewRow["status"] = "valid";
          let reason: string | undefined;

          if (errors.length > 0) {
            status = "error";
            reason = errors.join("; ");
          } else if (existingKeys.has(dupKey) || seenInCsv.has(dupKey)) {
            status = "duplicate";
            reason = "Duplicate date and branch";
          } else {
            seenInCsv.add(dupKey);
          }

          return {
            rowNumber: rowNum,
            name: rawName || "(Missing Name)",
            date: rawDate || "(Missing Date)",
            type: parsedType ?? "Public",
            office,
            description,
            recurring,
            notes,
            status,
            reason,
          };
        });

        setImportPreviewData(previewRows);
      } catch {
        setImportParseError("Failed to parse CSV file. Verify UTF-8 encoding and column formatting.");
        setImportPreviewData([]);
      }
    };
    reader.onerror = () => {
      setImportParseError("Failed to read file.");
      setImportPreviewData([]);
    };
    reader.readAsText(file);
  };

  const validImportRows = useMemo(
    () => importPreviewData.filter((r) => r.status === "valid"),
    [importPreviewData]
  );
  const duplicateImportRows = useMemo(
    () => importPreviewData.filter((r) => r.status === "duplicate"),
    [importPreviewData]
  );
  const invalidImportRows = useMemo(
    () => importPreviewData.filter((r) => r.status === "error"),
    [importPreviewData]
  );

  const handleConfirmImport = async () => {
    if (importing || validImportRows.length === 0) {
      toast.error("No valid non-duplicate rows ready to import");
      return;
    }

    setImporting(true);
    try {
      const payloads: HolidayCreatePayload[] = validImportRows.map((row) => ({
        name: row.name,
        description: row.description,
        date: row.date,
        type: row.type,
        office: row.office,
        branch: row.office,
        color:
          row.type === "Public"
            ? "#3B82F6"
            : row.type === "Company"
              ? "#10B981"
              : row.type === "Regional"
                ? "#F59E0B"
                : "#8B5CF6",
        recurring: row.recurring,
        everyYear: row.recurring,
        applyToAll: row.office === "All Offices",
        notes: row.notes,
      }));

      const res = await attendanceApi.importHolidays(payloads);
      const totalRejected = res.rejectedCount + invalidImportRows.length;
      const totalSkipped = res.skippedCount + duplicateImportRows.length;

      if (res.importedCount > 0 && res.errors.length === 0 && totalRejected === 0 && totalSkipped === 0) {
        toast.success(`Imported ${res.importedCount} holidays successfully.`);
      } else if (res.importedCount > 0) {
        toast.warning(
          `Partial import: ${res.importedCount} imported, ${totalSkipped} skipped (duplicates), ${totalRejected} rejected.`
        );
      } else {
        toast.error(
          `Import completed with 0 created (${totalSkipped} skipped, ${totalRejected} rejected). ${res.errors[0]?.message || ""}`
        );
      }

      invalidateRelatedCaches();
      await loadHolidays();
      if (res.importedCount > 0) {
        setIsImportModalOpen(false);
        setImportedFile(null);
        setImportPreviewData([]);
        setImportParseError(null);
        if (fileInputRef.current) fileInputRef.current.value = "";
      }
    } catch (err: any) {
      toast.error(err?.message || "Failed to import holidays to backend");
    } finally {
      setImporting(false);
    }
  };

  const highlightText = (text: string, searchStr: string) => {
    if (!searchStr) return text;
    const parts = text.split(new RegExp(`(${searchStr})`, "gi"));
    return (
      <span>
        {parts.map((part, i) =>
          part.toLowerCase() === searchStr.toLowerCase() ? (
            <mark key={i} className="bg-amber-500/35 text-amber-200 px-0.5 rounded">{part}</mark>
          ) : (part)
        )}
      </span>
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        showBack={true}
        backText="Back"
        title="Holidays"
        description="Manage public, regional, and company holidays."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canWrite && (
              <Button variant="outline" size="sm" onClick={() => setIsImportModalOpen(true)} className="h-9 border-border bg-card/40 text-xs hover:bg-accent/60">
                <Upload className="mr-2 h-3.5 w-3.5" /> Import Holidays
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={exportHolidaysCSV} disabled={exporting} className="h-9 border-border bg-card/40 text-xs hover:bg-accent/60">
              {exporting ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" /> : <Download className="mr-2 h-3.5 w-3.5" />}
              Export CSV
            </Button>
            {canWrite && (
              <Button size="sm" onClick={() => openAddModal("add")} className="h-9 bg-primary text-xs text-primary-foreground shadow-glow hover:bg-primary/95">
                <Plus className="mr-1.5 h-3.5 w-3.5" /> Add Holiday
              </Button>
            )}
          </div>
        }
      />

      {/* Error Alert Banner */}
      {error && (
        <div className="flex items-center justify-between rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-xs text-destructive text-left">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <div>
              <span className="font-semibold">Backend Calendar Notice:</span> {error}
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => loadHolidays(true)}
            className="h-7 text-xs border-destructive/40 hover:bg-destructive/15"
          >
            Retry
          </Button>
        </div>
      )}

      {/* Statistics Cards */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-5">
        {[
          { label: "Total Holidays", value: stats.total, trend: "All active", icon: Palmtree, color: "text-blue-500 bg-blue-500/10" },
          { label: "Upcoming", value: stats.upcoming, trend: "Next 12 months", icon: CalendarDays, color: "text-indigo-500 bg-indigo-500/10" },
          { label: "Public Holidays", value: stats.public, trend: "National / Federal", icon: Globe, color: "text-emerald-500 bg-emerald-500/10" },
          { label: "Company Holidays", value: stats.company, trend: "Internal paid", icon: Building2, color: "text-purple-500 bg-purple-500/10" },
          { label: "Optional / Floating", value: stats.optional, trend: "Discretionary", icon: Calendar, color: "text-amber-500 bg-amber-500/10" },
        ].map((c, i) => {
          const IconComponent = c.icon;
          return (
            <div key={i} className="group relative overflow-hidden rounded-2xl border border-border bg-card/50 p-5 backdrop-blur-xl transition-all duration-300 hover:-translate-y-0.5 hover:border-border/80 hover:bg-card/75 hover:shadow-elegant">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{c.label}</span>
                <div className={`rounded-lg p-1.5 ${c.color}`}><IconComponent className="h-4 w-4" /></div>
              </div>
              <div className="mt-3"><span className="font-display text-2xl font-bold tracking-tight text-foreground">{c.value}</span></div>
              <p className="mt-1 text-[11px] text-muted-foreground group-hover:text-foreground/80 transition-colors">{c.trend}</p>
            </div>
          );
        })}
      </div>

      {/* Filter and View mode Panel */}
      <div className="rounded-2xl border border-border bg-card/40 p-4 backdrop-blur-xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2 flex-1">
            <div className="relative min-w-[200px] flex-1 md:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search holiday name/info…" className="h-9 pl-9 border-border text-xs focus:ring-1 focus:ring-ring focus:border-border" />
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card/60 px-2.5 py-1.5 text-xs text-muted-foreground">
              <Building2 className="h-3 w-3" />
              <span>Office:</span>
              <select value={officeFilter} onChange={(e) => setOfficeFilter(e.target.value)} className="bg-transparent font-medium text-foreground outline-none cursor-pointer">
                <option value="all" className="bg-background">All Offices</option>
                {officeOptions.map((o) => (
                  <option key={o} value={o} className="bg-background">{o}</option>
                ))}
              </select>
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card/60 px-2.5 py-1.5 text-xs text-muted-foreground">
              <span>Type:</span>
              <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="bg-transparent font-medium text-foreground outline-none cursor-pointer">
                <option value="all" className="bg-background">All Types</option>
                {VALID_HOLIDAY_TYPES.map((t) => (
                  <option key={t} value={t.toLowerCase()} className="bg-background">{t}</option>
                ))}
              </select>
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card/60 px-2.5 py-1.5 text-xs text-muted-foreground">
              <span>Year:</span>
              <select value={yearFilter} onChange={(e) => setYearFilter(e.target.value)} className="bg-transparent font-medium text-foreground outline-none cursor-pointer">
                <option value="all" className="bg-background">All Years</option>
                {yearOptions.map((y) => (
                  <option key={y} value={String(y)} className="bg-background">{y}</option>
                ))}
              </select>
            </div>

            <Button variant="ghost" size="sm" onClick={resetFilters} className="h-8 text-xs text-muted-foreground hover:text-foreground hover:bg-muted">
              <RefreshCw className="mr-1.5 h-3 w-3" /> Reset Filters
            </Button>
          </div>

          <div className="flex border border-border rounded-lg bg-card/80 p-0.5 overflow-hidden">
            <button onClick={() => setViewMode("calendar")} className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-medium transition-all ${viewMode === "calendar" ? "bg-primary text-primary-foreground shadow" : "text-muted-foreground hover:text-foreground"}`} aria-label="Calendar view">
              <Calendar className="h-3.5 w-3.5" /> Calendar
            </button>
            <button onClick={() => setViewMode("list")} className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-medium transition-all ${viewMode === "list" ? "bg-primary text-primary-foreground shadow" : "text-muted-foreground hover:text-foreground"}`} aria-label="List view">
              <List className="h-3.5 w-3.5" /> List View
            </button>
          </div>
        </div>
      </div>

      {/* Main Grid View */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-4">
        <div className="lg:col-span-3 space-y-6">
          {loading ? (
            <div className="rounded-2xl border border-border bg-card/40 p-6 space-y-3" aria-label="Loading holidays">
              <div className="h-8 w-48 animate-pulse rounded-lg bg-muted/50" />
              <div className="grid grid-cols-7 gap-2">
                {Array.from({ length: 14 }).map((_, i) => (
                  <div key={i} className="h-20 animate-pulse rounded-xl bg-muted/30" />
                ))}
              </div>
            </div>
          ) : filteredHolidays.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-card/30 py-16 text-center">
              <div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-xl bg-muted text-muted-foreground/80">
                <Palmtree className="h-6 w-6" />
              </div>
              <h2 className="font-display text-lg font-semibold tracking-tight">No holidays found</h2>
              <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">No holidays match your current filter settings.</p>
              <div className="mt-6 flex justify-center gap-2">
                <Button size="sm" onClick={resetFilters} className="h-9 text-xs border border-border bg-card/60" variant="outline">Clear Filters</Button>
                {canWrite && (
                  <Button size="sm" onClick={() => openAddModal("add")} className="h-9 text-xs bg-primary text-primary-foreground shadow-glow hover:bg-primary/95">Create First Holiday</Button>
                )}
              </div>
            </div>
          ) : viewMode === "calendar" ? (
            <div className="overflow-hidden rounded-2xl border border-border bg-card/60 backdrop-blur-xl shadow-elegant">
              <div className="flex items-center justify-between border-b border-border px-5 py-4 bg-muted/20">
                <div className="flex items-center gap-2">
                  <h3 className="font-display text-base font-semibold tracking-tight text-foreground">
                    {MONTH_NAMES[calendarMonth]} {calendarYear}
                  </h3>
                  <Badge variant="outline" className="text-[10px] py-0.5 px-2 text-muted-foreground border-border">
                    {filteredHolidays.length} active in view
                  </Badge>
                </div>
                <div className="flex items-center gap-1.5">
                  <button onClick={handlePrevMonth} className="rounded-lg border border-border bg-card/50 p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground" aria-label="Previous month">
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button onClick={() => { setCalendarMonth(orgDate.monthIndex); setCalendarYear(orgDate.year); }} className="rounded-lg border border-border bg-card/50 px-2.5 py-1.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground">Today</button>
                  <button onClick={handleNextMonth} className="rounded-lg border border-border bg-card/50 p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground" aria-label="Next month">
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-7 border-b border-border bg-muted/10 text-center text-[10px] font-semibold uppercase tracking-wider text-muted-foreground py-2.5">
                {["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].map((d) => <div key={d}>{d}</div>)}
              </div>

              <div className="grid grid-cols-7 bg-border/5">
                {calendarCells.map((cell, idx) => {
                  const isToday = cell.year === sysYear && cell.month === sysMonth && cell.day === sysDay;
                  const utcDay = new Date(Date.UTC(cell.year, cell.month, cell.day)).getUTCDay();
                  const isWeekend = utcDay === 0 || utcDay === 6;
                  const cellHolidays = filteredHolidays.filter((h) => isSameDay(h.date, cell.year, cell.month, cell.day));

                  return (
                    <div
                      key={idx}
                      onClick={() => {
                        if (cellHolidays.length > 0) {
                          openHolidayDetails(cellHolidays[0]);
                        } else if (canWrite) {
                          const monthStr = String(cell.month + 1).padStart(2, "0");
                          const dayStr = String(cell.day).padStart(2, "0");
                          openAddModal("add", undefined, `${cell.year}-${monthStr}-${dayStr}`);
                        }
                      }}
                      className={`group relative min-h-[92px] border-b border-r border-border p-2 transition-all hover:bg-accent/15 cursor-pointer ${cell.isPadding ? "text-muted-foreground/35" : "text-foreground"} ${isWeekend ? "bg-muted/10" : "bg-card/30"} ${isToday ? "ring-1 ring-inset ring-blue-500/80 bg-blue-500/5" : ""}`}
                    >
                      <div className="flex items-center justify-between">
                        <span className={`text-xs font-semibold rounded-full w-5 h-5 flex items-center justify-center ${isToday ? "bg-blue-600 text-white font-bold shadow-glow" : ""}`}>{cell.day}</span>
                        {isToday && <span className="text-[9px] font-medium tracking-tight text-blue-400 bg-blue-500/10 px-1 py-0.5 rounded">Today</span>}
                      </div>
                      <div className="mt-1.5 space-y-1 overflow-hidden">
                        {cellHolidays.slice(0, 2).map((h) => (
                          <div key={h.id} title={h.name} onClick={(e) => { e.stopPropagation(); openHolidayDetails(h); }}
                            style={{ borderLeftColor: h.color || "#3B82F6", backgroundColor: `${h.color}15` || "rgba(59,130,246,0.1)", color: h.color || "#3B82F6" }}
                            className="hidden md:block truncate rounded px-1.5 py-0.5 text-[9px] font-semibold border-l-2 leading-normal transition-all hover:scale-[1.02] hover:shadow">
                            {h.name}
                          </div>
                        ))}
                        {cellHolidays.length > 0 && (
                          <div className="flex justify-center gap-0.5 mt-1.5 md:hidden">
                            {cellHolidays.map((h) => <span key={h.id} className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: h.color || "#3B82F6" }} />)}
                          </div>
                        )}
                        {cellHolidays.length > 2 && <div className="hidden md:block text-[8px] font-semibold text-muted-foreground pl-1.5">+ {cellHolidays.length - 2} more</div>}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            /* List View */
            <div className="overflow-hidden rounded-2xl border border-border bg-card/60 backdrop-blur-xl shadow-elegant">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-muted/30 text-xs font-semibold uppercase tracking-wider text-muted-foreground border-b border-border">
                    <tr>
                      <th className="px-5 py-3">Holiday Name</th>
                      <th className="px-5 py-3">Date</th>
                      <th className="px-5 py-3">Day</th>
                      <th className="px-5 py-3">Holiday Type</th>
                      <th className="px-5 py-3">Office Scope</th>
                      <th className="px-5 py-3">Recurring</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3">Created By</th>
                      <th className="px-5 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredHolidays.map((h) => {
                      const dayName = fmtWeekday(h.date);
                      const isArchived = h.status === "Archived";
                      const creatorLabel = h.createdBy || "—";
                      const typeBadge = {
                        Public: "bg-blue-500/10 text-blue-400 border-blue-500/30",
                        Company: "bg-emerald-500/10 text-emerald-400 border-emerald-500/30",
                        Regional: "bg-amber-500/10 text-amber-400 border-amber-500/30",
                        Optional: "bg-purple-500/10 text-purple-400 border-purple-500/30",
                      }[h.type];

                      return (
                        <tr key={h.id} className="border-b border-border transition-colors hover:bg-muted/10 group">
                          <td className="px-5 py-3.5 font-medium text-foreground">
                            <div className="flex items-center gap-2">
                              <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: h.color || "#3B82F6" }} />
                              <div className="flex flex-col">
                                <span className="font-semibold text-xs leading-normal">{highlightText(h.name, search)}</span>
                                <span className="text-[10px] text-muted-foreground line-clamp-1 max-w-[200px] mt-0.5">{highlightText(h.description, search)}</span>
                              </div>
                            </div>
                          </td>
                          <td className="px-5 py-3.5 text-xs text-muted-foreground font-mono">{h.date}</td>
                          <td className="px-5 py-3.5 text-xs text-muted-foreground">{dayName}</td>
                          <td className="px-5 py-3.5"><Badge variant="outline" className={`text-[10px] font-semibold py-0.5 px-2 ${typeBadge}`}>{h.type}</Badge></td>
                          <td className="px-5 py-3.5 text-xs text-muted-foreground"><span className="truncate max-w-[120px] inline-block" title={h.office}>{h.office || "All Offices"}</span></td>
                          <td className="px-5 py-3.5 text-xs text-muted-foreground">{h.recurring ? "Annual" : "One-time"}</td>
                          <td className="px-5 py-3.5">
                            <Badge variant={isArchived ? "outline" : "secondary"} className={`text-[9px] py-0.5 px-1.5 capitalize font-medium ${isArchived ? "text-muted-foreground border-border bg-muted/15" : "text-emerald-400 bg-emerald-500/10 border-emerald-500/20"}`}>{h.status}</Badge>
                          </td>
                          <td className="px-5 py-3.5 text-xs text-muted-foreground">
                            <div className="flex items-center gap-1.5">
                              {h.createdBy && (
                                <div className="h-4 w-4 rounded-full bg-accent/60 grid place-items-center text-[9px] text-foreground font-semibold">
                                  {creatorLabel.charAt(0)}
                                </div>
                              )}
                              <span className="text-[11px] truncate max-w-[90px]">{creatorLabel}</span>
                            </div>
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            <div className="flex items-center justify-end gap-1.5 opacity-80 group-hover:opacity-100 transition-opacity">
                              <button onClick={() => openHolidayDetails(h)} className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground" title="View Details" aria-label={`View ${h.name}`}><Eye className="h-3.5 w-3.5" /></button>
                              {canWrite && (
                                <>
                                  <button onClick={() => openAddModal("edit", h)} className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground" title="Edit" aria-label={`Edit ${h.name}`}><Edit className="h-3.5 w-3.5" /></button>
                                  <button onClick={() => openAddModal("duplicate", h)} className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground" title="Duplicate" aria-label={`Duplicate ${h.name}`}><Copy className="h-3.5 w-3.5" /></button>
                                  <button onClick={() => toggleArchiveHoliday(h)} disabled={archivingId === h.id} className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-50" title={isArchived ? "Restore" : "Archive"} aria-label={isArchived ? `Restore ${h.name}` : `Archive ${h.name}`}><Archive className="h-3.5 w-3.5" /></button>
                                  <button onClick={() => triggerDeleteHoliday(h)} className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive" title="Delete" aria-label={`Delete ${h.name}`}><Trash2 className="h-3.5 w-3.5" /></button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Right Column */}
        <div className="space-y-6">
          <div className="rounded-2xl border border-border bg-card/60 p-5 backdrop-blur-xl shadow-elegant">
            <h3 className="font-display text-sm font-semibold tracking-tight text-foreground mb-4">Quick Actions</h3>
            <div className="space-y-2">
              {[
                ...(canWrite
                  ? [
                      { icon: Plus, label: "Add Holiday", color: "text-blue-500", onClick: () => openAddModal("add") },
                      { icon: Upload, label: "Import Holidays", color: "text-emerald-500", onClick: () => setIsImportModalOpen(true) },
                    ]
                  : []),
                { icon: Download, label: "Export CSV", color: "text-purple-500", onClick: exportHolidaysCSV },
                { icon: Printer, label: "Print List", color: "text-amber-500", onClick: () => window.print() },
                { icon: CheckCircle2, label: "Copy Calendar Link", color: "text-blue-400", onClick: () => { navigator.clipboard.writeText(window.location.href); toast.success("Calendar link copied to clipboard"); } },
              ].map(({ icon: Icon, label, color, onClick }) => (
                <Button key={label} variant="outline" onClick={onClick} className="w-full h-10 justify-start text-xs border-border bg-card/30 hover:bg-accent gap-2.5 px-3">
                  <Icon className={`h-4 w-4 ${color} shrink-0`} />
                  <span className="truncate">{label}</span>
                </Button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-border bg-card/60 p-5 backdrop-blur-xl shadow-elegant">
            <h3 className="font-display text-sm font-semibold tracking-tight text-foreground mb-4">Upcoming Holidays</h3>
            <div className="space-y-4">
              {[
                { label: "Today", list: timelineHolidays.today },
                { label: "Tomorrow", list: timelineHolidays.tomorrow },
                { label: "Next Week", list: timelineHolidays.nextWeek },
                { label: "Next Month", list: timelineHolidays.nextMonth },
                { label: "Later", list: timelineHolidays.later.slice(0, 2) },
              ].map((timegroup, idx) => {
                if (timegroup.list.length === 0) return null;
                return (
                  <div key={idx} className="space-y-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{timegroup.label}</span>
                    <div className="space-y-1.5 border-l border-border/80 pl-3 ml-1.5">
                      {timegroup.list.map((h) => (
                        <div key={h.id} onClick={() => openHolidayDetails(h)} className="group/item flex items-start justify-between cursor-pointer rounded p-1 hover:bg-muted/15">
                          <div className="space-y-0.5">
                            <h4 className="text-xs font-semibold text-foreground group-hover/item:text-primary transition-colors">{h.name}</h4>
                            {/* Use deterministic en-US locale formatter — SSR-safe */}
                            <p className="text-[10px] text-muted-foreground">{fmtShortDate(h.date)}</p>
                          </div>
                          <Badge className="text-[9px] scale-90 px-1 py-0 border-none font-semibold text-white" style={{ backgroundColor: h.color || "#3B82F6" }}>{h.type}</Badge>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
              {stats.upcoming === 0 && <div className="p-4 text-center text-xs text-muted-foreground bg-muted/10 rounded-xl">No upcoming holidays.</div>}
            </div>
          </div>

          <div className="rounded-2xl border border-border bg-card/60 p-5 backdrop-blur-xl shadow-elegant">
            <h3 className="font-display text-sm font-semibold tracking-tight text-foreground mb-4">Holiday Categories</h3>
            <div className="space-y-3.5">
              {[
                { label: "Public Holidays", desc: "National or federal statutory paid off.", count: categoryCounts.Public, color: "bg-blue-500" },
                { label: "Company Holidays", desc: "Strategic operations days off by OFC360.", count: categoryCounts.Company, color: "bg-emerald-500" },
                { label: "Regional Holidays", desc: "State or territory level local festivals.", count: categoryCounts.Regional, color: "bg-amber-500" },
                { label: "Optional / Floating", desc: "Personal cultural or religious choices.", count: categoryCounts.Optional, color: "bg-purple-500" },
              ].map((cat, i) => (
                <div key={i} className="flex items-start gap-3">
                  <span className={`h-2.5 w-2.5 rounded-full mt-1.5 shrink-0 ${cat.color}`} />
                  <div className="flex-1 space-y-0.5">
                    <div className="flex items-center justify-between text-xs font-semibold text-foreground">
                      <span>{cat.label}</span>
                      <Badge variant="secondary" className="text-[10px] py-0 px-1.5">{cat.count}</Badge>
                    </div>
                    <p className="text-[10px] text-muted-foreground leading-snug">{cat.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Holiday Details Drawer */}
      <Sheet open={isDetailsOpen} onOpenChange={setIsDetailsOpen}>
        <SheetContent side="right" className="w-full border-l border-border bg-card/95 backdrop-blur-xl sm:max-w-md p-6">
          <SheetHeader className="pb-4 border-b border-border">
            <div className="flex items-center justify-between">
              <Badge variant="outline" className="text-[10px] font-semibold text-white px-2 py-0.5 border-none" style={{ backgroundColor: selectedHoliday?.color || "#3B82F6" }}>
                {selectedHoliday?.type}
              </Badge>
              <div className="flex items-center gap-1.5">
                {canWrite && (
                  <>
                    <button onClick={() => selectedHoliday && openAddModal("edit", selectedHoliday)} className="rounded p-1.5 border border-border text-muted-foreground hover:text-foreground hover:bg-accent" title="Edit Holiday"><Edit className="h-4 w-4" /></button>
                    <button onClick={() => selectedHoliday && openAddModal("duplicate", selectedHoliday)} className="rounded p-1.5 border border-border text-muted-foreground hover:text-foreground hover:bg-accent" title="Duplicate Holiday"><Copy className="h-4 w-4" /></button>
                    <button onClick={() => selectedHoliday && toggleArchiveHoliday(selectedHoliday)} disabled={archivingId === selectedHoliday?.id} className="rounded p-1.5 border border-border text-muted-foreground hover:text-foreground hover:bg-accent disabled:opacity-50" title={selectedHoliday?.status === "Active" ? "Archive" : "Restore"}><Archive className="h-4 w-4" /></button>
                    <button onClick={() => selectedHoliday && triggerDeleteHoliday(selectedHoliday)} className="rounded p-1.5 border border-destructive/20 text-destructive/80 hover:bg-destructive/10 hover:text-destructive" title="Delete Holiday"><Trash2 className="h-4 w-4" /></button>
                  </>
                )}
              </div>
            </div>
            <SheetTitle className="mt-4 font-display text-xl font-bold tracking-tight text-foreground">{selectedHoliday?.name}</SheetTitle>
            <SheetDescription className="mt-1.5 text-xs text-muted-foreground">{selectedHoliday?.description}</SheetDescription>
          </SheetHeader>

          <div className="py-6 space-y-4 text-xs overflow-y-auto max-h-[calc(100vh-220px)]">
            <div className="grid grid-cols-2 gap-4 border-b border-border/80 pb-4">
              <div>
                <span className="text-[10px] uppercase font-bold text-muted-foreground">Holiday Date</span>
                <p className="mt-1 font-semibold text-foreground font-mono">{selectedHoliday?.date}</p>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-muted-foreground">Day of Week</span>
                {/* Use deterministic en-US locale — SSR-safe */}
                <p className="mt-1 font-semibold text-foreground">{selectedHoliday?.date ? fmtWeekday(selectedHoliday.date) : "—"}</p>
              </div>
            </div>

            <div className="space-y-3.5 border-b border-border/80 pb-4">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Status</span>
                <Badge variant="outline" className="text-[10px] py-0 px-2">{selectedHoliday?.status || "Active"}</Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Office / Branch Scope</span>
                <span className="font-semibold text-foreground">{selectedHoliday?.office || "All Offices"}</span>
              </div>
              {selectedHoliday?.country && (
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Country</span>
                  <span className="font-semibold text-foreground">{selectedHoliday.country}</span>
                </div>
              )}
              {selectedHoliday?.state && (
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Region / State</span>
                  <span className="font-semibold text-foreground">{selectedHoliday.state}</span>
                </div>
              )}
              {selectedHoliday?.department && (
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Department</span>
                  <span className="font-semibold text-foreground">{selectedHoliday.department}</span>
                </div>
              )}
            </div>

            <div className="space-y-3 border-b border-border/80 pb-4">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Recurring Every Year</span>
                <Badge variant="outline" className="text-[10px] py-0 px-2">{selectedHoliday?.recurring ? "Yes" : "No"}</Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Applies Company-Wide</span>
                <Badge variant="outline" className="text-[10px] py-0 px-2">{selectedHoliday?.applyToAll ? "Yes" : "Branch Scoped"}</Badge>
              </div>
            </div>

            <div className="space-y-2 border-b border-border/80 pb-4">
              <span className="text-muted-foreground text-[10px] uppercase font-bold">Notes & Special Instructions</span>
              <p className="text-muted-foreground leading-normal italic">{selectedHoliday?.notes || "No special notes configured for this holiday."}</p>
            </div>

            <div className="grid grid-cols-2 gap-4 text-[10px] text-muted-foreground pt-2">
              <div><span>Created By:</span><p className="font-medium text-foreground/80 mt-0.5">{selectedHoliday?.createdBy || "—"}</p></div>
              <div><span>Last Updated:</span><p className="font-medium text-foreground/80 mt-0.5">{selectedHoliday?.updatedDate || "—"}</p></div>
            </div>
          </div>
        </SheetContent>
      </Sheet>

      {/* Add / Edit / Duplicate Modal */}
      <Dialog open={isAddModalOpen} onOpenChange={setIsAddModalOpen}>
        <DialogContent className="max-w-lg border border-border bg-card p-6 shadow-2xl backdrop-blur-xl sm:rounded-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-display text-lg font-semibold tracking-tight text-foreground">
              {modalMode === "add" ? "Add New Holiday" : modalMode === "edit" ? "Edit Holiday Details" : "Duplicate Holiday"}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">Configure parameters to define the operational holiday scope.</DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveHoliday} className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3.5">
              <div className="col-span-2 space-y-1">
                <label className="font-semibold text-muted-foreground">Holiday Name *</label>
                <Input value={formName} onChange={(e) => setFormName(e.target.value)} placeholder="e.g. Independence Day" required className="h-9 text-xs border-border" />
              </div>
              <div className="col-span-2 space-y-1">
                <label className="font-semibold text-muted-foreground">Description</label>
                <Input value={formDescription} onChange={(e) => setFormDescription(e.target.value)} placeholder="Briefly state significance of this day off…" className="h-9 text-xs border-border" />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-muted-foreground">Date *</label>
                <input type="date" value={formDate} onChange={(e) => setFormDate(e.target.value)} required className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs text-foreground outline-none focus:ring-1 focus:ring-ring" />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-muted-foreground">Holiday Type</label>
                <select value={formType} onChange={(e) => setFormType(e.target.value as any)} className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs text-foreground outline-none focus:ring-1 focus:ring-ring">
                  <option value="Public">Public Holiday</option>
                  <option value="Company">Company Holiday</option>
                  <option value="Regional">Regional Holiday</option>
                  <option value="Optional">Optional Holiday</option>
                </select>
              </div>
              <div className="space-y-1 col-span-2">
                <label className="font-semibold text-muted-foreground">Office / Branch Scope</label>
                <Input
                  value={formOffice}
                  onChange={(e) => setFormOffice(e.target.value)}
                  placeholder='All Offices or exact branch name (e.g. "HQ")'
                  list="holiday-branch-options"
                  className="h-9 text-xs border-border"
                />
                <datalist id="holiday-branch-options">
                  <option value="All Offices" />
                  {officeOptions.map((o) => (
                    <option key={o} value={o} />
                  ))}
                </datalist>
                <p className="text-[10px] text-muted-foreground">
                  Use "All Offices" for company-wide holidays, or enter a branch name for Regional/Office-specific holidays.
                </p>
              </div>
              <div className="col-span-2 space-y-2 pt-1">
                <label className="text-xs font-semibold text-muted-foreground block">Calendar Color Theme</label>
                <div className="flex flex-wrap items-center gap-2.5">
                  {PRESET_COLORS.map((c) => {
                    const isSelected = formColor.toLowerCase() === c.value.toLowerCase();
                    return (
                      <button
                        key={c.value}
                        type="button"
                        onClick={() => setFormColor(c.value)}
                        style={{ backgroundColor: c.value }}
                        className={`h-7 w-7 rounded-full transition-all flex items-center justify-center cursor-pointer ${
                          isSelected
                            ? "ring-2 ring-primary ring-offset-2 ring-offset-background scale-110 shadow-sm"
                            : "opacity-80 hover:opacity-100 hover:scale-105 border border-white/10"
                        }`}
                        title={c.label}
                      >
                        {isSelected && <Check className="h-3.5 w-3.5 text-white drop-shadow-sm" />}
                      </button>
                    );
                  })}
                  <label
                    className={`relative flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border transition-all ${
                      !PRESET_COLORS.some((c) => c.value.toLowerCase() === formColor.toLowerCase())
                        ? "ring-2 ring-primary ring-offset-2 ring-offset-background scale-110 border-white/30 shadow-sm"
                        : "border-border/80 bg-muted/40 hover:bg-muted hover:scale-105 text-muted-foreground hover:text-foreground"
                    }`}
                    style={{
                      backgroundColor: !PRESET_COLORS.some((c) => c.value.toLowerCase() === formColor.toLowerCase())
                        ? formColor
                        : undefined,
                    }}
                    title="Choose custom color"
                  >
                    <input
                      type="color"
                      value={formColor}
                      onChange={(e) => setFormColor(e.target.value)}
                      className="sr-only"
                    />
                    {!PRESET_COLORS.some((c) => c.value.toLowerCase() === formColor.toLowerCase()) ? (
                      <Check className="h-3.5 w-3.5 text-white drop-shadow-sm" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" />
                    )}
                  </label>
                </div>
              </div>
              <div className="col-span-2 flex items-center justify-between py-2 bg-muted/10 rounded-xl px-3 border border-border">
                <label className="font-medium text-foreground cursor-pointer" htmlFor="recurring">Recurring Every Year</label>
                <input type="checkbox" id="recurring" checked={formRecurring} onChange={(e) => setFormRecurring(e.target.checked)} className="h-3.5 w-3.5 rounded text-primary focus:ring-primary accent-primary" />
              </div>
              <div className="col-span-2 space-y-1">
                <label className="font-semibold text-muted-foreground">Special Notes</label>
                <textarea value={formNotes} onChange={(e) => setFormNotes(e.target.value)} placeholder="Any operational guidelines…" rows={2} className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs text-foreground outline-none focus:ring-1 focus:ring-ring" />
              </div>
            </div>

            <DialogFooter className="pt-2 border-t border-border gap-2">
              <Button type="button" variant="ghost" onClick={() => setIsAddModalOpen(false)} disabled={savingHoliday} className="h-9 border-border bg-transparent hover:bg-muted text-xs">Cancel</Button>
              <Button type="submit" disabled={savingHoliday} className="h-9 bg-primary text-primary-foreground hover:bg-primary/95 text-xs gap-1.5">
                {savingHoliday && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Save Changes
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Import Modal */}
      <Dialog open={isImportModalOpen} onOpenChange={(o) => { if (!importing) setIsImportModalOpen(o); }}>
        <DialogContent className="max-w-2xl border border-border bg-card p-6 shadow-2xl backdrop-blur-xl sm:rounded-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-display text-lg font-semibold tracking-tight text-foreground">Import Holidays from CSV</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">Bulk upload public, regional, company, or optional holidays using a validated CSV file.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 text-xs">
            <div onDragOver={handleDragOver} onDrop={handleDrop} onClick={() => !importing && fileInputRef.current?.click()} className="border-2 border-dashed border-border/80 rounded-2xl bg-muted/5 p-8 text-center cursor-pointer hover:bg-muted/15 transition-all flex flex-col items-center justify-center space-y-2 group">
              <input type="file" ref={fileInputRef} onChange={handleFileChange} accept=".csv" className="hidden" />
              <div className="h-10 w-10 rounded-xl bg-muted text-muted-foreground/80 grid place-items-center group-hover:scale-105 transition-transform"><FileSpreadsheet className="h-5 w-5 text-emerald-500" /></div>
              <div className="space-y-0.5">
                <span className="font-semibold text-foreground">{importedFile ? importedFile.name : "Drag & drop CSV here"}</span>
                <p className="text-[10px] text-muted-foreground">or click to select a .csv file (required: holiday_name, holiday_date, holiday_type)</p>
              </div>
            </div>
            <div className="flex items-center justify-between px-1">
              <span className="text-[10px] text-muted-foreground">Dates must use YYYY-MM-DD format.</span>
              <a href="#template" onClick={downloadSampleTemplate} className="text-[10px] text-blue-400 hover:underline flex items-center gap-1 font-semibold">
                <Download className="h-2.5 w-2.5" /> Download sample template
              </a>
            </div>
            {importParseError && (
              <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{importParseError}</span>
              </div>
            )}
            {importPreviewData.length > 0 && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  <span>File Data Preview ({importPreviewData.length} rows)</span>
                  <div className="flex items-center gap-2">
                    <span className="text-emerald-400">{validImportRows.length} Valid</span>
                    {duplicateImportRows.length > 0 && <span className="text-amber-400">{duplicateImportRows.length} Duplicates</span>}
                    {invalidImportRows.length > 0 && <span className="text-destructive">{invalidImportRows.length} Invalid</span>}
                  </div>
                </div>
                <div className="max-h-[180px] overflow-y-auto rounded-lg border border-border bg-card/60">
                  <table className="w-full text-left text-[11px] border-collapse">
                    <thead className="bg-muted/20 text-muted-foreground border-b border-border sticky top-0">
                      <tr><th className="px-3 py-1.5">Row</th><th className="px-3 py-1.5">Name</th><th className="px-3 py-1.5">Date</th><th className="px-3 py-1.5">Type</th><th className="px-3 py-1.5">Branch</th><th className="px-3 py-1.5">Validation</th></tr>
                    </thead>
                    <tbody>
                      {importPreviewData.map((row) => (
                        <tr key={row.rowNumber} className={`border-b border-border/60 ${row.status === "error" ? "bg-destructive/5" : row.status === "duplicate" ? "bg-amber-500/5" : "hover:bg-muted/10"}`}>
                          <td className="px-3 py-1.5 font-mono text-muted-foreground">#{row.rowNumber}</td>
                          <td className="px-3 py-1.5 font-medium text-foreground">{row.name}</td>
                          <td className="px-3 py-1.5 font-mono text-muted-foreground">{row.date}</td>
                          <td className="px-3 py-1.5"><span className="text-[9px] px-1.5 py-0.5 rounded bg-muted/60 text-foreground font-semibold">{row.type}</span></td>
                          <td className="px-3 py-1.5 text-muted-foreground">{row.office}</td>
                          <td className="px-3 py-1.5">
                            {row.status === "valid" ? (
                              <span className="text-emerald-400 font-semibold">Valid</span>
                            ) : (
                              <span className={row.status === "duplicate" ? "text-amber-400 font-medium" : "text-destructive font-medium"}>
                                {row.reason}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
            <DialogFooter className="pt-2 border-t border-border gap-2">
              <Button type="button" variant="ghost" disabled={importing} onClick={() => { setIsImportModalOpen(false); setImportedFile(null); setImportPreviewData([]); setImportParseError(null); if (fileInputRef.current) fileInputRef.current.value = ""; }} className="h-9 border-border bg-transparent text-xs">Cancel</Button>
              <Button type="button" onClick={handleConfirmImport} disabled={importing || validImportRows.length === 0} className="h-9 bg-primary text-primary-foreground hover:bg-primary/95 text-xs disabled:opacity-50 gap-1.5">
                {importing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Import {validImportRows.length} Valid Holidays
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <Dialog open={isDeleteConfirmOpen} onOpenChange={(o) => { if (!deletingHoliday) setIsDeleteConfirmOpen(o); }}>
        <DialogContent className="max-w-md border border-border bg-card p-6 shadow-2xl backdrop-blur-xl sm:rounded-2xl">
          <DialogHeader className="flex flex-row items-start gap-4">
            <div className="rounded-full bg-destructive/10 p-2 text-destructive shrink-0 mt-1"><AlertTriangle className="h-5 w-5" /></div>
            <div className="space-y-1">
              <DialogTitle className="font-display text-base font-semibold tracking-tight text-foreground">Delete Holiday Confirmation</DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">Are you sure you want to permanently delete the holiday <span className="font-bold text-foreground">"{holidayToDelete?.name}"</span>?</DialogDescription>
            </div>
          </DialogHeader>
          <p className="text-xs text-muted-foreground leading-normal px-1">This action will remove the holiday from calendar schedules and operation timesheets.</p>
          <DialogFooter className="pt-2 border-t border-border gap-2">
            <Button type="button" variant="ghost" disabled={deletingHoliday} onClick={() => setIsDeleteConfirmOpen(false)} className="h-9 border-border bg-transparent text-xs">Cancel</Button>
            <Button type="button" disabled={deletingHoliday} onClick={confirmDeleteHoliday} className="h-9 bg-destructive text-destructive-foreground hover:bg-destructive/90 text-xs gap-1.5">
              {deletingHoliday && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Delete Holiday
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
