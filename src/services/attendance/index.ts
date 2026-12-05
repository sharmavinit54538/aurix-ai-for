import { getTodayAttendance, getAttendanceAnalytics, getAttendanceTrends, getAttendanceDistribution, getWeeklyAttendance, getAttendanceRateKPI } from "./todayAttendanceApi";
import {
  fetchFaceMeRaw,
  getMyTodayStatus,
  checkIn,
  checkOut,
  startBreak,
  endBreak,
  getTimeline,
  getMyAttendanceHistory,
  verifyGeofence,
} from "./punchGeofenceApi";
import {
  getConsolidatedFaceAttendanceState,
  getFaceAttendanceStatus,
  getFaceStatus,
  requestFaceVerificationChallenge,
  enrollFace,
} from "./faceBiometricsApi";
import {
  getShifts,
  createShift,
  updateShift,
  assignShift,
  deleteShift,
} from "./shiftsApi";
import {
  getRosters,
  createRoster,
  updateRoster,
  deleteRoster,
} from "./rostersApi";
import {
  getHolidays,
  createHoliday,
  updateHoliday,
  deleteHoliday,
  importHolidays,
  archiveHoliday,
  restoreHoliday,
  exportHolidays,
  getHolidayStatistics,
} from "./holidaysApi";
import {
  resolveCurrentEmployee,
  getMyShiftSchedule,
  getMyRoster,
  requestScheduleChange,
} from "./portalSelfServiceApi";
import {
  AttendanceTrendDataPoint,
  AttendanceTrendsResponse,
  AttendanceDistributionResponse,
  WeeklyAttendanceDataPoint,
  WeeklyAttendanceResponse,
  AttendanceRateKPIResponse,
  AttendanceAnalyticsFilters,
  ShiftItem,
  CreateChangeRequestPayload,
  ApproveChangeRequestPayload,
  RejectChangeRequestPayload,
} from "./types";

export * from "./types";
export * from "./helpers";
export * from "./todayAttendanceApi";
export * from "./punchGeofenceApi";
export * from "./faceBiometricsApi";
export * from "./shiftsApi";
export * from "./rostersApi";
export * from "./holidaysApi";
export * from "./portalSelfServiceApi";

// ─────────────────────────────────────────────────────────────
// Centralized Attendance API Service Object
// ─────────────────────────────────────────────────────────────

export const attendanceApi = {
  // 1. Attendance Hub & Today's Attendance
  getTodayAttendance,
  getAttendanceAnalytics,
  getAttendanceTrends,
  getAttendanceDistribution,
  getWeeklyAttendance,
  getAttendanceRateKPI,

  // 2. Check In / Check Out / Break / Geofence
  fetchFaceMeRaw,
  getConsolidatedFaceAttendanceState,
  getMyTodayStatus,
  getFaceAttendanceStatus,
  getFaceStatus,
  requestFaceVerificationChallenge,
  enrollFace,
  checkIn,
  checkOut,
  startBreak,
  endBreak,
  getTimeline,
  getMyAttendanceHistory,
  verifyGeofence,

  // 3. Shifts Management
  getShifts,
  createShift,
  updateShift,
  assignShift,
  deleteShift,

  // 4. Rosters Management
  getRosters,
  createRoster,
  updateRoster,
  deleteRoster,

  // 5. Holidays Management
  getHolidays,
  createHoliday,
  updateHoliday,
  deleteHoliday,
  importHolidays,
  archiveHoliday,
  restoreHoliday,
  exportHolidays,
  getHolidayStatistics,

  // 6. Employee Portal Self-Service Methods
  resolveCurrentEmployee,
  getMyShiftSchedule,
  getMyRoster,
  requestScheduleChange,
};

export default attendanceApi;
