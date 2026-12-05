// ─────────────────────────────────────────────────────────────
// Type Definitions for Attendance Service (Canonical Contract)
// ─────────────────────────────────────────────────────────────

export type AttendanceStatus =
  | "Present"
  | "Absent"
  | "Late"
  | "Half Day"
  | "On Leave"
  | "Holiday"
  | "Weekend"
  | "Checked In"
  | "Checked Out"
  | "On Break";

export interface EmployeeSummary {
  id: string;
  employee_id: string;
  full_name: string;
  department?: string | null;
  designation?: string | null;
  branch?: string | null;
  email?: string;
}

export interface AttendanceSummary {
  total_employees: number;
  present_today: number;
  absent_today: number;
  late_today: number;
  on_leave_today: number;
  attendance_rate: number;
}

export interface AttendanceShiftSummary {
  shift_id?: string;
  shift_name: string;
  shift_code?: string;
  start_time: string;
  end_time: string;
  is_overnight: boolean;
  is_off: boolean;
  is_holiday: boolean;
  holiday_name?: string | null;
  source: "roster" | "assignment" | "company_default" | "fallback";
  grace_period_mins: number;
  break_duration_mins: number;
  night_shift: boolean;
  night_premium_percent: number;
  working_days: string[];
}

export type FaceShiftSummary = AttendanceShiftSummary;

export interface BreakSession {
  id: string;
  break_start: string;
  break_end?: string | null;
  duration_minutes?: number | null;
  status: "active" | "completed";
  notes?: string;
}

export interface AttendanceRecord {
  id: string;
  employee_id: string;
  employee_name?: string;
  department?: string;
  date: string;
  check_in?: string | null;
  check_out?: string | null;
  status: AttendanceStatus | string;
  working_hours?: number | null;
  break_duration_hours?: number | null;
  total_break_minutes?: number | null;
  is_late?: boolean;
  late_minutes?: number;
  shift_name?: string;
  location?: string;
  notes?: string;
  verification_status?: string;
}

export interface AttendanceTodayResponse {
  checked_in: boolean;
  checked_out: boolean;
  check_in_time: string | null;
  check_out_time: string | null;
  working_hours: number | null;
  break_duration_hours: number | null;
  total_break_minutes: number | null;
  is_on_break: boolean;
  current_break: BreakSession | null;
  breaks: BreakSession[] | null;
  is_late: boolean;
  late_minutes: number | null;
  shift: AttendanceShiftSummary | null;
  is_face_enrolled: boolean;
  face_enrolled_at: string | null;
  verification_status: string | null;
  employee: EmployeeSummary | null;
  today_attendance: AttendanceRecord | null;
  timezone?: string;
  overtime_hours?: number | null;
}

export interface TodayAttendanceEmployee {
  id: string;
  employeeId: string;
  fullName: string;
  department: string;
  designation?: string;
  avatarUrl?: string;
  status: "present" | "late" | "absent" | "leave";
  checkInTime?: string | null;
  checkOutTime?: string | null;
  workingHours?: number | null;
  location?: string;
}

export interface AttendanceAnalyticsSummary {
  totalEmployees: number;
  present: number;
  late: number;
  absent: number;
  onLeave: number;
  onTimeRate?: number;
  averageWorkingHours?: number;
  checkedOutToday?: number;
}

export interface AttendanceTrendDataPoint {
  date: string;
  present: number;
  late: number;
  absent: number;
  onLeave: number;
  total: number;
}

export interface AttendanceTrendsResponse {
  trends: AttendanceTrendDataPoint[];
  dateRange: {
    start: string;
    end: string;
  };
}

export interface AttendanceDistributionResponse {
  present: number;
  late: number;
  absent: number;
  onLeave: number;
  total: number;
}

export interface WeeklyAttendanceDataPoint {
  day: string;
  date?: string;
  present: number;
  late: number;
  absent: number;
  onLeave: number;
  total: number;
}

export interface WeeklyAttendanceResponse {
  weekly: WeeklyAttendanceDataPoint[];
  dateRange: {
    start: string;
    end: string;
  };
  viewMode: "week" | "month" | string;
}

export interface AttendanceRateKPIResponse {
  currentRate: number;
  previousRate: number | null;
  changePercentagePoints: number | null;
  trend: "up" | "down" | "stable";
  period: {
    start: string;
    end: string;
  };
  previousPeriod: {
    start: string;
    end: string;
  } | null;
}

export interface AttendanceAnalyticsFilters {
  startDate?: string;
  endDate?: string;
  departmentId?: string;
  shiftId?: string;
  locationId?: string;
  viewMode?: "week" | "month" | string;
}

export type FaceChallengeOperation =
  | "FACE_ENROLL"
  | "FACE_CHECK_IN"
  | "FACE_CHECK_OUT"
  | "BREAK_START"
  | "BREAK_END";

export interface FaceChallengeResponse {
  challenge_token: string;
  challenge_id?: string;
  nonce?: string;
  operation: string;
  expires_at?: string;
  expires_in_seconds?: number;
}

export interface FaceStatusResponse {
  is_enrolled: boolean;
  enrolled_at?: string | null;
  faceRegistered?: boolean;
}

export interface FaceEnrollmentRequest {
  image_base64: string;
  allow_re_enroll?: boolean;
  challenge_token?: string;
  idempotency_key?: string;
}

export interface FaceEnrollmentResponse {
  success: boolean;
  message: string;
}

export type FaceEnrollResponse = FaceEnrollmentResponse;

export interface FaceAttendanceStatus {
  faceRegistered: boolean;
  checkedIn: boolean;
  checkedOut: boolean;
  checkInTime: string | null;
  checkOutTime: string | null;
  workingHours: number | null;
  message: string;
  raw: Record<string, unknown>;
  enrolled_at?: string | null;
  shift?: AttendanceShiftSummary | null;
  timezone?: string;
  errorCode?: string;
}

export interface CheckInPayload {
  latitude?: number | null;
  longitude?: number | null;
  accuracy?: number | null;
  deviceInfo?: string;
  device_info?: string;
  ipAddress?: string;
  ip_address?: string;
  notes?: string;
  file?: Blob | File;
  image_base64?: string;
  location?: {
    latitude: number;
    longitude: number;
    accuracy?: number;
  };
  work_mode?: string;
  idempotencyKey?: string;
  challengeToken?: string;
  challenge_token?: string;
  signal?: AbortSignal;
}

export type CheckInRequest = CheckInPayload;

export interface CheckOutPayload {
  latitude?: number | null;
  longitude?: number | null;
  accuracy?: number | null;
  deviceInfo?: string;
  device_info?: string;
  ipAddress?: string;
  ip_address?: string;
  notes?: string;
  file?: Blob | File;
  image_base64?: string;
  location?: {
    latitude: number;
    longitude: number;
    accuracy?: number;
  };
  work_mode?: string;
  idempotencyKey?: string;
  challengeToken?: string;
  challenge_token?: string;
  signal?: AbortSignal;
}

export type CheckOutRequest = CheckOutPayload;

export interface BreakPayload {
  image_base64?: string;
  file?: Blob | File;
  latitude?: number | null;
  longitude?: number | null;
  accuracy?: number | null;
  deviceInfo?: string;
  device_info?: string;
  notes?: string;
  reason?: string;
  ipAddress?: string;
  ip_address?: string;
  work_mode?: string;
  location?: {
    latitude: number;
    longitude: number;
    accuracy?: number;
  };
  idempotencyKey?: string;
  challengeToken?: string;
  challenge_token?: string;
  signal?: AbortSignal;
}

export type BreakStartRequest = BreakPayload;
export type BreakEndRequest = BreakPayload;

export interface AttendancePunchResult {
  id: string;
  employeeId?: string;
  employeeName?: string;
  time: string;
  checkInTime?: string | null;
  checkOutTime?: string | null;
  status: string;
  workingHours?: number | null;
  success: boolean;
  message?: string;
  isInsideGeofence?: boolean;
  breakDurationMinutes?: number;
  activeSeconds?: number;
}

export interface BreakSessionResponse {
  id: string;
  break_start: string;
  break_end?: string | null;
  duration_minutes?: number;
  status: string;
  success: boolean;
  message: string;
  isInsideGeofence?: boolean;
}

export interface GeofenceVerifyPayload {
  latitude: number;
  longitude: number;
  accuracy?: number;
  officeId?: string;
  office_id?: string;
}

export type GeofenceVerifyRequest = GeofenceVerifyPayload;

export interface GeofenceVerifyResult {
  isInside: boolean;
  distanceMeters?: number;
  officeName?: string;
  allowedRadiusMeters?: number;
  policy?: "strict" | "flexible" | "warning_only";
  message?: string;
}

export interface AttendanceHistoryItem {
  id: string;
  date: string;
  checkInTime: string | null;
  checkOutTime: string | null;
  workingHours: number | null;
  breakDurationMinutes?: number | null;
  employeeName?: string;
  status: AttendanceStatus | string;
  shiftName?: string;
  isLate?: boolean;
  lateMinutes?: number;
  location?: string;
  verificationStatus?: string;
}

export interface AttendanceHistoryResponse {
  page: number;
  limit: number;
  total: number;
  items: AttendanceHistoryItem[];
}

export interface TimelineEventItem {
  id: string;
  time: string;
  label: string;
  type: "checkin" | "checkout" | "break_start" | "break_end" | "regularization";
  notes?: string;
}

export type AttendanceTimelineEvent = TimelineEventItem;

export interface AttendanceErrorResponse {
  code: string;
  message: string;
  detail?: string;
  status: number;
}

export interface TodayPunchStatus {
  checkedIn: boolean;
  checkedOut: boolean;
  onBreak: boolean;
  checkInTime: string | null;
  checkOutTime: string | null;
  workingHours: number | null;
  breakDurationMinutes?: number | null;
  activeSeconds?: number | null;
  message?: string | null;
  attendanceId?: string | null;
  isLate?: boolean;
  lateMinutes?: number | null;
  overtimeHours?: number | null;
  breaks?: BreakSession[] | null;
  currentBreak?: BreakSession | null;
  shift?: AttendanceShiftSummary | null;
  timezone?: string;
  isFaceEnrolled?: boolean;
  faceEnrolledAt?: string | null;
  verificationStatus?: string | null;
  employee?: EmployeeSummary | null;
  todayAttendance?: AttendanceRecord | null;
  raw?: Record<string, unknown>;
}

// ─────────────────────────────────────────────────────────────
// Shift Management Types
// ─────────────────────────────────────────────────────────────

export type WeekDay = "Mon" | "Tue" | "Wed" | "Thu" | "Fri" | "Sat" | "Sun";

export const WEEK_DAYS: WeekDay[] = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export interface Shift {
  id: string;
  name: string;
  code: string;
  start_time: string;
  end_time: string;
  is_overnight: boolean;
  duration_minutes: number;
  work_hours: number;
  grace_period_minutes: number;
  break_duration_minutes: number;
  night_shift: boolean;
  night_premium_percent: number;
  working_days: WeekDay[];
  is_active: boolean;
  is_default: boolean;
  color: string;
  description: string;
  assigned_employees_count: number;
  created_at: string;
  updated_at: string;
}

export type ShiftItem = Shift;

export interface ShiftOption {
  id: string;
  name: string;
  code: string;
  start_time: string;
  end_time: string;
  is_overnight: boolean;
  is_active?: boolean;
}

export interface ShiftCreatePayload {
  name: string;
  code: string;
  start_time: string;
  end_time: string;
  grace_period_minutes: number;
  break_duration_minutes: number;
  night_shift: boolean;
  night_premium_percent: number;
  working_days: WeekDay[];
  color?: string;
  description?: string;
  is_active?: boolean;
}

export type ShiftUpdatePayload = Partial<ShiftCreatePayload>;

export interface ShiftAssignPayload {
  employee_ids: string[];
  effective_date: string;
  notes?: string;
}

export interface ShiftAssignResult {
  assigned_count: number;
  skipped: Array<{
    employee_id: string;
    reason: string;
  }>;
  effective_date: string;
}

export interface DeleteShiftResponse {
  success: boolean;
  reassigned?: boolean;
}

export interface ShiftEmployeesQueryParams {
  page?: number;
  limit?: number;
  search?: string;
}

export interface ShiftEmployeesResponse {
  items: Array<{
    id: string;
    employee_id: string;
    full_name: string;
    department: string;
    designation: string;
    effective_date: string;
    shift?: string;
    source?: string;
  }>;
  total: number;
  page: number;
  limit: number;
}

export interface ShiftChangeRequest {
  id: string;
  employee_id?: string;
  employee_name?: string;
  current_shift_id?: string | null;
  current_shift_name?: string | null;
  requested_shift_id: string;
  requested_shift_name: string;
  effective_date: string;
  reason: string;
  status: "pending" | "approved" | "rejected" | "cancelled";
  review_note?: string | null;
  created_at: string;
}

export interface CreateChangeRequestPayload {
  requested_shift_id: string;
  effective_date: string;
  reason: string;
  type?: "shift" | "roster";
  notes?: string;
}

export type ShiftChangeRequestPayload = CreateChangeRequestPayload;
export type ScheduleChangeRequestPayload = CreateChangeRequestPayload;

export interface ListChangeRequestsParams {
  status?: "pending" | "approved" | "rejected" | "cancelled";
  page?: number;
  limit?: number;
}

export interface ApproveChangeRequestPayload {
  note?: string;
  reviewNote?: string;
}

export interface RejectChangeRequestPayload {
  note: string;
  reviewNote?: string;
}

export interface ShiftListResponse {
  items: Shift[];
  total: number;
  page: number;
  limit: number;
  pages?: number;
  has_next?: boolean;
  has_previous?: boolean;
}

// ─────────────────────────────────────────────────────────────
// Self-Service Shift & Schedule Types
// ─────────────────────────────────────────────────────────────

export interface MyScheduleQueryParams {
  start_date?: string;
  end_date?: string;
}

export interface MyShiftInfo {
  id: string;
  name: string;
  code: string;
  start_time: string;
  end_time: string;
  is_overnight: boolean;
  is_off: boolean;
  is_holiday: boolean;
  holiday_name?: string | null;
  source: "roster" | "assignment" | "company_default" | "fallback";
  grace_period_mins: number;
  break_duration_mins: number;
  night_shift: boolean;
  night_premium_percent: number;
  working_days: WeekDay[];
  shiftType?: string;
}

export interface MyTodayShift {
  date: string;
  day: string;
  shift_name: string;
  start_time: string;
  end_time: string;
  is_overnight: boolean;
  is_off: boolean;
  is_holiday: boolean;
  holiday_name?: string | null;
  source: "roster" | "assignment" | "company_default" | "fallback";
  checked_in?: boolean;
  checked_out?: boolean;
  check_in_time?: string | null;
  check_out_time?: string | null;
  working_hours?: number | null;
  is_late?: boolean;
  late_minutes?: number;
}

export interface MyUpcomingShift {
  date: string;
  day: string;
  shift_name: string;
  start_time: string;
  end_time: string;
  is_overnight: boolean;
  is_off: boolean;
  is_holiday: boolean;
  holiday_name?: string | null;
  source: "roster" | "assignment" | "company_default" | "fallback";
  working_hours: number | null;
}

export interface MyShiftHistory {
  attendance_id: string;
  date: string;
  day: string;
  shift_name: string;
  scheduled_start?: string;
  scheduled_end?: string;
  check_in_time?: string | null;
  check_out_time?: string | null;
  working_hours?: number | null;
  overtime_hours?: number | null;
  status:
    | "Present"
    | "Late"
    | "Half Day"
    | "Absent"
    | "On Leave"
    | "Off"
    | "Holiday"
    | "Auto Closed"
    | string;
  is_late?: boolean;
  late_minutes?: number;
  is_early_checkout?: boolean;
  early_minutes?: number;
  auto_closed?: boolean;
}

export interface MyScheduleData {
  has_assigned_shift: boolean;
  timezone: string;
  employee: {
    id: string;
    employee_id: string;
    full_name: string;
    department: string;
    designation: string;
    branch: string;
  };
  current_shift: MyShiftInfo | null;
  today: MyTodayShift | null;
  upcoming: MyUpcomingShift[];
  history: MyShiftHistory[];
}

export type UpcomingShiftItem = MyUpcomingShift;
export type ShiftHistoryItem = MyShiftHistory;

export type EmployeeShiftInfo =
  | MyShiftInfo
  | {
      shiftName: string;
      shiftType: string;
      startTime: string;
      endTime: string;
      breakDuration: string;
      breakWindow: string;
      totalWorkingHours: number;
      gracePeriodMinutes: number;
      nightPremiumPercent: number;
      workingDays: string[] | WeekDay[];
      description: string;
    };

export interface EmployeeShiftScheduleData {
  hasAssignedShift: boolean;
  employeeId: string;
  employeeName: string;
  department: string;
  designation: string;
  branch: string;
  currentShift: EmployeeShiftInfo | null;
  todayShift: {
    date: string;
    day: string;
    shift: EmployeeShiftInfo & {
      shiftName: string;
      startTime: string;
      endTime: string;
      breakDuration: string;
      breakWindow: string;
      totalWorkingHours: number;
      gracePeriodMinutes: number;
      nightPremiumPercent: number;
      workingDays: string[] | WeekDay[];
    };
    checkedIn: boolean;
    checkedOut: boolean;
    checkInTime: string | null;
    checkOutTime: string | null;
    workingHours: number | null;
    isOffDay: boolean;
  } | null;
  upcomingShifts: Array<{
    id: string;
    date: string;
    day: string;
    shiftName: string;
    startTime: string;
    endTime: string;
    breakDuration: string;
    workingHours: number | null;
    shiftType: string;
    status: "Scheduled" | "Off Day" | "Holiday";
  }>;
  shiftHistory: Array<{
    id: string;
    date: string;
    day: string;
    shiftName: string;
    checkInTime: string | null;
    checkOutTime: string | null;
    workingHours: number | null;
    status: string;
  }>;
}

// ─────────────────────────────────────────────────────────────
// Roster Types
// ─────────────────────────────────────────────────────────────

export interface RosterEntryRecord {
  id: string;
  employeeId: string;
  employeeCode?: string;
  employeeName: string;
  department: string;
  designation: string;
  date: string;
  shift: string;
  shiftId?: string;
  startTime: string;
  endTime: string;
  workingHours: number | null;
  breakTime: string;
  location: string;
  manager: string;
  status: "Approved" | "Pending" | "Rejected";
  isOvernight?: boolean;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
  // snake_case aliases for API compat
  employee_id?: string;
  employee_name?: string;
  shift_id?: string;
  start_time?: string;
  end_time?: string;
  working_hours?: number | null;
  break_time?: string;
}

export type RosterItem = RosterEntryRecord;

export interface RosterListResponse {
  items: RosterEntryRecord[];
  total: number;
  page: number;
  limit: number;
}

export interface RosterCreatePayload {
  employeeId: string;
  date: string;
  shift: string;
  shiftId?: string;
  startTime: string;
  endTime: string;
  workingHours?: number | null;
  breakTime: string;
  location: string;
  status: "Approved" | "Pending" | "Rejected";
  recurring?: boolean;
  notes?: string;
  // snake_case aliases
  employee_id?: string;
  shift_id?: string;
  start_time?: string;
  end_time?: string;
  working_hours?: number | null;
  break_time?: string;
}

export type RosterUpdatePayload = Partial<RosterCreatePayload>;

export interface RosterDayItem {
  id: string;
  date: string;
  day: string;
  shiftName: string;
  startTime: string;
  endTime: string;
  workingHours: number | null;
  status: "Working" | "Weekly Off" | "Holiday" | "Leave" | "Rest Day";
  isOvernight?: boolean;
  notes?: string;
}

export interface RosterPlanCreatePayload {
  name: string;
  department?: string;
  location?: string;
  start_date: string;
  end_date: string;
  shift_id?: string;
  employee_ids?: string[];
  notes?: string;
}

export interface RosterPlanRecord {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  status: string;
  created_at?: string;
}

export interface ShiftViolationRecord {
  id?: string;
  employee_id?: string;
  employee_name?: string;
  date?: string;
  violation_type?: string;
  severity?: string;
  message?: string;
}

export interface ShiftViolationsResponse {
  items: ShiftViolationRecord[];
  total: number;
}

// ─────────────────────────────────────────────────────────────
// Holiday Types
// ─────────────────────────────────────────────────────────────

export type HolidayType = "Public" | "Company" | "Regional" | "Optional";

export interface HolidayRecord {
  id: string;
  name: string;
  description: string;
  date: string;
  type: HolidayType;
  country?: string;
  state?: string;
  office: string;
  department?: string;
  status: "Active" | "Archived";
  createdBy?: string | null;
  createdDate?: string | null;
  updatedDate?: string | null;
  notes?: string;
  color?: string;
  recurring: boolean;
  everyYear: boolean;
  applyToAll: boolean;
  // snake_case aliases
  holiday_name?: string;
  holiday_date?: string;
  holiday_type?: string;
  branch?: string;
  is_recurring?: boolean;
  created_by?: string | null;
  created_date?: string | null;
  updated_date?: string | null;
  every_year?: boolean;
  apply_to_all?: boolean;
}

export type HolidayItem = HolidayRecord;

export interface HolidayCreatePayload {
  name: string;
  description?: string;
  date: string;
  type: HolidayType;
  office?: string;
  branch?: string;
  country?: string;
  state?: string;
  department?: string;
  color?: string;
  recurring?: boolean;
  everyYear?: boolean;
  applyToAll?: boolean;
  notes?: string;
  every_year?: boolean;
  apply_to_all?: boolean;
}

export type HolidayUpdatePayload = Partial<HolidayCreatePayload>;

// ─────────────────────────────────────────────────────────────
// Errors & Contracts
// ─────────────────────────────────────────────────────────────

export type ShiftApiErrorCode =
  | "DUPLICATE_SHIFT_NAME"
  | "DUPLICATE_SHIFT_CODE"
  | "SHIFT_IS_DEFAULT"
  | "SHIFT_HAS_ASSIGNMENTS"
  | "INVALID_EMPLOYEES"
  | "ASSIGNMENT_CONFLICT"
  | "CHANGE_REQUEST_INVALID_STATE"
  | "INVALID_TIME_FORMAT"
  | "SHIFT_INACTIVE"
  | "ENDPOINT_UNAVAILABLE";

export class ApiContractError extends Error {
  constructor(
    message: string,
    public readonly payload: unknown,
    public readonly missingFields: string[]
  ) {
    super(message);
    this.name = "ApiContractError";
  }
}
