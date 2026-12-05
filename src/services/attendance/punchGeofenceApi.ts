import axios from "axios";
import { api, type RequestOptions } from "@/api";
import {
  TodayPunchStatus,
  CheckInPayload,
  CheckOutPayload,
  BreakPayload,
  AttendancePunchResult,
  TimelineEventItem,
  AttendanceHistoryItem,
  GeofenceVerifyPayload,
  GeofenceVerifyResult,
} from "./types";
import {
  extractObjectPayload,
  extractErrorCode,
  extractFaceApiError,
  parseTodayPunchData,
  mapTimelineFromFaceMe,
  mapAttendanceHistoryItems,
} from "./helpers";

// ─────────────────────────────────────────────────────────────
// 2. Check In / Check Out / Break / Geofence
// Canonical endpoints under /api/v1/attendance/
// ─────────────────────────────────────────────────────────────

let inFlightFaceMeRequest: Promise<unknown> | null = null;

function buildMutationRequestOptions(payload?: {
  idempotencyKey?: string;
  signal?: AbortSignal;
}): RequestOptions | undefined {
  const opts: RequestOptions = {};
  if (payload?.idempotencyKey) {
    opts.headers = { "Idempotency-Key": payload.idempotencyKey };
  }
  if (payload?.signal) {
    opts.signal = payload.signal;
  }
  return Object.keys(opts).length > 0 ? opts : undefined;
}

function createAbortError(): Error {
  const err = new Error("Request aborted");
  err.name = "AbortError";
  return err;
}

function awaitWithSignal<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) {
    return Promise.reject(createAbortError());
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      reject(createAbortError());
    };
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (err) => {
        signal.removeEventListener("abort", onAbort);
        reject(err);
      }
    );
  });
}

/**
 * Single-flight shared fetcher for GET /api/v1/attendance/face/me.
 * Prevents duplicate concurrent requests during the same refresh cycle.
 */
export async function fetchFaceMeRaw(options?: { signal?: AbortSignal }): Promise<unknown> {
  if (options?.signal?.aborted) {
    throw createAbortError();
  }

  if (!inFlightFaceMeRequest) {
    const reqPromise = api.get("attendance/face/me").finally(() => {
      if (inFlightFaceMeRequest === reqPromise) {
        inFlightFaceMeRequest = null;
      }
    });
    inFlightFaceMeRequest = reqPromise;
  }

  return awaitWithSignal(inFlightFaceMeRequest, options?.signal);
}

/**
 * Get current authenticated employee's punch status for today.
 * Calls GET /api/v1/attendance/face/me (canonical endpoint).
 * Parses active sessions, status strings, timestamps, and open check-in state.
 */
export async function getMyTodayStatus(options?: { signal?: AbortSignal }): Promise<TodayPunchStatus> {
  const res = await fetchFaceMeRaw(options);
  return parseTodayPunchData(res);
}

/**
 * Perform attendance check-in.
 * Calls POST /api/v1/attendance/face/check-in (canonical endpoint).
 * Requires image_base64 for face verification.
 */
export async function checkIn(payload: CheckInPayload): Promise<AttendancePunchResult> {
  if (!payload.image_base64) {
    throw new Error("A face photo is required for check-in. Please look directly into the camera.");
  }

  const body: Record<string, any> = {
    image_base64: payload.image_base64,
    device_info: payload.deviceInfo || (typeof navigator !== "undefined" ? navigator.userAgent : "Web"),
  };

  if (payload.latitude != null && payload.longitude != null) {
    body.location = {
      latitude: payload.latitude,
      longitude: payload.longitude,
      accuracy: payload.accuracy ?? undefined,
    };
  }
  if (payload.notes) {
    body.notes = payload.notes;
  }
  if (payload.ipAddress) {
    body.ip_address = payload.ipAddress;
  }
  if (payload.work_mode) {
    body.work_mode = payload.work_mode;
  }
  const challengeToken = payload.challengeToken ?? payload.challenge_token;
  if (challengeToken) {
    body.challenge_token = challengeToken;
  }

  try {
    const requestOptions = buildMutationRequestOptions(payload);
    const res: any = requestOptions
      ? await api.post("attendance/face/check-in", body, requestOptions)
      : await api.post("attendance/face/check-in", body);
    const data = extractObjectPayload<any>(res);
    return {
      id: data.id || data.attendance_id || "",
      employeeId: data.employee_id || data.employeeId,
      employeeName: data.employee_name || data.employeeName,
      time: data.check_in_time || data.time || new Date().toISOString(),
      checkInTime: data.check_in_time || data.time || new Date().toISOString(),
      status: data.status || "checked-in",
      workingHours: data.working_hours ?? data.workingHours ?? null,
      success: true,
      message: res.message || data.message || "Attendance Verified & Marked Successfully!",
      isInsideGeofence: data.is_inside_geofence ?? data.isInsideGeofence,
      breakDurationMinutes: data.break_duration_minutes ?? data.breakDurationMinutes ?? undefined,
      activeSeconds: data.active_seconds ?? data.activeSeconds ?? undefined,
    };
  } catch (err: any) {
    const errorCode = extractErrorCode(err);
    const errorMsg = extractFaceApiError(err);
    const httpStatus = err?.response?.status || err?.status;

    const enrichedError: any = new Error(errorMsg);
    enrichedError.status = httpStatus;
    enrichedError.errorCode = errorCode;
    enrichedError.response = err?.response;
    throw enrichedError;
  }
}

/**
 * Perform attendance check-out.
 * Calls POST /api/v1/attendance/face/check-out (canonical endpoint).
 * Requires image_base64 for face verification.
 */
export async function checkOut(payload: CheckOutPayload): Promise<AttendancePunchResult> {
  if (!payload.image_base64) {
    throw new Error("A face photo is required for check-out. Please enable your camera and capture your face.");
  }

  const body: Record<string, any> = {
    image_base64: payload.image_base64,
    device_info: payload.deviceInfo || (typeof navigator !== "undefined" ? navigator.userAgent : "Web"),
  };

  if (payload.latitude != null && payload.longitude != null) {
    body.location = {
      latitude: payload.latitude,
      longitude: payload.longitude,
      accuracy: payload.accuracy ?? undefined,
    };
  }
  if (payload.notes) {
    body.notes = payload.notes;
  }
  if (payload.ipAddress) {
    body.ip_address = payload.ipAddress;
  }
  if (payload.work_mode) {
    body.work_mode = payload.work_mode;
  }
  const challengeToken = payload.challengeToken ?? payload.challenge_token;
  if (challengeToken) {
    body.challenge_token = challengeToken;
  }

  try {
    const requestOptions = buildMutationRequestOptions(payload);
    const res: any = requestOptions
      ? await api.post("attendance/face/check-out", body, requestOptions)
      : await api.post("attendance/face/check-out", body);
    const data = extractObjectPayload<any>(res);
    return {
      id: data.id || data.attendance_id || "",
      employeeId: data.employee_id || data.employeeId,
      employeeName: data.employee_name || data.employeeName,
      time: data.check_out_time || data.time || new Date().toISOString(),
      checkOutTime: data.check_out_time || data.time || new Date().toISOString(),
      status: data.status || "checked-out",
      workingHours: data.working_hours ?? data.workingHours ?? null,
      success: true,
      message: res.message || data.message || "Attendance Verified & Marked Successfully!",
      isInsideGeofence: data.is_inside_geofence ?? data.isInsideGeofence,
      breakDurationMinutes: data.break_duration_minutes ?? data.breakDurationMinutes ?? undefined,
      activeSeconds: data.active_seconds ?? data.activeSeconds ?? undefined,
    };
  } catch (err: any) {
    const errorCode = extractErrorCode(err);
    const errorMsg = extractFaceApiError(err);
    const httpStatus = err?.response?.status || err?.status;

    const enrichedError: any = new Error(errorMsg);
    enrichedError.status = httpStatus;
    enrichedError.errorCode = errorCode;
    enrichedError.response = err?.response;
    throw enrichedError;
  }
}

/**
 * Start employee break with live face verification.
 * Calls POST /api/v1/attendance/break/start (canonical endpoint).
 * Requires image_base64 for face verification.
 */
export async function startBreak(payload?: BreakPayload): Promise<AttendancePunchResult> {
  if (!payload?.image_base64) {
    throw new Error("A face photo is required for break verification. Please look directly into the camera.");
  }

  const body: Record<string, any> = {
    image_base64: payload.image_base64,
    device_info: payload.deviceInfo || (typeof navigator !== "undefined" ? navigator.userAgent : "Web"),
  };

  if (payload.latitude != null && payload.longitude != null) {
    body.location = {
      latitude: payload.latitude,
      longitude: payload.longitude,
      accuracy: payload.accuracy ?? undefined,
    };
  }
  if (payload.notes) {
    body.notes = payload.notes;
  }
  if (payload.ipAddress) {
    body.ip_address = payload.ipAddress;
  }
  if (payload.work_mode) {
    body.work_mode = payload.work_mode;
  }
  const challengeToken = payload.challengeToken ?? payload.challenge_token;
  if (challengeToken) {
    body.challenge_token = challengeToken;
  }

  try {
    const requestOptions = buildMutationRequestOptions(payload);
    const res: any = requestOptions
      ? await api.post("attendance/break/start", body, requestOptions)
      : await api.post("attendance/break/start", body);
    const data = extractObjectPayload<any>(res);
    return {
      id: data.id || data.break_id || data.attendance_id || "",
      time: data.time || data.break_start || new Date().toISOString(),
      status: data.status || "on-break",
      success: true,
      message: res.message || data.message || "Break started successfully",
      employeeId: data.employee_id || data.employeeId,
      employeeName: data.employee_name || data.employeeName,
      isInsideGeofence: data.is_inside_geofence ?? data.isInsideGeofence,
      breakDurationMinutes: data.break_duration_minutes ?? data.breakDurationMinutes ?? undefined,
      activeSeconds: data.active_seconds ?? data.activeSeconds ?? undefined,
    };
  } catch (err: any) {
    const errorCode = extractErrorCode(err);
    const errorMsg = extractFaceApiError(err);
    const httpStatus = err?.response?.status || err?.status;

    const enrichedError: any = new Error(errorMsg);
    enrichedError.status = httpStatus;
    enrichedError.errorCode = errorCode;
    enrichedError.response = err?.response;
    throw enrichedError;
  }
}

/**
 * End employee break with live face verification.
 * Calls POST /api/v1/attendance/break/end (canonical endpoint).
 * Requires image_base64 for face verification.
 */
export async function endBreak(payload?: BreakPayload): Promise<AttendancePunchResult> {
  if (!payload?.image_base64) {
    throw new Error("A face photo is required for break verification. Please look directly into the camera.");
  }

  const body: Record<string, any> = {
    image_base64: payload.image_base64,
    device_info: payload.deviceInfo || (typeof navigator !== "undefined" ? navigator.userAgent : "Web"),
  };

  if (payload.latitude != null && payload.longitude != null) {
    body.location = {
      latitude: payload.latitude,
      longitude: payload.longitude,
      accuracy: payload.accuracy ?? undefined,
    };
  }
  if (payload.notes) {
    body.notes = payload.notes;
  }
  if (payload.ipAddress) {
    body.ip_address = payload.ipAddress;
  }
  if (payload.work_mode) {
    body.work_mode = payload.work_mode;
  }
  const challengeToken = payload.challengeToken ?? payload.challenge_token;
  if (challengeToken) {
    body.challenge_token = challengeToken;
  }

  try {
    const requestOptions = buildMutationRequestOptions(payload);
    const res: any = requestOptions
      ? await api.post("attendance/break/end", body, requestOptions)
      : await api.post("attendance/break/end", body);
    const data = extractObjectPayload<any>(res);
    return {
      id: data.id || data.break_id || data.attendance_id || "",
      time: data.time || data.break_end || new Date().toISOString(),
      status: data.status || "checked-in",
      workingHours: data.working_hours ?? data.workingHours ?? null,
      success: true,
      message: res.message || data.message || "Break ended successfully",
      employeeId: data.employee_id || data.employeeId,
      employeeName: data.employee_name || data.employeeName,
      isInsideGeofence: data.is_inside_geofence ?? data.isInsideGeofence,
      breakDurationMinutes: data.break_duration_minutes ?? data.breakDurationMinutes ?? undefined,
      activeSeconds: data.active_seconds ?? data.activeSeconds ?? undefined,
    };
  } catch (err: any) {
    const errorCode = extractErrorCode(err);
    const errorMsg = extractFaceApiError(err);
    const httpStatus = err?.response?.status || err?.status;

    const enrichedError: any = new Error(errorMsg);
    enrichedError.status = httpStatus;
    enrichedError.errorCode = errorCode;
    enrichedError.response = err?.response;
    throw enrichedError;
  }
}

/**
 * Fetch today's activity timeline from today's attendance status.
 * Uses the canonical attendance status response (shared single-flight fetch)
 * and formats timestamps in the organization's configured timezone.
 */
export async function getTimeline(
  organizationTimezone?: string | null,
  options?: { signal?: AbortSignal }
): Promise<TimelineEventItem[]> {
  try {
    const res = await fetchFaceMeRaw(options);
    return mapTimelineFromFaceMe(res, organizationTimezone);
  } catch (err: any) {
    if (axios.isCancel(err) || err?.name === "AbortError") {
      throw err;
    }
    return [];
  }
}

/**
 * Fetch personal paginated daily attendance history from backend.
 * Calls GET /api/v1/attendance/face/history.
 * Uses backend-provided status and is_late values, not hardcoded rules.
 */
export async function getMyAttendanceHistory(
  page = 1,
  limit = 20,
  options?: { timeZone?: string | null; signal?: AbortSignal }
): Promise<{
  page: number;
  limit: number;
  total: number;
  items: AttendanceHistoryItem[];
}> {
  try {
    const path = `attendance/face/history?page=${page}&limit=${limit}`;
    const res: any = options?.signal
      ? await api.get(path, { signal: options.signal })
      : await api.get(path);
    const { items, total } = mapAttendanceHistoryItems(res, options?.timeZone);

    return {
      page,
      limit,
      total,
      items,
    };
  } catch (err: any) {
    if (axios.isCancel(err) || err?.name === "AbortError") {
      throw err;
    }
    const status = err?.response?.status ?? err?.status;
    if (status === 401 || status === 403) {
      throw err;
    }
    console.warn("Could not fetch attendance history:", err);
    return {
      page,
      limit,
      total: 0,
      items: [],
    };
  }
}

/**
 * Backend geofence validation.
 * Calls POST /api/v1/attendance/geofence/verify
 */
export async function verifyGeofence(coords: GeofenceVerifyPayload): Promise<GeofenceVerifyResult> {
  const res: any = await api.post("attendance/geofence/verify", {
    latitude: coords.latitude,
    longitude: coords.longitude,
    accuracy: coords.accuracy,
  });
  const data = extractObjectPayload<any>(res);
  return {
    isInside: Boolean(data.is_inside ?? data.isInside),
    distanceMeters: data.distance_meters ?? data.distanceMeters,
    officeName: data.office_name ?? data.officeName,
    allowedRadiusMeters: data.allowed_radius_meters ?? data.allowedRadiusMeters,
    policy: data.policy,
    message: data.message,
  };
}
