import { statusBadgeClass } from "@/lib/status-styles";
import { useState, useEffect, useRef, useCallback, useMemo, useContext } from "react";
import axios from "axios";
import { QueryClientContext, useQuery } from "@tanstack/react-query";
import {
  AlertCircle, Briefcase, CalendarDays, Camera, CheckCircle2,
  ChevronDown, ChevronRight, Clock, Coffee, Download,
  Fingerprint, HelpCircle, History, Laptop, LogIn, LogOut,
  MapPin, MessageSquare, Monitor, Play, RefreshCw, Send,
  ShieldCheck, Timer, BarChart3, Wifi, X, Zap,
  CameraOff, Video, User, ScanFace, ShieldAlert, Upload,
} from "lucide-react";
import { toast as sonnerToast } from "sonner";
import { useAurix } from "@/lib/aurix-store";
import { isCompanyRole, isSuperAdmin, normalizeRole } from "@/lib/roles";
import { getQueryClient } from "@/lib/query-client";
import { generateIdempotencyKey } from "@/features/payroll/utils/idempotency";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { GlassCard, StatCard } from "@/components/hrms/Shared";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  attendanceApi,
  TimelineEventItem,
  AttendanceHistoryItem,
  HolidayRecord,
  AttendancePunchResult,
  FaceAttendanceStatus,
  AttendanceTodayResponse,
  extractErrorCode,
  extractFaceApiError,
  formatTimeInOrganizationTz,
  isValidTimeZone,
  resolveOrganizationTimezone,
} from "@/services/attendance";
import { ConfirmAlertDialog } from "@/components/ui/confirm-alert-dialog";
import {
  formatHHmmTo12h,
  getCurrentYearMonthDayInTz,
  parseHHmm,
} from "@/lib/datetime";
import { FaceAttendanceDialog, type FaceAttendanceMode } from "../components/FaceAttendanceDialog";

const CAMERA_INIT_TIMEOUT_MS = 15_000;

// ── Attendance State Machine Types ─────────────────────────────
type AttendanceState =
  | "LOADING"
  | "STATUS_UNAVAILABLE"
  | "NOT_ELIGIBLE"
  | "NOT_CHECKED_IN"
  | "VERIFYING"
  | "CHECKED_IN"
  | "ON_BREAK"
  | "CHECKED_OUT";

type FaceEnrollmentState = "ENROLLED" | "NOT_ENROLLED" | "STATUS_UNAVAILABLE";

// ── Geolocation Helper with Accuracy ────────────────────────────
function getCoordinates(): Promise<{ lat: number; lng: number; accuracy?: number } | null> {
  return new Promise((resolve) => {
    if (typeof navigator !== "undefined" && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) =>
          resolve({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
          }),
        () => resolve(null),
        { timeout: 7000, enableHighAccuracy: true }
      );
    } else {
      resolve(null);
    }
  });
}

// ── Utilities ─────────────────────────────────────────────────
function fmtHM(sec: number) {
  if (sec <= 0) return "0h 00m";
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return `${h}h ${m.toString().padStart(2, "0")}m`;
}

function nowDateStr(organizationTimezone?: string) {
  const tz = resolveOrganizationTimezone(organizationTimezone);
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: tz,
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(new Date());
}

// ── Section Header ─────────────────────────────────────────────
function SectionHeader({
  title,
  subtitle,
  icon: Icon,
}: {
  title: string;
  subtitle?: string;
  icon?: any;
}) {
  return (
    <div className="mb-4 flex items-center gap-3">
      {Icon && (
        <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
          <Icon className="h-4 w-4" />
        </div>
      )}
      <div>
        <h2 className="font-display text-base font-semibold tracking-tight">{title}</h2>
        {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
      </div>
    </div>
  );
}

// ── Digital Timer Display ──────────────────────────────────────
function DigitalTimer({ seconds, running }: { seconds: number; running: boolean }) {
  const h = Math.floor(seconds / 3600).toString().padStart(2, "0");
  const m = Math.floor((seconds % 3600) / 60).toString().padStart(2, "0");
  const s = (seconds % 60).toString().padStart(2, "0");
  return (
    <div className="relative flex items-center justify-center">
      <div
        className={`absolute inset-0 rounded-full blur-3xl opacity-20 transition-opacity ${running ? "opacity-30" : "opacity-10"}`}
        style={{ background: "var(--gradient-brand)" }}
      />
      <div className="relative font-mono text-5xl sm:text-7xl font-bold tracking-widest tabular-nums">
        <span className="text-foreground">{h}</span>
        <span className={`text-muted-foreground ${running ? "animate-pulse" : ""}`}>:</span>
        <span className="text-foreground">{m}</span>
        <span className={`text-muted-foreground ${running ? "animate-pulse" : ""}`}>:</span>
        <span style={{ background: "var(--gradient-brand)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>
          {s}
        </span>
      </div>
    </div>
  );
}

// ── Timeline Item ─────────────────────────────────────────────
function TimelineItem({ event, isLast }: { event: TimelineEventItem; isLast: boolean }) {
  const iconMap: Record<string, any> = {
    checkin: LogIn,
    checkout: LogOut,
    break_start: Coffee,
    break_end: Play,
  };
  const Icon = iconMap[event.type] || Clock;
  const color =
    event.type === "checkin"
      ? "bg-primary/10 text-primary"
      : event.type === "checkout"
      ? "bg-destructive/10 text-destructive"
      : "bg-muted text-muted-foreground";

  return (
    <div className="flex gap-3">
      <div className="flex flex-col items-center">
        <div className={`grid h-8 w-8 shrink-0 place-items-center rounded-full ${color}`}>
          <Icon className="h-3.5 w-3.5" />
        </div>
        {!isLast && <div className="mt-1 w-px flex-1 bg-border" />}
      </div>
      <div className="pb-4">
        <div className="text-sm font-medium">{event.label}</div>
        <div className="text-xs text-muted-foreground">{event.time}</div>
      </div>
    </div>
  );
}

// ── Calendar Widget ────────────────────────────────────────────
interface CalendarDayStatus {
  date: string;
  status: "present" | "absent" | "late" | "leave" | "holiday" | "weekend" | "halfday" | "today" | "future" | "not_scheduled";
  shiftName?: string;
  isOff?: boolean;
  holidayName?: string;
}

function MiniCalendar({
  history,
  todayAttendance,
  holidays,
  shiftSchedule,
  organizationTimezone,
}: {
  history: AttendanceHistoryItem[];
  todayAttendance: AttendanceTodayResponse | null;
  holidays: HolidayRecord[];
  shiftSchedule?: { workingDays: string[] } | null;
  organizationTimezone: string;
}) {
  const tzParts = getCurrentYearMonthDayInTz(organizationTimezone);
  const year = tzParts.year;
  const month = tzParts.monthIndex;
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const firstDay = new Date(Date.UTC(year, month, 1)).getUTCDay();

  // Create lookup maps
  const historyMap = new Map<string, AttendanceHistoryItem>();
  history.forEach((h) => {
    if (h.date) historyMap.set(h.date, h);
  });

  const holidayMap = new Map<string, HolidayRecord>();
  holidays.forEach((h) => {
    if (h.date) holidayMap.set(h.date, h);
  });

  const workingDaysSet = new Set(
    shiftSchedule?.workingDays?.map((d) => d.toLowerCase().slice(0, 3)) || [
      "mon",
      "tue",
      "wed",
      "thu",
      "fri",
    ]
  );

  const statuses: Record<number, CalendarDayStatus> = {};
  const todayDate = tzParts.day;

  for (let d = 1; d <= daysInMonth; d++) {
    const dayDate = new Date(Date.UTC(year, month, d));
    const dayName = new Intl.DateTimeFormat("en-US", {
      timeZone: "UTC",
      weekday: "short",
    })
      .format(dayDate)
      .toLowerCase();
    const dateStr = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const isWorkingDay = workingDaysSet.has(dayName);

    const holiday = holidayMap.get(dateStr);
    const record = historyMap.get(dateStr);

    if (d === todayDate) {
      statuses[d] = { date: dateStr, status: "today", shiftName: todayAttendance?.shift?.shift_name };
    } else if (d > todayDate) {
      statuses[d] = { date: dateStr, status: "future" };
    } else if (holiday) {
      statuses[d] = { date: dateStr, status: "holiday", holidayName: holiday.name };
    } else if (!isWorkingDay) {
      statuses[d] = { date: dateStr, status: "weekend" };
    } else if (record) {
      statuses[d] = {
        date: dateStr,
        status: record.status === "Late" ? "late" : record.status === "Absent" ? "absent" : "present",
        shiftName: record.shiftName,
      };
    } else {
      // No record on a working day - could be absent or not yet processed
      statuses[d] = { date: dateStr, status: "not_scheduled" };
    }
  }

  const COLOR: Record<string, string> = {
    present: "bg-primary/10 text-primary font-medium",
    absent: "bg-destructive/10 text-destructive",
    late: "bg-muted text-foreground font-medium",
    leave: "bg-muted text-muted-foreground",
    holiday: "bg-primary/15 text-primary",
    weekend: "text-muted-foreground/50",
    halfday: "bg-muted text-foreground",
    today: "ring-2 ring-primary bg-primary/15 text-primary font-bold",
    future: "text-muted-foreground/40",
    not_scheduled: "bg-muted/30 text-muted-foreground/50",
  };

  const days = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
  const cells: (number | null)[] = Array(firstDay).fill(null);
  for (let i = 1; i <= daysInMonth; i++) cells.push(i);

  const monthHeading = new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  }).format(new Date(Date.UTC(year, month, 1)));

  return (
    <div>
      <div className="mb-3 text-center text-sm font-semibold">
        {monthHeading}
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {days.map((d) => (
          <div key={d} className="py-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            {d}
          </div>
        ))}
        {cells.map((day, i) => {
          if (!day) return <div key={`e-${i}`} />;
          const dayStatus = statuses[day] ?? { status: "future" };
          const s = dayStatus.status;
          return (
            <div
              key={day}
              className={`flex h-7 w-7 mx-auto items-center justify-center rounded-full text-xs transition-colors cursor-default ${COLOR[s] ?? ""}`}
              title={dayStatus.holidayName || dayStatus.shiftName || ""}
            >
              {day}
            </div>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap gap-2 justify-center">
        {[
          { color: "bg-primary", label: "Present" },
          { color: "bg-muted-foreground", label: "Late" },
          { color: "bg-destructive", label: "Absent" },
          { color: "bg-muted-foreground/50", label: "Weekend / Off" },
          { color: "bg-primary/15", label: "Holiday" },
          { color: "bg-muted/30", label: "Not Scheduled" },
        ].map((item) => (
          <div key={item.label} className="flex items-center gap-1">
            <span className={`h-2 w-2 rounded-full ${item.color}`} />
            <span className="text-[10px] text-muted-foreground">{item.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Attendance Action Button ───────────────────────────────────
function AttendBtn({
  label,
  icon: Icon,
  onClick,
  disabled,
  variant,
  loading,
}: {
  label: string;
  icon: any;
  onClick: () => void;
  disabled?: boolean;
  variant: "primary" | "success" | "warning" | "danger";
  loading?: boolean;
}) {
  const cls = {
    primary: "bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm",
    success: "bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm",
    warning: "bg-muted text-foreground hover:bg-muted/80 border border-border shadow-sm",
    danger: "bg-destructive text-destructive-foreground hover:bg-destructive/90 shadow-sm",
  }[variant];

  return (
    <button
      onClick={onClick}
      disabled={disabled || loading}
      className={`group flex flex-col items-center justify-center gap-1.5 rounded-xl px-4 py-3 text-xs font-semibold transition-all duration-200 disabled:cursor-not-allowed disabled:opacity-40 ${cls}`}
    >
      {loading ? <RefreshCw className="h-5 w-5 animate-spin" /> : <Icon className="h-5 w-5" />}
      <span>{label}</span>
    </button>
);
}
 
// ── Helper Functions ─────────────────────────────────────────
function parseShiftTimeToMinutes(timeStr?: string | null): number | null {
  if (!timeStr || typeof timeStr !== "string") return null;
  const trimmed = timeStr.trim();
  if (!trimmed) return null;

  const ampmMatch = trimmed.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)$/i);
  if (ampmMatch) {
    let h = parseInt(ampmMatch[1], 10);
    const m = parseInt(ampmMatch[2], 10);
    const period = ampmMatch[3].toUpperCase();
    if (h < 1 || h > 12 || m < 0 || m > 59) return null;
    if (period === "PM" && h < 12) h += 12;
    if (period === "AM" && h === 12) h = 0;
    return h * 60 + m;
  }

  const hhmm = parseHHmm(trimmed);
  if (hhmm) {
    return hhmm.h * 60 + hhmm.m;
  }
  return null;
}

function computeExpectedShiftHours(shift?: {
  start_time?: string | null;
  end_time?: string | null;
  is_overnight?: boolean;
  break_duration_mins?: number | null;
} | null): number | null {
  if (!shift) return null;
  const startMin = parseShiftTimeToMinutes(shift.start_time);
  const endMin = parseShiftTimeToMinutes(shift.end_time);
  if (startMin === null || endMin === null) return null;

  const overnight = Boolean(shift.is_overnight) || endMin <= startMin;
  const spanMinutes = endMin - startMin + (overnight ? 1440 : 0);
  const breakMins = typeof shift.break_duration_mins === "number" ? shift.break_duration_mins : 0;
  const netMinutes = Math.max(0, spanMinutes - breakMins);
  return Math.round((netMinutes / 60) * 10) / 10;
}

function formatEmployeeCodeBadge(rawCode?: string | null): string {
  if (!rawCode) return "";
  const trimmed = String(rawCode).trim();
  if (!trimmed) return "";
  return /^EMP[-_]?/i.test(trimmed) ? trimmed : `EMP-${trimmed}`;
}

// ── Main Page ─────────────────────────────────────────────────
function CheckInPage() {
  const ws = useAurix();
  const user = ws.user;
  const currentRole = normalizeRole(user?.role);
  const isSuperAdminUser = isSuperAdmin(currentRole);
  const userFlags = (user ?? {}) as unknown as Record<string, unknown>;
  const explicitlyIneligible =
    userFlags.attendanceEligible === false ||
    userFlags.attendance_eligible === false ||
    userFlags.isEligibleForAttendance === false ||
    userFlags.is_eligible_for_attendance === false;
  const isAuthorizedCompanyUser = Boolean(
    user &&
      currentRole &&
      !isSuperAdminUser &&
      isCompanyRole(currentRole) &&
      !explicitlyIneligible
  );
  const isAuthorizedCompanyUserRef = useRef(isAuthorizedCompanyUser);
  isAuthorizedCompanyUserRef.current = isAuthorizedCompanyUser;

  const contextQueryClient = useContext(QueryClientContext);
  const queryClient = contextQueryClient ?? getQueryClient();

  // ── Attendance State Machine ─────────────────────────────────
  const [attendanceState, setAttendanceState] = useState<AttendanceState>(
    isAuthorizedCompanyUser ? "LOADING" : isSuperAdminUser ? "NOT_ELIGIBLE" : "STATUS_UNAVAILABLE"
  );
  const [faceEnrollmentState, setFaceEnrollmentState] = useState<FaceEnrollmentState>("STATUS_UNAVAILABLE");
  const [loading, setLoading] = useState<string | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; type: "success" | "error" | "info" } | null>(null);
  const [noteEmp, setNoteEmp] = useState("");
  const [notesOpen, setNotesOpen] = useState(false);

  // ── Timer State ──────────────────────────────────────────────
  const [timerState, setTimerState] = useState<{
    workSec: number;
    breakSec: number;
    baseBreakSec: number;
    activeSec: number;
    checkInTime: Date | null;
    checkOutTime: Date | null;
    breakStartTime: Date | null;
  }>({
    workSec: 0,
    breakSec: 0,
    baseBreakSec: 0,
    activeSec: 0,
    checkInTime: null,
    checkOutTime: null,
    breakStartTime: null,
  });

  // ── Backend Data ─────────────────────────────────────────────
  const [timeline, setTimeline] = useState<TimelineEventItem[]>([]);
  const [historyList, setHistoryList] = useState<AttendanceHistoryItem[]>([]);
  const [faceAttendanceStatus, setFaceAttendanceStatus] = useState<FaceAttendanceStatus | null>(null);
  const [todayAttendance, setTodayAttendance] = useState<AttendanceTodayResponse | null>(null);
  const [holidays, setHolidays] = useState<HolidayRecord[]>([]);
  const [employeeDetails, setEmployeeDetails] = useState<{
    id: string;
    employee_id: string;
    full_name: string;
    department?: string | null;
    designation?: string | null;
  } | null>(null);

  const organizationTimezone = useMemo(
    () =>
      resolveOrganizationTimezone(
        todayAttendance?.timezone,
        faceAttendanceStatus?.timezone,
        ws.company?.timezone
      ),
    [todayAttendance?.timezone, faceAttendanceStatus?.timezone, ws.company?.timezone]
  );

  // ── Face Attendance Dialog State ─────────────────────────────
  const [faceModalOpen, setFaceModalOpen] = useState(false);
  const [faceModalMode, setFaceModalMode] = useState<FaceAttendanceMode>("check-in");

  // ── Face Enrollment & Biometric Registration Modal State ─────
  const [enrolledAt, setEnrolledAt] = useState<string | null>(null);
  const [showEnrollModal, setShowEnrollModal] = useState(false);
  const [showReEnrollConfirm, setShowReEnrollConfirm] = useState(false);
  const [pendingEnrollBase64, setPendingEnrollBase64] = useState<string | null>(null);
  const [isEnrolling, setIsEnrolling] = useState(false);
  const [enrollError, setEnrollError] = useState<string | null>(null);

  // Modal Camera Refs & State for Face Registration
  const [modalCameraActive, setModalCameraActive] = useState(false);
  const [isCameraStarting, setIsCameraStarting] = useState(false);
  const [modalCameraError, setModalCameraError] = useState<string | null>(null);
  const [uploadedPhotoBase64, setUploadedPhotoBase64] = useState<string | null>(null);
  const cameraGenerationRef = useRef(0);
  const modalVideoRef = useRef<HTMLVideoElement | null>(null);
  const modalStreamRef = useRef<MediaStream | null>(null);
  const modalInitTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const enrollAbortControllerRef = useRef<AbortController | null>(null);
  const enrollSubmittingRef = useRef(false);
  const enrollIdempotencyKeyRef = useRef<string | null>(null);
  const enrollSignatureRef = useRef<string | null>(null);
  const enrollUncertainOutcomeRef = useRef(false);
  const forceNextRefreshRef = useRef(false);
  const isMountedRef = useRef(true);
  const isEnrollModalOpenRef = useRef(showEnrollModal);
  isEnrollModalOpenRef.current = showEnrollModal;
  const uploadedPhotoBase64Ref = useRef(uploadedPhotoBase64);
  uploadedPhotoBase64Ref.current = uploadedPhotoBase64;
  const isEnrollingRef = useRef(isEnrolling);
  isEnrollingRef.current = isEnrolling;
  const showReEnrollConfirmRef = useRef(showReEnrollConfirm);
  showReEnrollConfirmRef.current = showReEnrollConfirm;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
    };
  }, []);

  // ── Toast Helper ─────────────────────────────────────────────
  const showToast = useCallback((msg: string, type: "success" | "error" | "info" = "success") => {
    setToast({ msg, type });
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => {
      if (isMountedRef.current) setToast(null);
    }, 4000);
  }, []);

  // Modal camera handlers for registration (generation-guarded against stale resolutions)
  const stopModalCamera = useCallback(() => {
    cameraGenerationRef.current += 1;

    if (modalInitTimeoutRef.current) {
      clearTimeout(modalInitTimeoutRef.current);
      modalInitTimeoutRef.current = null;
    }
    if (enrollAbortControllerRef.current) {
      enrollAbortControllerRef.current.abort();
      enrollAbortControllerRef.current = null;
    }
    if (modalStreamRef.current) {
      modalStreamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      });
      modalStreamRef.current = null;
    }
    if (modalVideoRef.current) {
      const attached = modalVideoRef.current.srcObject as MediaStream | null;
      if (attached && typeof attached.getTracks === "function") {
        attached.getTracks().forEach((track) => {
          try {
            track.stop();
          } catch {
            // Ignore duplicate stop errors
          }
        });
      }
      modalVideoRef.current.srcObject = null;
    }
    if (isMountedRef.current) {
      setModalCameraActive(false);
      setIsCameraStarting(false);
    }
  }, []);

  const startModalCamera = useCallback(async () => {
    if (!isAuthorizedCompanyUserRef.current || !isEnrollModalOpenRef.current || !isMountedRef.current) {
      return;
    }

    stopModalCamera();
    const generation = ++cameraGenerationRef.current;

    setModalCameraError(null);
    setIsCameraStarting(true);
    setUploadedPhotoBase64(null);

    const requestWithTimeout = (constraints: MediaStreamConstraints) =>
      new Promise<MediaStream>((resolve, reject) => {
        let settled = false;
        modalInitTimeoutRef.current = setTimeout(() => {
          if (settled) return;
          settled = true;
          modalInitTimeoutRef.current = null;
          const timeoutErr = new Error(
            "Camera initialization timed out. Please verify camera permissions and device availability."
          );
          timeoutErr.name = "CameraInitTimeoutError";
          reject(timeoutErr);
        }, CAMERA_INIT_TIMEOUT_MS);

        navigator.mediaDevices
          .getUserMedia(constraints)
          .then((s) => {
            if (modalInitTimeoutRef.current) {
              clearTimeout(modalInitTimeoutRef.current);
              modalInitTimeoutRef.current = null;
            }
            if (settled) {
              s.getTracks().forEach((track) => {
                try {
                  track.stop();
                } catch {
                  // Ignore track stop errors
                }
              });
              return;
            }
            settled = true;
            resolve(s);
          })
          .catch((e) => {
            if (modalInitTimeoutRef.current) {
              clearTimeout(modalInitTimeoutRef.current);
              modalInitTimeoutRef.current = null;
            }
            if (settled) return;
            settled = true;
            reject(e);
          });
      });

    try {
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        throw new Error("Webcam access is not supported in this browser or requires a secure HTTPS connection.");
      }

      let stream: MediaStream;
      try {
        stream = await requestWithTimeout({
          video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" },
          audio: false,
        });
      } catch (primaryErr: any) {
        // Do NOT open fallback camera streams after cancellation, permission denial, or timeout
        if (
          !isMountedRef.current ||
          !isEnrollModalOpenRef.current ||
          generation !== cameraGenerationRef.current
        ) {
          return;
        }
        if (
          primaryErr?.name === "NotAllowedError" ||
          primaryErr?.name === "PermissionDeniedError" ||
          primaryErr?.name === "CameraInitTimeoutError"
        ) {
          throw primaryErr;
        }
        stream = await requestWithTimeout({
          video: true,
          audio: false,
        });
      }

      if (
        !isMountedRef.current ||
        !isEnrollModalOpenRef.current ||
        generation !== cameraGenerationRef.current
      ) {
        stream.getTracks().forEach((track) => {
          try {
            track.stop();
          } catch {
            // Ignore track stop errors
          }
        });
        return;
      }

      modalStreamRef.current = stream;
      if (modalVideoRef.current) {
        modalVideoRef.current.srcObject = stream;
        try {
          await modalVideoRef.current.play();
        } catch {
          // Ignore autoplay restriction errors if any
        }

        if (
          !isMountedRef.current ||
          !isEnrollModalOpenRef.current ||
          generation !== cameraGenerationRef.current
        ) {
          stream.getTracks().forEach((track) => {
            try {
              track.stop();
            } catch {
              // Ignore track stop errors
            }
          });
          if (modalVideoRef.current && modalVideoRef.current.srcObject === stream) {
            modalVideoRef.current.srcObject = null;
          }
          if (modalStreamRef.current === stream) {
            modalStreamRef.current = null;
          }
          return;
        }
      }
      setModalCameraActive(true);
      setModalCameraError(null);
    } catch (err: any) {
      if (!isMountedRef.current || generation !== cameraGenerationRef.current) {
        return;
      }
      stopModalCamera();
      console.warn("Modal camera could not be started:", err);
      let errMsg = "Could not access camera. Please allow camera permissions.";
      if (err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError") {
        errMsg = "Camera permission was denied. Please allow camera access in your browser settings (look for the lock/camera icon in your address bar), then click Enable Webcam.";
      } else if (err?.name === "NotFoundError" || err?.name === "DevicesNotFoundError") {
        errMsg = "No camera found on your device. You can upload a face photo instead.";
      } else if (err?.name === "NotReadableError" || err?.name === "TrackStartError") {
        errMsg = "Camera is currently used by another program or browser tab. Please close other camera apps and retry.";
      } else if (err?.message) {
        errMsg = err.message;
      }
      setModalCameraError(errMsg);
      setModalCameraActive(false);
    } finally {
      if (modalInitTimeoutRef.current && generation === cameraGenerationRef.current) {
        clearTimeout(modalInitTimeoutRef.current);
        modalInitTimeoutRef.current = null;
      }
      if (isMountedRef.current && generation === cameraGenerationRef.current) {
        setIsCameraStarting(false);
      }
    }
  }, [stopModalCamera]);

  // Callback ref so stream binds immediately when <video> mounts
  const setModalVideoRef = useCallback((node: HTMLVideoElement | null) => {
    modalVideoRef.current = node;
    if (node && modalStreamRef.current && isEnrollModalOpenRef.current) {
      node.srcObject = modalStreamRef.current;
      node.play().catch(() => {});
    }
  }, []);

  // Auto-start camera when modal opens, and cleanly stop when closed
  useEffect(() => {
    if (showEnrollModal && isAuthorizedCompanyUser) {
      setEnrollError(null);
      setUploadedPhotoBase64(null);
      void startModalCamera();
    } else {
      stopModalCamera();
      enrollUncertainOutcomeRef.current = false;
      enrollIdempotencyKeyRef.current = null;
      enrollSignatureRef.current = null;
      setUploadedPhotoBase64(null);
      setEnrollError(null);
    }
  }, [showEnrollModal, isAuthorizedCompanyUser, startModalCamera, stopModalCamera]);

  // Handle photo upload fallback
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setEnrollError("Please select a valid image file (JPEG, PNG, WEBP).");
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setEnrollError("Image file size should be less than 8MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      if (result) {
        setUploadedPhotoBase64(result);
        stopModalCamera();
        setEnrollError(null);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  // High-quality Base64 capture from modal registration video
  const captureModalBase64 = useCallback((): string | null => {
    const video = modalVideoRef.current;
    if (!video || !video.videoWidth) return null;
    try {
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth || 640;
      canvas.height = video.videoHeight || 480;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/jpeg", 0.95);
    } catch {
      return null;
    }
  }, []);

  // Registration modal unmount, visibility, navigation, and session expiration cleanup
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden) {
        stopModalCamera();
      } else if (
        isEnrollModalOpenRef.current &&
        isAuthorizedCompanyUserRef.current &&
        !uploadedPhotoBase64Ref.current &&
        !isEnrollingRef.current &&
        !showReEnrollConfirmRef.current
      ) {
        void startModalCamera();
      }
    };
    const handleNavigationOrUnload = () => {
      stopModalCamera();
    };
    const handleSessionExpiredEvent = () => {
      stopModalCamera();
      setShowEnrollModal(false);
      setFaceModalOpen(false);
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("popstate", handleNavigationOrUnload);
    window.addEventListener("pagehide", handleNavigationOrUnload);
    window.addEventListener("ofc360:session-expired", handleSessionExpiredEvent);

    return () => {
      stopModalCamera();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("popstate", handleNavigationOrUnload);
      window.removeEventListener("pagehide", handleNavigationOrUnload);
      window.removeEventListener("ofc360:session-expired", handleSessionExpiredEvent);
    };
  }, [stopModalCamera, startModalCamera]);

  // Immediately close camera & dialogs if authentication is lost / user becomes unauthorized
  useEffect(() => {
    if (!isAuthorizedCompanyUser) {
      stopModalCamera();
      setShowEnrollModal(false);
      setFaceModalOpen(false);
    }
  }, [isAuthorizedCompanyUser, stopModalCamera]);

  // ── Derived values from timer state ──────────────────────────
  const { workSec, breakSec, activeSec, checkInTime, checkOutTime } = timerState;

  // ── Live Working Clock Ticker (timestamp-based, no drift) ────
  useEffect(() => {
    if (attendanceState !== "CHECKED_IN" && attendanceState !== "ON_BREAK") return;

    const tick = () => {
      setTimerState((prev) => {
        const now = Date.now();
        let work = 0;
        let active = 0;
        let brk = prev.baseBreakSec;

        if (prev.checkInTime) {
          const elapsed = Math.max(0, Math.floor((now - prev.checkInTime.getTime()) / 1000));
          work = elapsed;

          if (attendanceState === "CHECKED_IN") {
            active = Math.max(0, elapsed - prev.baseBreakSec);
          } else if (attendanceState === "ON_BREAK" && prev.breakStartTime) {
            const breakElapsed = Math.max(0, Math.floor((now - prev.breakStartTime.getTime()) / 1000));
            brk = prev.baseBreakSec + breakElapsed;
            active = Math.max(0, elapsed - brk);
          }
        }

        return { ...prev, workSec: work, breakSec: brk, activeSec: active };
      });
    };

    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [attendanceState]);

  // ── Consolidated Attendance Query (Single GET /face/me per refresh cycle) ──
  const attendanceQueryKey = useMemo(
    () => ["attendance", "checkin-state", user?.id ?? "anonymous"] as const,
    [user?.id]
  );

  const fetchCheckInBundle = useCallback(
    async ({ signal }: { signal?: AbortSignal }) => {
      if (!isAuthorizedCompanyUserRef.current) {
        return null;
      }

      const validCompanyTz = isValidTimeZone(ws.company?.timezone)
        ? ws.company?.timezone
        : undefined;
      const orgTzHint = resolveOrganizationTimezone(validCompanyTz);
      const currentYear = getCurrentYearMonthDayInTz(orgTzHint).year;
      const forceRefresh = forceNextRefreshRef.current;
      forceNextRefreshRef.current = false;

      const [consolidatedRes, historyRes, holidaysRes, empRes] = await Promise.allSettled([
        attendanceApi.getConsolidatedFaceAttendanceState({
          timeZone: validCompanyTz,
          signal,
          forceRefresh,
        }),
        attendanceApi.getMyAttendanceHistory(1, 20, { timeZone: validCompanyTz, signal }),
        attendanceApi.getHolidays({ year: currentYear }),
        attendanceApi.resolveCurrentEmployee(),
      ]);

      return {
        consolidatedRes,
        historyRes,
        holidaysRes,
        empRes,
      };
    },
    [ws.company?.timezone]
  );

  const {
    data: bundleData,
    isLoading: isQueryLoading,
    refetch: refetchAttendanceBundle,
  } = useQuery(
    {
      queryKey: attendanceQueryKey,
      queryFn: ({ signal }) => fetchCheckInBundle({ signal }),
      enabled: isAuthorizedCompanyUser,
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      refetchInterval: false,
      retry: false,
    },
    queryClient
  );

  // Sync query bundle into component state using pure backend values (no client lateness calc)
  useEffect(() => {
    if (!isAuthorizedCompanyUser) {
      setAttendanceState(isSuperAdminUser ? "NOT_ELIGIBLE" : "STATUS_UNAVAILABLE");
      setFaceEnrollmentState("STATUS_UNAVAILABLE");
      return;
    }

    if (isQueryLoading && !bundleData) {
      setAttendanceState("LOADING");
      return;
    }

    if (!bundleData) return;

    const { consolidatedRes, historyRes, holidaysRes, empRes } = bundleData;

    const resolvedEmp =
      empRes.status === "fulfilled" && empRes.value ? empRes.value : null;

    if (resolvedEmp) {
      setEmployeeDetails(resolvedEmp);
    }

    if (holidaysRes.status === "fulfilled" && Array.isArray(holidaysRes.value)) {
      setHolidays(holidaysRes.value);
    }

    if (consolidatedRes.status === "rejected") {
      if (historyRes.status === "fulfilled" && historyRes.value?.items) {
        setHistoryList(historyRes.value.items);
      }
      const err = consolidatedRes.reason;
      if (axios.isCancel(err) || err?.name === "AbortError") {
        return;
      }
      const errCode = extractErrorCode(err);
      const httpStatus = err?.response?.status ?? err?.status;
      const errMsg = extractFaceApiError(err);

      if (
        errCode === "EMPLOYEE_NOT_FOUND" ||
        errCode === "EMPLOYEE_INELIGIBLE" ||
        httpStatus === 403
      ) {
        setApiError(errMsg);
        setAttendanceState("NOT_ELIGIBLE");
        setFaceEnrollmentState("STATUS_UNAVAILABLE");
        return;
      }

      if (httpStatus === 401) {
        stopModalCamera();
        setShowEnrollModal(false);
        setFaceModalOpen(false);
      }

      setApiError(errMsg);
      setAttendanceState("STATUS_UNAVAILABLE");
      setFaceEnrollmentState("STATUS_UNAVAILABLE");
      return;
    }

    const consolidated = consolidatedRes.value;
    const fs = consolidated.faceAttendanceStatus;
    const todayData = consolidated.todayAttendance;

    // Validate personal attendance eligibility for non-employee org roles
    const hasBackendEmployeeIdentity = Boolean(
      resolvedEmp ||
        todayData.employee ||
        fs.raw?.employee_id ||
        fs.raw?.employeeId
    );
    if (currentRole && currentRole !== "employee" && !hasBackendEmployeeIdentity) {
      setApiError("Your account is not associated with an eligible employee profile for personal attendance.");
      setAttendanceState("NOT_ELIGIBLE");
      setFaceEnrollmentState("STATUS_UNAVAILABLE");
      return;
    }

    if (!resolvedEmp && todayData.employee) {
      setEmployeeDetails({
        id: todayData.employee.id,
        employee_id: todayData.employee.employee_id,
        full_name: todayData.employee.full_name,
        department: todayData.employee.department,
        designation: todayData.employee.designation,
      });
    }

    setApiError(null);
    setFaceAttendanceStatus(fs);
    if (fs.errorCode === "STATUS_UNAVAILABLE") {
      setFaceEnrollmentState("STATUS_UNAVAILABLE");
    } else if (fs.faceRegistered === true) {
      setFaceEnrollmentState("ENROLLED");
      setEnrolledAt(fs.enrolled_at || null);
    } else if (fs.faceRegistered === false) {
      setFaceEnrollmentState("NOT_ENROLLED");
    } else {
      setFaceEnrollmentState("STATUS_UNAVAILABLE");
    }

    setTodayAttendance(todayData);
    setTimeline(consolidated.timeline);

    if (historyRes.status === "fulfilled" && historyRes.value?.items) {
      const effectiveTz = resolveOrganizationTimezone(
        todayData.timezone,
        fs.timezone,
        ws.company?.timezone
      );
      setHistoryList(
        historyRes.value.items.map((item) => {
          const itemTz = item.timezone || effectiveTz;
          return {
            ...item,
            checkInTime: item.rawCheckInTime
              ? formatTimeInOrganizationTz(item.rawCheckInTime, itemTz)
              : item.checkInTime,
            checkOutTime: item.rawCheckOutTime
              ? formatTimeInOrganizationTz(item.rawCheckOutTime, itemTz)
              : item.checkOutTime,
          };
        })
      );
    }

    // Derive attendance state directly from backend response
    let derivedState: AttendanceState = "NOT_CHECKED_IN";
    if (todayData.checked_out) {
      derivedState = "CHECKED_OUT";
    } else if (todayData.is_on_break) {
      derivedState = "ON_BREAK";
    } else if (todayData.checked_in) {
      derivedState = "CHECKED_IN";
    }
    setAttendanceState(derivedState);

    // Initialize timer state from backend timestamps
    let checkInTs: Date | null = null;
    let checkOutTs: Date | null = null;
    let breakStartTs: Date | null = null;
    let totalBreakSec = 0;

    if (todayData.check_in_time) {
      const d = new Date(todayData.check_in_time);
      if (!isNaN(d.getTime())) checkInTs = d;
    }

    if (todayData.check_out_time) {
      const d = new Date(todayData.check_out_time);
      if (!isNaN(d.getTime())) checkOutTs = d;
    }

    if (todayData.current_break?.break_start) {
      const d = new Date(todayData.current_break.break_start);
      if (!isNaN(d.getTime())) breakStartTs = d;
    }

    if (todayData.total_break_minutes) {
      totalBreakSec = todayData.total_break_minutes * 60;
    } else if (todayData.break_duration_hours) {
      totalBreakSec = Math.round(todayData.break_duration_hours * 3600);
    }

    const now = Date.now();
    let work = 0;
    let active = 0;
    let currentBreakTotalSec = totalBreakSec;

    if (checkInTs) {
      const elapsed = Math.max(0, Math.floor((now - checkInTs.getTime()) / 1000));
      work = elapsed;

      if (derivedState === "CHECKED_IN") {
        active = Math.max(0, elapsed - totalBreakSec);
      } else if (derivedState === "ON_BREAK" && breakStartTs) {
        const breakElapsed = Math.max(0, Math.floor((now - breakStartTs.getTime()) / 1000));
        currentBreakTotalSec = totalBreakSec + breakElapsed;
        active = Math.max(0, elapsed - currentBreakTotalSec);
      } else if (derivedState === "CHECKED_OUT") {
        if (checkOutTs) {
          const totalElapsed = Math.max(0, Math.floor((checkOutTs.getTime() - checkInTs.getTime()) / 1000));
          work = totalElapsed;
          active =
            typeof todayData.working_hours === "number"
              ? Math.round(todayData.working_hours * 3600)
              : Math.max(0, totalElapsed - totalBreakSec);
        } else if (typeof todayData.working_hours === "number") {
          work = Math.round(todayData.working_hours * 3600);
          active = work;
        }
      }
    }

    setTimerState({
      workSec: work,
      breakSec: currentBreakTotalSec,
      baseBreakSec: totalBreakSec,
      activeSec: active,
      checkInTime: checkInTs,
      checkOutTime: checkOutTs,
      breakStartTime: breakStartTs,
    });
  }, [bundleData, currentRole, isAuthorizedCompanyUser, isQueryLoading, isSuperAdminUser, stopModalCamera, ws.company?.timezone]);

  const loadAttendanceState = useCallback(async () => {
    if (!isAuthorizedCompanyUserRef.current) return;
    setApiError(null);
    forceNextRefreshRef.current = true;
    await queryClient.invalidateQueries({ queryKey: ["attendance"], refetchType: "none" });
    await refetchAttendanceBundle();
  }, [queryClient, refetchAttendanceBundle]);

  // ── Capture & Register Face (allowReEnroll: false by default) ─
  const executeEnrollFace = useCallback(async (base64: string, allowReEnroll = false) => {
    if (!isAuthorizedCompanyUserRef.current || enrollSubmittingRef.current) return;
    enrollSubmittingRef.current = true;
    setEnrollError(null);
    setIsEnrolling(true);

    if (enrollAbortControllerRef.current) {
      enrollAbortControllerRef.current.abort();
    }
    const abortController = new AbortController();
    enrollAbortControllerRef.current = abortController;

    const hadUncertainOutcome = enrollUncertainOutcomeRef.current;
    if (hadUncertainOutcome && !allowReEnroll) {
      try {
        const fs = await attendanceApi.getFaceStatus({ signal: abortController.signal });
        if (fs.is_enrolled || fs.faceRegistered) {
          enrollIdempotencyKeyRef.current = null;
          enrollSignatureRef.current = null;
          enrollUncertainOutcomeRef.current = false;
          stopModalCamera();
          setShowEnrollModal(false);
          setFaceEnrollmentState("ENROLLED");
          await loadAttendanceState();
          return;
        }
      } catch {
        // Proceed with idempotent retry using preserved key
      }
    }

    const requestSignature = `${allowReEnroll ? "1" : "0"}:${base64}`;
    const canReuseKey =
      hadUncertainOutcome &&
      Boolean(enrollIdempotencyKeyRef.current) &&
      enrollSignatureRef.current === requestSignature;
    const idempotencyKey =
      canReuseKey && enrollIdempotencyKeyRef.current
        ? enrollIdempotencyKeyRef.current
        : generateIdempotencyKey();
    enrollIdempotencyKeyRef.current = idempotencyKey;
    enrollSignatureRef.current = requestSignature;

    try {
      const res = await attendanceApi.enrollFace(base64, allowReEnroll, {
        idempotencyKey,
        signal: abortController.signal,
      });

      // Immediately close camera and clean modal state on enrollment success
      enrollIdempotencyKeyRef.current = null;
      enrollSignatureRef.current = null;
      enrollUncertainOutcomeRef.current = false;
      stopModalCamera();
      setShowEnrollModal(false);
      setShowReEnrollConfirm(false);
      setPendingEnrollBase64(null);
      setUploadedPhotoBase64(null);
      setFaceEnrollmentState("ENROLLED");

      const successMsg =
        res.message ||
        (allowReEnroll ? "Face profile updated successfully!" : "Face successfully registered!");
      showToast(successMsg, "success");
      sonnerToast.success(successMsg);

      await loadAttendanceState();
    } catch (err: any) {
      if (axios.isCancel(err) || err?.name === "AbortError" || abortController.signal.aborted) {
        return;
      }

      const httpStatus = err?.response?.status || err?.status;
      if (httpStatus === 401) {
        stopModalCamera();
        setShowEnrollModal(false);
        const sessionMsg = "Session expired. Please log in again to continue.";
        setEnrollError(sessionMsg);
        showToast(sessionMsg, "error");
        sonnerToast.error(sessionMsg);
        return;
      }

      const errorCode = extractErrorCode(err) || err?.errorCode;
      const isAlreadyEnrolled =
        errorCode === "ALREADY_ENROLLED" ||
        httpStatus === 409 ||
        err?.message?.toLowerCase().includes("already enrolled") ||
        err?.message?.toLowerCase().includes("already registered");

      if (isAlreadyEnrolled && !allowReEnroll) {
        enrollIdempotencyKeyRef.current = null;
        enrollSignatureRef.current = null;
        enrollUncertainOutcomeRef.current = false;
        setPendingEnrollBase64(base64);
        setShowReEnrollConfirm(true);
        return;
      }

      // On deterministic errors reset key; on network/5xx preserve key & refresh status first
      if (httpStatus && httpStatus < 500) {
        enrollIdempotencyKeyRef.current = null;
        enrollSignatureRef.current = null;
        enrollUncertainOutcomeRef.current = false;
      } else {
        enrollUncertainOutcomeRef.current = true;
        void loadAttendanceState();
      }

      const msg =
        err?.message ||
        "Face registration failed. Please ensure your face is well-lit and fully visible.";
      setEnrollError(msg);
      showToast(msg, "error");
      sonnerToast.error(msg);
    } finally {
      if (enrollAbortControllerRef.current === abortController) {
        enrollAbortControllerRef.current = null;
      }
      enrollSubmittingRef.current = false;
      if (isMountedRef.current) {
        setIsEnrolling(false);
      }
    }
  }, [showToast, stopModalCamera, loadAttendanceState]);

  const handleCaptureAndRegisterFace = useCallback(async () => {
    setEnrollError(null);
    const base64 = uploadedPhotoBase64 || captureModalBase64();
    if (!base64) {
      const msg = "Could not capture image from camera. Please ensure camera is active or upload a face photo.";
      setEnrollError(msg);
      showToast(msg, "error");
      return;
    }
    // Use allowReEnroll: false for initial enrollment
    await executeEnrollFace(base64, false);
  }, [uploadedPhotoBase64, captureModalBase64, executeEnrollFace, showToast]);

  // ── Face Check-In Trigger ────────────────────────────────────
  const handleCheckIn = useCallback(() => {
    if (!isAuthorizedCompanyUserRef.current) return;
    if (faceEnrollmentState === "NOT_ENROLLED") {
      setShowEnrollModal(true);
      showToast("Face registration required before check-in.", "error");
      sonnerToast.error("Face registration required before check-in.");
      return;
    }
    if (faceEnrollmentState === "STATUS_UNAVAILABLE") {
      showToast("Cannot verify face enrollment status. Please try again.", "error");
      return;
    }
    if (attendanceState !== "NOT_CHECKED_IN") {
      sonnerToast.info(attendanceState === "CHECKED_OUT" ? "You have already completed attendance for today." : "You are already checked in.");
      return;
    }
    setFaceModalMode("check-in");
    setFaceModalOpen(true);
  }, [faceEnrollmentState, attendanceState, showToast]);

  // ── Face Check-Out Trigger ───────────────────────────────────
  const handleCheckOut = useCallback(() => {
    if (!isAuthorizedCompanyUserRef.current) return;
    if (attendanceState === "NOT_CHECKED_IN") {
      sonnerToast.error("You must check in first before checking out.");
      return;
    }
    if (attendanceState === "CHECKED_OUT") {
      sonnerToast.info("You have already checked out for today.");
      return;
    }
    if (faceEnrollmentState === "NOT_ENROLLED") {
      setShowEnrollModal(true);
      sonnerToast.error("Face registration required before check-out.");
      return;
    }
    if (faceEnrollmentState === "STATUS_UNAVAILABLE") {
      showToast("Cannot verify face enrollment status. Please try again.", "error");
      return;
    }
    setFaceModalMode("check-out");
    setFaceModalOpen(true);
  }, [attendanceState, faceEnrollmentState, showToast]);

  // ── Successful Face Punch Callback ───────────────────────────
  const handleFaceSuccess = useCallback(
    async (result: AttendancePunchResult) => {
      let defaultMsg = "Attendance verified successfully!";
      if (faceModalMode === "check-in") {
        defaultMsg = "Attendance verified & check-in marked successfully!";
        setAttendanceState("CHECKED_IN");
      } else if (faceModalMode === "check-out") {
        defaultMsg = "Attendance verified & check-out marked successfully!";
        setAttendanceState("CHECKED_OUT");
      } else if (faceModalMode === "break-in") {
        defaultMsg = "Break started. Face verified.";
        setAttendanceState("ON_BREAK");
      } else if (faceModalMode === "break-out") {
        defaultMsg = "Break ended. Welcome back!";
        setAttendanceState("CHECKED_IN");
      }
      const msg = result.message || defaultMsg;
      showToast(msg, "success");
      sonnerToast.success(msg);
      await loadAttendanceState();
    },
    [faceModalMode, showToast, loadAttendanceState]
  );

  // ── Break In & Out Controls (Face-Verified) ───────────────────
  const handleBreakIn = useCallback(() => {
    if (!isAuthorizedCompanyUserRef.current) return;
    if (attendanceState !== "CHECKED_IN") {
      const msg =
        attendanceState === "ON_BREAK"
          ? "You are already on a break."
          : attendanceState === "CHECKED_OUT"
          ? "You have already completed attendance for today."
          : "You must be checked in to start a break.";
      showToast(msg, "info");
      sonnerToast.info(msg);
      return;
    }
    if (faceEnrollmentState === "NOT_ENROLLED") {
      setShowEnrollModal(true);
      showToast("Face registration required before starting break.", "error");
      sonnerToast.error("Face registration required before starting break.");
      return;
    }
    if (faceEnrollmentState === "STATUS_UNAVAILABLE") {
      showToast("Cannot verify face enrollment status. Please try again.", "error");
      return;
    }
    setFaceModalMode("break-in");
    setFaceModalOpen(true);
  }, [attendanceState, faceEnrollmentState, showToast]);

  const handleBreakOut = useCallback(() => {
    if (!isAuthorizedCompanyUserRef.current) return;
    if (attendanceState !== "ON_BREAK") {
      const msg =
        attendanceState === "CHECKED_IN"
          ? "You are not currently on a break."
          : attendanceState === "CHECKED_OUT"
          ? "You have already completed attendance for today."
          : "You must be on a break to end break.";
      showToast(msg, "info");
      sonnerToast.info(msg);
      return;
    }
    if (faceEnrollmentState === "NOT_ENROLLED") {
      setShowEnrollModal(true);
      showToast("Face registration required before ending break.", "error");
      sonnerToast.error("Face registration required before ending break.");
      return;
    }
    if (faceEnrollmentState === "STATUS_UNAVAILABLE") {
      showToast("Cannot verify face enrollment status. Please try again.", "error");
      return;
    }
    setFaceModalMode("break-out");
    setFaceModalOpen(true);
  }, [attendanceState, faceEnrollmentState, showToast]);

  // ── Overtime & Late values from BACKEND data only ────
  const shiftSummary = todayAttendance?.shift || faceAttendanceStatus?.shift;
  const expectedShiftHours = computeExpectedShiftHours(shiftSummary);
  const overtimeSec = todayAttendance?.overtime_hours ? todayAttendance.overtime_hours * 3600 : 0;
  const fallbackOvertimeSec =
    expectedShiftHours != null ? Math.max(0, workSec - expectedShiftHours * 3600) : 0;
  const displayOvertimeSec = todayAttendance?.overtime_hours != null ? overtimeSec : fallbackOvertimeSec;

  // Use actual backend-provided late values only
  const lateBy =
    typeof todayAttendance?.late_minutes === "number" && todayAttendance.late_minutes > 0
      ? todayAttendance.late_minutes * 60
      : 0;
  const isLate = Boolean(todayAttendance?.is_late);

  const initials =
    user?.fullName
      ?.split(" ")
      .map((p) => p[0])
      .slice(0, 2)
      .join("") || "EM";

  // System/device info
  const browserInfo = useMemo(() => {
    if (typeof navigator === "undefined") return "Web Browser";
    const ua = navigator.userAgent;
    if (ua.includes("Chrome")) return "Chrome";
    if (ua.includes("Safari")) return "Safari";
    if (ua.includes("Firefox")) return "Firefox";
    if (ua.includes("Edge")) return "Edge";
    return "Browser";
  }, []);

  const platformInfo = typeof navigator !== "undefined" ? navigator.platform || "Desktop" : "Desktop";
  const onlineStatus = typeof navigator !== "undefined" && navigator.onLine ? "Online" : "Offline";
  const screenSize = typeof window !== "undefined" ? `${window.screen.width} × ${window.screen.height}` : "Desktop";

  if (!isAuthorizedCompanyUser || attendanceState === "NOT_ELIGIBLE") {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 px-4 text-center">
        <div className="grid h-14 w-14 place-items-center rounded-2xl bg-destructive/10 text-destructive">
          <ShieldAlert className="h-7 w-7" />
        </div>
        <h2 className="font-display text-lg font-semibold text-foreground">
          {isSuperAdminUser ? "Super Admin Access Restricted" : "Personal Attendance Unavailable"}
        </h2>
        <p className="max-w-md text-xs text-muted-foreground leading-relaxed">
          {isSuperAdminUser
            ? "Platform Owner (Super Admin) accounts do not participate in company employee attendance or biometric check-in operations."
            : apiError || "Your account is not associated with an eligible employee profile for personal attendance."}
        </p>
      </div>
    );
  }

  if (attendanceState === "LOADING") {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3">
        <RefreshCw className="h-8 w-8 animate-spin text-primary" />
        <p className="text-sm text-muted-foreground font-medium">Connecting to attendance services...</p>
      </div>
    );
  }

  if (attendanceState === "STATUS_UNAVAILABLE") {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 px-4 text-center">
        <AlertCircle className="h-8 w-8 text-destructive" />
        <p className="text-sm font-medium text-foreground">Attendance Status Unavailable</p>
        {apiError && <p className="max-w-md text-xs text-muted-foreground">{apiError}</p>}
        <Button onClick={loadAttendanceState} className="gap-1 text-xs">
          <RefreshCw className="h-3 w-3" /> Retry
        </Button>
      </div>
    );
  }

  const displayEmployeeName =
    employeeDetails?.full_name || todayAttendance?.employee?.full_name || user?.fullName || "Employee";
  const displayEmployeeCode = formatEmployeeCodeBadge(
    employeeDetails?.employee_id || todayAttendance?.employee?.employee_id || employeeDetails?.id
  );
  const formattedCheckIn = formatTimeInOrganizationTz(
    checkInTime || todayAttendance?.check_in_time,
    organizationTimezone
  );
  const formattedCheckOut = formatTimeInOrganizationTz(
    checkOutTime || todayAttendance?.check_out_time,
    organizationTimezone
  );
  const effectiveWorkingSec =
    attendanceState === "CHECKED_OUT" && typeof todayAttendance?.working_hours === "number"
      ? Math.round(todayAttendance.working_hours * 3600)
      : workSec;

  return (
    <div className="relative space-y-6 pb-16">
      {/* Toast */}
      {toast && (
        <div
          className={`fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-xl px-5 py-3 text-sm font-semibold shadow-lg transition-all ${
            toast.type === "success"
              ? "bg-primary text-primary-foreground"
              : toast.type === "error"
              ? "bg-destructive text-destructive-foreground"
              : "bg-muted text-foreground border border-border"
          }`}
        >
          {toast.msg}
        </div>
      )}

      {/* API Error Notification */}
      {apiError && (
        <div className="flex items-center justify-between rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-destructive">
          <div className="flex items-center gap-2 text-sm font-medium">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{apiError}</span>
          </div>
          <Button size="sm" variant="outline" onClick={loadAttendanceState} className="gap-1 text-xs">
            <RefreshCw className="h-3 w-3" /> Retry
          </Button>
        </div>
      )}

      {/* ── Mandatory Face Registration Alert Banner ── */}
      {faceEnrollmentState === "NOT_ENROLLED" && (
        <div className="relative overflow-hidden rounded-2xl border border-border bg-card p-5 shadow-sm">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary border border-primary/20">
                <ScanFace className="h-6 w-6 animate-pulse" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-display text-sm sm:text-base font-semibold text-foreground">
                    Face Registration Required
                  </h3>
                  <Badge variant="outline" className={`text-[10px] font-bold ${statusBadgeClass("warning")}`}>Mandatory</Badge>
                </div>
                <p className="text-xs text-muted-foreground mt-1 max-w-xl">
                  Your biometric face profile is not registered. In accordance with company policy, face enrollment is mandatory before you can check in for attendance.
                </p>
              </div>
            </div>
            <Button
              onClick={() => {
                setShowEnrollModal(true);
              }}
              className="w-full sm:w-auto shrink-0 gap-2"
            >
              <ScanFace className="h-4 w-4" />
              Enroll Face
            </Button>
          </div>
        </div>
      )}

      {/* ── Enrollment Status Unavailable ── */}
      {faceEnrollmentState === "STATUS_UNAVAILABLE" && attendanceState !== "CHECKED_OUT" && (
        <div className="relative overflow-hidden rounded-2xl border border-border bg-card p-5 shadow-sm">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-muted/10 text-muted-foreground border border-muted/20">
                <HelpCircle className="h-6 w-6" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-display text-sm sm:text-base font-semibold text-foreground">
                    Face Enrollment Status Unknown
                  </h3>
                  <Badge variant="outline" className={`text-[10px] font-bold ${statusBadgeClass("warning")}`}>Unavailable</Badge>
                </div>
                <p className="text-xs text-muted-foreground mt-1 max-w-xl">
                  Unable to verify your biometric enrollment status. Please try refreshing or contact support if the issue persists.
                </p>
              </div>
            </div>
            <Button
              variant="outline"
              onClick={loadAttendanceState}
              className="w-full sm:w-auto shrink-0 gap-2"
            >
              <RefreshCw className="h-4 w-4" /> Retry
            </Button>
          </div>
        </div>
      )}

      {/* ── Main Grid ── */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        {/* Left 2 Cols: Check-in, Timer, Actions, History */}
        <div className="space-y-6 xl:col-span-2">
          {/* ── Check In / Hero Card ── */}
          <GlassCard className="relative overflow-hidden">
            <div className="relative">
              {/* Header: User avatar + info */}
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div className="relative">
                    <div className="grid h-16 w-16 place-items-center rounded-2xl text-2xl font-bold bg-primary/10 text-primary">
                      {initials}
                    </div>
                    <div
                      className={`absolute -bottom-1 -right-1 h-4 w-4 rounded-full border-2 border-background ${
    attendanceState === "CHECKED_IN" ? "bg-primary" : attendanceState === "ON_BREAK" ? "bg-muted-foreground" : attendanceState === "CHECKED_OUT" ? "bg-success" : "bg-muted-foreground"
                      }`}
                    />
                  </div>
                  {/* Info */}
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-lg font-semibold">{displayEmployeeName}</h2>
                    </div>
                    {displayEmployeeCode && (
                      <div className="mt-1 flex flex-wrap gap-3 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1">
                          <User className="h-3 w-3" /> {displayEmployeeCode}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Working hours today */}
                <div className="text-right">
                  <div className="text-xs text-muted-foreground uppercase tracking-wide">Working Today</div>
                  <div className="font-mono text-2xl font-bold tabular-nums">{fmtHM(effectiveWorkingSec)}</div>
                  <div className="text-xs text-muted-foreground">
                    {attendanceState === "CHECKED_IN" ? "Shift in progress" : attendanceState === "CHECKED_OUT" ? "Shift completed" : attendanceState === "ON_BREAK" ? "On break" : "Awaiting check-in"}
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="relative">
                  <AttendBtn
                    label={
                      faceEnrollmentState === "NOT_ENROLLED"
                        ? "Face Required"
                        : faceEnrollmentState === "STATUS_UNAVAILABLE"
                        ? "Status Unknown"
                        : attendanceState === "CHECKED_IN" || attendanceState === "ON_BREAK"
                        ? "Checked In Today"
                        : attendanceState === "CHECKED_OUT"
                        ? "Day Complete"
                        : "Face Check-In"
                    }
                    icon={LogIn}
                    onClick={handleCheckIn}
                    disabled={
                      attendanceState !== "NOT_CHECKED_IN" || 
                      faceEnrollmentState !== "ENROLLED" || 
                      loading !== null || 
                      faceModalOpen
                    }
                    variant="success"
                    loading={loading === "checkin"}
                  />
                  {faceEnrollmentState === "NOT_ENROLLED" && (
                    <span className="absolute -top-2 right-1 rounded-full bg-primary px-1.5 py-0.5 text-[9px] font-extrabold text-primary-foreground uppercase tracking-wide shadow-sm">
                      Enroll First
                    </span>
                  )}
                </div>
                <AttendBtn
                  label="Break In"
                  icon={Coffee}
                  onClick={handleBreakIn}
                  disabled={attendanceState !== "CHECKED_IN" || loading !== null || faceModalOpen}
                  variant="warning"
                  loading={loading === "breakin"}
                />
                <AttendBtn
                  label="Break Out"
                  icon={Play}
                  onClick={handleBreakOut}
                  disabled={attendanceState !== "ON_BREAK" || loading !== null || faceModalOpen}
                  variant="primary"
                  loading={loading === "breakout"}
                />
                <AttendBtn
                  label={
                    attendanceState === "NOT_CHECKED_IN"
                      ? "Check In First"
                      : attendanceState === "CHECKED_OUT"
                      ? "Checked Out Today"
                      : "Face Check-Out"
                  }
                  icon={LogOut}
                  onClick={handleCheckOut}
                  disabled={
                    (attendanceState !== "CHECKED_IN" && attendanceState !== "ON_BREAK") || 
                    loading !== null || 
                    faceModalOpen
                  }
                  variant="danger"
                  loading={loading === "checkout"}
                />
              </div>

              {/* Status bar */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/50 px-4 py-2.5 text-xs">
                <div className="flex items-center gap-2">
                  <span
                    className={`h-2 w-2 rounded-full ${
    attendanceState === "CHECKED_IN" ? "bg-primary animate-pulse" : attendanceState === "ON_BREAK" ? "bg-muted-foreground animate-pulse" : attendanceState === "CHECKED_OUT" ? "bg-success" : "bg-muted-foreground"
                    }`}
                  />
                  <span className="font-medium">
                    {attendanceState === "NOT_CHECKED_IN"
                      ? "Not Checked In"
                      : attendanceState === "CHECKED_IN"
                      ? "Currently Working"
                      : attendanceState === "ON_BREAK"
                      ? "On Break"
                      : "Day Complete"}
                  </span>
                </div>
                <div className="flex flex-wrap gap-4 text-muted-foreground">
                  <span>
                    Break: <strong className="text-foreground">{fmtHM(breakSec)}</strong>
                  </span>
                  <span>
                    OT: <strong className={displayOvertimeSec > 0 ? "text-primary" : "text-foreground"}>{fmtHM(displayOvertimeSec)}</strong>
                  </span>
                  {isLate && lateBy > 0 && (
                    <span>
                      Late by: <strong className="text-foreground">{fmtHM(lateBy)}</strong>
                    </span>
                  )}
                </div>
              </div>
            </div>
          </GlassCard>

          {/* ── Live Working Timer ── */}
          <GlassCard>
            <SectionHeader title="Live Working Timer" icon={Timer} />
            <div className="flex flex-col items-center gap-6 py-4">
              <DigitalTimer seconds={workSec} running={attendanceState === "CHECKED_IN" || attendanceState === "ON_BREAK"} />
              <div className="grid grid-cols-2 gap-3 w-full sm:grid-cols-4">
                {[
                  { label: "Total Work", value: fmtHM(workSec) },
                  { label: "Active Time", value: fmtHM(activeSec) },
                  { label: "Break Time", value: fmtHM(breakSec) },
                  { label: "Overtime", value: fmtHM(displayOvertimeSec) },
                ].map((item) => (
                  <div key={item.label} className="rounded-xl border border-border bg-card p-3 text-center">
                    <div className="text-[10px] uppercase tracking-wide text-muted-foreground">{item.label}</div>
                    <div className="font-mono text-lg font-bold tabular-nums text-foreground">{item.value}</div>
                  </div>
                ))}
              </div>
            </div>
          </GlassCard>

          {/* ── Today's Summary ── */}
          <div>
            <SectionHeader title="Today's Summary" icon={BarChart3} />
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <StatCard
                label="Working Hours"
                value={fmtHM(effectiveWorkingSec)}
                hint={expectedShiftHours != null ? `Expected: ${expectedShiftHours}h` : "Flexible"}
                icon={Clock}
                accent="brand"
              />
              <StatCard
                label="Break Duration"
                value={fmtHM(breakSec)}
                hint={todayAttendance?.shift?.break_duration_mins ? `Standard: ${todayAttendance.shift.break_duration_mins} min` : "Recorded time"}
                icon={Coffee}
                accent="warning"
              />
              <StatCard
                label="Overtime"
                value={fmtHM(displayOvertimeSec)}
                hint={displayOvertimeSec > 0 ? "Eligible for OT" : "Standard hours"}
                icon={Zap}
                accent="success"
              />
              <StatCard
                label="Late By"
                value={isLate && lateBy > 0 ? fmtHM(lateBy) : isLate ? "Late" : "On Time"}
                hint={todayAttendance?.shift?.grace_period_mins ? `Grace: ${todayAttendance.shift.grace_period_mins}m` : "Standard timing"}
                icon={AlertCircle}
                accent={isLate ? "danger" : "success"}
              />
              <StatCard
                label={attendanceState === "CHECKED_OUT" && formattedCheckOut ? "Check In / Out" : "Check In Time"}
                value={
                  attendanceState === "CHECKED_OUT" && formattedCheckOut
                    ? `${formattedCheckIn || "—"} – ${formattedCheckOut}`
                    : formattedCheckIn || "—"
                }
                hint={
                  attendanceState === "CHECKED_OUT" && formattedCheckOut
                    ? `Checked out at ${formattedCheckOut}`
                    : formattedCheckIn
                    ? "Recorded today"
                    : "Pending check-in"
                }
                icon={LogIn}
                accent="brand"
              />
              <StatCard
                label="Current Status"
                value={
                  attendanceState === "CHECKED_IN" ? "Working" : 
                  attendanceState === "ON_BREAK" ? "On Break" : 
                  attendanceState === "CHECKED_OUT" ? "Checked Out" : "Not In"
                }
                hint={nowDateStr(organizationTimezone)}
                icon={CheckCircle2}
                accent={attendanceState === "CHECKED_IN" ? "success" : "muted"}
              />
            </div>
          </div>

          {/* ── Two-col grid: Timeline + Shift Info ── */}
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
            {/* Timeline */}
            <GlassCard>
              <SectionHeader title="Today's Timeline" icon={History} />
              {timeline.length === 0 ? (
                <div className="py-8 text-center">
                  <Clock className="mx-auto mb-2 h-8 w-8 text-muted-foreground/30" />
                  <p className="text-sm font-medium text-foreground">No events yet</p>
                  <p className="text-xs text-muted-foreground mt-1">Check in to start recording today's activity.</p>
                </div>
              ) : (
                <div className="mt-2">
                  {timeline.map((ev, i) => (
                    <TimelineItem key={ev.id} event={ev} isLast={i === timeline.length - 1} />
                  ))}
                </div>
              )}
            </GlassCard>

            {/* Shift Info */}
            <GlassCard>
              <SectionHeader title="Shift Information" icon={Briefcase} />
              <div className="space-y-2.5 text-sm">
                {faceAttendanceStatus?.shift ? (
                  <>
                    <div className="flex items-center justify-between rounded-lg px-3 py-2 hover:bg-muted/40 transition-colors">
                      <span className="text-muted-foreground text-xs">Shift Name</span>
                      <span className="font-medium text-xs">{faceAttendanceStatus.shift.shift_name}</span>
                    </div>
                    <div className="flex items-center justify-between rounded-lg px-3 py-2 hover:bg-muted/40 transition-colors">
                      <span className="text-muted-foreground text-xs">Timing</span>
                      <span className="font-medium text-xs">
                        {formatHHmmTo12h(faceAttendanceStatus.shift.start_time)} – {formatHHmmTo12h(faceAttendanceStatus.shift.end_time)}
                        {faceAttendanceStatus.shift.is_overnight && <span className="ml-2 text-xs text-purple-400">(Overnight)</span>}
                      </span>
                    </div>
                    <div className="flex items-center justify-between rounded-lg px-3 py-2 hover:bg-muted/40 transition-colors">
                      <span className="text-muted-foreground text-xs">Source</span>
                      <span className="font-medium text-xs capitalize">{faceAttendanceStatus.shift.source.replace("_", " ")}</span>
                    </div>
                    {faceAttendanceStatus.shift.is_off && (
                      <div className="flex items-center justify-between rounded-lg px-3 py-2 hover:bg-muted/40 transition-colors">
                        <span className="text-muted-foreground text-xs">Today</span>
                        <Badge variant="outline" className="text-amber-400 border-amber-500/30">Weekly Off</Badge>
                      </div>
                    )}
                    {faceAttendanceStatus.shift.is_holiday && (
                      <div className="flex items-center justify-between rounded-lg px-3 py-2 hover:bg-muted/40 transition-colors">
                        <span className="text-muted-foreground text-xs">Today</span>
                        <Badge variant="outline" className="text-purple-400 border-purple-500/30">Holiday: {faceAttendanceStatus.shift.holiday_name}</Badge>
                      </div>
                    )}
                    <div className="flex items-center justify-between rounded-lg px-3 py-2 hover:bg-muted/40 transition-colors">
                      <span className="text-muted-foreground text-xs">Expected Hours</span>
                      <span className="font-medium text-xs">
                        {expectedShiftHours != null ? `${expectedShiftHours}h` : "—"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between rounded-lg px-3 py-2 hover:bg-muted/40 transition-colors">
                      <span className="text-muted-foreground text-xs">Grace Time</span>
                      <span className="font-medium text-xs">{faceAttendanceStatus.shift.grace_period_mins} minutes</span>
                    </div>
                    <div className="flex items-center justify-between rounded-lg px-3 py-2 hover:bg-muted/40 transition-colors">
                      <span className="text-muted-foreground text-xs">Night Premium</span>
                      <span className="font-medium text-xs">{faceAttendanceStatus.shift.night_premium_percent > 0 ? `+${faceAttendanceStatus.shift.night_premium_percent}%` : "Standard"}</span>
                    </div>
                  </>
                ) : (
                  <div className="text-center py-4 text-muted-foreground">
                    No shift assigned for today
                  </div>
                )}
              </div>
            </GlassCard>
          </div>

          {/* ── Two-col grid: Biometric Face Attendance + Device ── */}
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
            {/* Live Face Attendance Biometric Card */}
            <GlassCard className="relative overflow-hidden">
              <div className="flex items-center justify-between mb-4">
                <SectionHeader title="Biometric Face Attendance" icon={ScanFace} />
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${statusBadgeClass(
                      faceEnrollmentState === "ENROLLED" ? "approved" : 
                      faceEnrollmentState === "NOT_ENROLLED" ? "warning" : "default"
                    )}`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${
                      faceEnrollmentState === "ENROLLED" ? "bg-primary" : 
                      faceEnrollmentState === "NOT_ENROLLED" ? "bg-muted-foreground animate-pulse" : "bg-muted-foreground"
                    }`} />
                    {faceEnrollmentState === "ENROLLED" ? "Face Profile Active" : 
                     faceEnrollmentState === "NOT_ENROLLED" ? "Not Enrolled" : "Status Unknown"}
                  </span>
                  {faceEnrollmentState === "ENROLLED" && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setShowEnrollModal(true);
                      }}
                      className="h-6 px-2 text-[10px] text-muted-foreground hover:text-foreground"
                    >
                      Re-enroll
                    </Button>
                  )}
                </div>
              </div>

              <div className="space-y-4">
                <div className="rounded-2xl border border-border/60 bg-muted/20 p-4 space-y-3">
                  <div className="flex items-start gap-3">
                    <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary border border-primary/20">
                      <ShieldCheck className="h-5 w-5" />
                    </div>
                    <div className="space-y-1">
                      <h4 className="text-xs font-semibold text-foreground">
                        Touchless Biometric AI Attendance
                      </h4>
                      <p className="text-[11px] text-muted-foreground leading-relaxed">
                        Automatic face capture with backend 3D neural vector matching. No manual photo-clicking needed.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
                    <div className="flex items-center gap-1.5 text-muted-foreground">
                      <ScanFace className="h-3.5 w-3.5 text-primary" />
                      <span>Live Liveness Check</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-muted-foreground">
                      <MapPin className="h-3.5 w-3.5 text-primary" />
                      <span>GPS Geofence Validation</span>
                    </div>
                  </div>
                </div>

                {/* Primary Action Button */}
                <div>
                  {faceEnrollmentState === "NOT_ENROLLED" ? (
                    <Button
                      onClick={() => {
                        setShowEnrollModal(true);
                      }}
                      className="w-full gap-2 text-xs"
                    >
                      <ScanFace className="h-4 w-4" /> Enroll Face
                    </Button>
                  ) : faceEnrollmentState === "STATUS_UNAVAILABLE" ? (
                    <Button
                      variant="outline"
                      onClick={loadAttendanceState}
                      className="w-full gap-2 text-xs"
                    >
                      <RefreshCw className="h-4 w-4" /> Retry Status Check
                    </Button>
                  ) : attendanceState === "NOT_CHECKED_IN" ? (
                    <Button
                      onClick={handleCheckIn}
                      className="w-full gap-2 text-xs"
                    >
                      <LogIn className="h-4 w-4" /> Start Face Check-In
                    </Button>
                  ) : attendanceState === "CHECKED_IN" || attendanceState === "ON_BREAK" ? (
                    <Button
                      onClick={handleCheckOut}
                      variant="destructive" className="w-full gap-2 text-xs"
                    >
                      <LogOut className="h-4 w-4" /> Start Face Check-Out
                    </Button>
                  ) : (
                    <Button
                      disabled
                      className="w-full gap-2 text-xs font-semibold bg-muted text-muted-foreground"
                    >
                      <CheckCircle2 className="h-4 w-4 text-muted-foreground" /> Day Completed
                    </Button>
                  )}
                </div>
              </div>
            </GlassCard>

            {/* Device Information */}
            <GlassCard>
              <SectionHeader title="Device Information" icon={Monitor} />
              <div className="space-y-2 text-xs">
                {[
                  { label: "Browser", value: browserInfo, icon: Laptop },
                  { label: "Operating System", value: platformInfo, icon: Monitor },
                  { label: "Display Resolution", value: screenSize, icon: Monitor },
                  { label: "Network State", value: onlineStatus, icon: Wifi },
                  { label: "Session Security", value: "Authenticated via JWT", icon: ShieldCheck },
                ].map((row) => {
                  const Icon = row.icon;
                  return (
                    <div key={row.label} className="flex items-center justify-between rounded-lg px-3 py-1.5 hover:bg-muted/40 transition-colors">
                      <div className="flex items-center gap-2 text-muted-foreground">
                        <Icon className="h-3.5 w-3.5" />
                        {row.label}
                      </div>
                      <span className="font-medium">{row.value}</span>
                    </div>
                  );
                })}
              </div>
            </GlassCard>
          </div>

          {/* ── Notes ── */}
          <GlassCard>
            <div className="flex items-center justify-between mb-4">
              <SectionHeader title="Notes" icon={MessageSquare} />
              <Button size="sm" variant="ghost" className="gap-1 text-xs" onClick={() => setNotesOpen((o) => !o)}>
                {notesOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                {notesOpen ? "Collapse" : "Expand"}
              </Button>
            </div>
            {notesOpen && (
              <div className="space-y-4">
                <div>
                  <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                    Daily Attendance Note
                  </label>
                  <Textarea
                    className="mt-1.5 resize-none text-sm"
                    rows={3}
                    placeholder="Add an optional note for today's punch..."
                    value={noteEmp}
                    onChange={(e) => setNoteEmp(e.target.value)}
                  />
                </div>
                <Button size="sm" className="gap-2" onClick={() => showToast("Note will be saved with next punch", "info")}>
                  <Send className="h-3.5 w-3.5" /> Save Note
                </Button>
              </div>
            )}
          </GlassCard>

          {/* ── Calendar ── */}
          <GlassCard>
            <SectionHeader title="Monthly Attendance Calendar" icon={CalendarDays} />
            <MiniCalendar 
              history={historyList} 
              todayAttendance={todayAttendance}
              holidays={holidays}
              shiftSchedule={todayAttendance?.shift ? { workingDays: todayAttendance.shift.working_days } : null}
              organizationTimezone={organizationTimezone}
            />
          </GlassCard>

          {/* ── Real Attendance History Table ── */}
          <GlassCard className="!p-0 overflow-hidden">
            <div className="flex items-center justify-between border-b border-border px-5 py-3">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-muted-foreground" />
                <h2 className="font-semibold text-sm">Recent Attendance History</h2>
              </div>
            </div>

            {historyList.length === 0 ? (
              <div className="py-12 text-center">
                <History className="mx-auto mb-3 h-10 w-10 text-muted-foreground/30" />
                <p className="text-sm font-medium text-foreground">No attendance records found.</p>
                <p className="text-xs text-muted-foreground mt-1">
                  Your daily check-in and check-out records from the database will appear here.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border bg-muted/30 text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                      {["Date", "Check In", "Check Out", "Working Hours", "Status", "Location"].map((h) => (
                        <th key={h} className="px-3 py-2.5 font-medium">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {historyList.map((r) => (
                      <tr key={r.id} className="border-b border-border/50 transition-colors hover:bg-accent/30">
                        <td className="px-3 py-2.5 font-medium text-xs">{r.date}</td>
                        <td className="px-3 py-2.5 text-xs font-mono">{r.checkInTime || "—"}</td>
                        <td className="px-3 py-2.5 text-xs font-mono">{r.checkOutTime || "—"}</td>
                        <td className="px-3 py-2.5 text-xs font-semibold">
                          {r.workingHours ? fmtHM(r.workingHours * 3600) : "—"}
                        </td>
                        <td className="px-3 py-2.5">
                          <Badge
                            variant="outline"
                            className={`inline-flex items-center text-[10px] font-medium ${statusBadgeClass(r.status)}`}
                          >
                            {r.status}
                          </Badge>
                        </td>
                        <td className="px-3 py-2.5 text-xs text-muted-foreground">{r.location || "Office"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </GlassCard>
        </div>

        {/* ── Right Sidebar: Real Upcoming Holidays & Dynamic Notifications ── */}
        <div className="space-y-5">
          {/* Dynamic Notifications */}
          <GlassCard>
            <SectionHeader title="Today's Status" icon={CheckCircle2} />
            <div className="space-y-2 text-xs">
              <div className="flex items-start gap-3 rounded-lg border border-border/40 p-2.5">
                <div
                  className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"
                >
                  <Clock className="h-3.5 w-3.5" />
                </div>
                <div>
                  <div className="font-semibold text-foreground">
                    {attendanceState === "CHECKED_IN"
                      ? "Active Shift"
                      : attendanceState === "ON_BREAK"
                      ? "On Break"
                      : attendanceState === "CHECKED_OUT"
                      ? "Shift Finished"
                      : "Awaiting Punch"}
                  </div>
                  <div className="text-muted-foreground mt-0.5">
                    {attendanceState === "CHECKED_OUT" && formattedCheckOut
                      ? `Checked in at ${formattedCheckIn || "—"} • Checked out at ${formattedCheckOut}`
                      : formattedCheckIn
                      ? `Checked in at ${formattedCheckIn}`
                      : "Punch in to begin recording today's work hours."}
                  </div>
                </div>
              </div>

              {isLate && lateBy > 0 && (
                <div className="flex items-start gap-3 rounded-lg border border-border bg-muted p-2.5">
                  <AlertCircle className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-foreground">Late Punch Alert</div>
                    <div className="text-[11px] text-muted-foreground mt-0.5">
                      Shift arrival was recorded after the standard grace window.
                    </div>
                  </div>
                </div>
              )}
            </div>
          </GlassCard>

          {/* Real Upcoming Holidays */}
          <GlassCard>
            <SectionHeader title="Upcoming Holidays" icon={CalendarDays} />
            {holidays.length === 0 ? (
              <div className="py-6 text-center">
                <CalendarDays className="mx-auto mb-2 h-7 w-7 text-muted-foreground/30" />
                <p className="text-xs text-muted-foreground">No upcoming holidays found.</p>
              </div>
            ) : (
              <div className="space-y-2">
                {holidays.slice(0, 5).map((h) => (
                  <div
                    key={h.id || h.date}
                    className="flex items-center justify-between rounded-lg px-2 py-2 hover:bg-muted/40 transition-colors"
                  >
                    <div>
                      <div className="text-xs font-medium">{h.name}</div>
                      <div className="text-[10px] text-muted-foreground">{h.type || "Company Holiday"}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-xs font-mono font-semibold">{h.date}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </GlassCard>

          {/* Quick Links */}
          <GlassCard>
            <SectionHeader title="Quick Links" icon={Zap} />
            <div className="grid grid-cols-2 gap-2">
              {[
                { label: "My Leaves", icon: CalendarDays, href: "/dashboard/leaves" },
                { label: "My Shifts", icon: Clock, href: "/dashboard/attendance/shifts" },
                { label: "My Roster", icon: CalendarDays, href: "/dashboard/attendance/rosters" },
                { label: "Holidays", icon: CalendarDays, href: "/dashboard/attendance/holidays" },
                { label: "Support", icon: HelpCircle, href: "/dashboard/help/raise-ticket" },
                { label: "Directory", icon: User, href: "/dashboard/workforce" },
              ].map((ql) => {
                const Icon = ql.icon;
                return (
                  <a
                    key={ql.label}
                    href={ql.href}
                    className="flex items-center gap-2 rounded-lg border border-border/50 px-3 py-2 text-xs font-medium transition-colors hover:bg-accent/60 hover:border-border"
                  >
                    <Icon className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                    {ql.label}
                  </a>
                );
              })}
            </div>
          </GlassCard>
        </div>
      </div>

      {/* ── Automated Face Attendance Verification Dialog (Check-In, Check-Out, Break-In & Break-Out) ── */}
      <FaceAttendanceDialog
        open={faceModalOpen}
        mode={faceModalMode}
        onOpenChange={setFaceModalOpen}
        onSuccess={handleFaceSuccess}
        employeeDetails={employeeDetails}
        currentUser={user}
        notes={noteEmp}
        organizationTimezone={organizationTimezone}
        onSyncRequired={loadAttendanceState}
      />

      {/* ── Face Registration Required Modal (Condition A) ── */}
      <Dialog
        open={showEnrollModal}
        onOpenChange={(open) => {
          if (!open) {
            stopModalCamera();
          }
          setShowEnrollModal(open);
        }}
      >
        <DialogContent className="max-w-md p-6 sm:rounded-2xl border-border bg-card" closeClassName="top-5 right-5">
          <DialogHeader className="pr-10">
            <div className="flex items-center gap-2 text-primary font-semibold text-xs tracking-wider uppercase">
              <ScanFace className="h-3.5 w-3.5" /> Biometric Registration
            </div>
            <DialogTitle className="font-display text-lg font-bold">Face Registration Required</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Center your face inside the oval guide outline. Ensure clear ambient lighting and look directly into the camera.
            </DialogDescription>
          </DialogHeader>

          {/* Hidden file input for photo upload fallback */}
          <input
            type="file"
            ref={fileInputRef}
            accept="image/*"
            className="hidden"
            onChange={handleFileUpload}
          />

          {/* Webcam / Upload Viewport with Centered Oval Guide */}
          <div className="relative aspect-[4/3] w-full rounded-2xl bg-black/95 overflow-hidden border border-border flex items-center justify-center">
            {uploadedPhotoBase64 ? (
              <div className="relative h-full w-full flex items-center justify-center">
                <img
                  src={uploadedPhotoBase64}
                  alt="Uploaded face preview"
                  className="h-full w-full object-cover"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setUploadedPhotoBase64(null);
                    startModalCamera();
                  }}
                  className="absolute bottom-2.5 right-2.5 text-[11px] h-7 gap-1 bg-black/75 text-white hover:bg-black/90 backdrop-blur-md"
                >
                  <Video className="h-3 w-3" /> Switch to Webcam
                </Button>
              </div>
            ) : (
              <>
                <video
                  ref={setModalVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`h-full w-full object-cover ${modalCameraActive ? "block" : "hidden"}`}
                />

                {isCameraStarting && (
                  <div className="flex flex-col items-center gap-3 p-6 text-center text-muted-foreground">
                    <RefreshCw className="h-8 w-8 animate-spin text-primary" />
                    <span className="text-xs font-semibold text-foreground">Starting Webcam...</span>
                    <span className="text-[11px] text-muted-foreground">
                      Please allow camera permissions in your browser if prompted
                    </span>
                  </div>
                )}

                {!modalCameraActive && !isCameraStarting && (
                  <div className="flex flex-col items-center gap-2.5 p-6 text-center text-muted-foreground">
                    <CameraOff className="h-10 w-10 text-muted-foreground/40" />
                    <span className="text-xs font-medium text-foreground">Webcam Inactive</span>
                    {modalCameraError ? (
                      <span className="text-[11px] text-destructive max-w-xs leading-relaxed">{modalCameraError}</span>
                    ) : (
                      <span className="text-[11px] text-muted-foreground max-w-xs">
                        Webcam was not started. Click below to enable camera or upload a face photo directly.
                      </span>
                    )}
                    <div className="flex flex-wrap items-center justify-center gap-2 mt-1">
                      <Button size="sm" variant="default" className="gap-1.5 text-xs" onClick={startModalCamera}>
                        <Video className="h-3.5 w-3.5" /> Enable Webcam
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="gap-1.5 text-xs"
                        onClick={() => fileInputRef.current?.click()}
                      >
                        <Upload className="h-3.5 w-3.5" /> Upload Photo
                      </Button>
                    </div>
                  </div>
                )}
              </>
            )}

            {/* Centered Circular/Oval Face Guide Overlay */}
            {(modalCameraActive || uploadedPhotoBase64) && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center p-3">
                <div className="relative w-44 h-56 sm:w-48 sm:h-60 rounded-[50%] border-2 border-primary shadow-sm">
                  {/* Viewfinder reticle brackets */}
                  <div className="absolute -top-1.5 -left-1.5 w-4 h-4 border-t-2 border-l-2 border-white" />
                  <div className="absolute -top-1.5 -right-1.5 w-4 h-4 border-t-2 border-r-2 border-white" />
                  <div className="absolute -bottom-1.5 -left-1.5 w-4 h-4 border-b-2 border-l-2 border-white" />
                  <div className="absolute -bottom-1.5 -right-1.5 w-4 h-4 border-b-2 border-r-2 border-white" />
                </div>

                <div className="mt-3 rounded-full bg-black/75 backdrop-blur-md px-3 py-1 text-[10px] text-white border border-white/10 flex items-center gap-1.5">
                  <ScanFace className="h-3 w-3 text-primary" />
                  {uploadedPhotoBase64 ? "Face centered in oval guide" : "Keep face centered inside the frame"}
                </div>
              </div>
            )}
          </div>

          {/* Fallback Option */}
          <div className="flex items-center justify-between text-[11px] text-muted-foreground px-0.5">
            <span>Cannot use webcam?</span>
            <Button
              type="button"
              variant="link"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              className="h-auto p-0 text-primary text-[11px] font-semibold gap-1"
            >
              <Upload className="h-3 w-3 inline" />
              Upload Face Photo Instead
            </Button>
          </div>

          {/* Quick Best Practice Guidelines */}
          <div className="grid grid-cols-3 gap-2 text-[10px] text-muted-foreground text-center">
            <div className="rounded-xl bg-muted/40 p-2 border border-border/40">
              <span className="font-semibold text-foreground block">Good Lighting</span>
              Avoid dark shadows
            </div>
            <div className="rounded-xl bg-muted/40 p-2 border border-border/40">
              <span className="font-semibold text-foreground block">Look Straight</span>
              Level with camera
            </div>
            <div className="rounded-xl bg-muted/40 p-2 border border-border/40">
              <span className="font-semibold text-foreground block">Neutral Pose</span>
              No masks or glasses
            </div>
          </div>

          {/* Error Message if registration failed */}
          {enrollError && (
            <div className="flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{enrollError}</span>
            </div>
          )}

          {/* Dialog Action Buttons */}
          <div className="flex items-center justify-end gap-2 pt-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                stopModalCamera();
                setShowEnrollModal(false);
              }}
              disabled={isEnrolling}
              className="text-xs"
            >
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={handleCaptureAndRegisterFace}
              disabled={(!modalCameraActive && !uploadedPhotoBase64) || isEnrolling}
              className="gap-2 text-xs"
            >
              {isEnrolling ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <ScanFace className="h-3.5 w-3.5" />}
              {isEnrolling
                ? "Registering Face Profile..."
                : uploadedPhotoBase64
                ? "Register Uploaded Photo"
                : "Capture & Register Face"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── Confirm Re-Enroll Dialog (Task 4) ── */}
      <ConfirmAlertDialog
        open={showReEnrollConfirm}
        onOpenChange={(open) => {
          setShowReEnrollConfirm(open);
          if (!open) {
            setPendingEnrollBase64(null);
          }
        }}
        title="Replace Existing Face Profile?"
        description="Replace your existing face profile?"
        confirmLabel="Replace Profile"
        cancelLabel="Cancel"
        destructive={false}
        onConfirm={async () => {
          if (pendingEnrollBase64) {
            await executeEnrollFace(pendingEnrollBase64, true);
          }
        }}
      />
    </div>
  );
}

export default CheckInPage;
