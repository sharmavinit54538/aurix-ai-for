import axios from "axios";
import { api, type RequestOptions } from "@/api";
import {
  AttendanceTodayResponse,
  FaceAttendanceStatus,
  FaceChallengeOperation,
  FaceChallengeResponse,
  FaceEnrollResponse,
  FaceStatusResponse,
  TimelineEventItem,
  TodayPunchStatus,
} from "./types";
import {
  extractObjectPayload,
  extractErrorCode,
  extractFaceApiError,
  mapAttendanceTodayFromFaceMe,
  mapTimelineFromFaceMe,
  parseTodayPunchData,
} from "./helpers";
import { fetchFaceMeRaw } from "./punchGeofenceApi";

// ─────────────────────────────────────────────────────────────
// Face Biometrics & Registration API
// ─────────────────────────────────────────────────────────────

export interface ConsolidatedFaceAttendanceState {
  punchStatus: TodayPunchStatus;
  todayAttendance: AttendanceTodayResponse;
  timeline: TimelineEventItem[];
  faceAttendanceStatus: FaceAttendanceStatus;
}

/**
 * Pure mapper: extracts FaceAttendanceStatus from a GET /api/v1/attendance/face/me response
 * and reports whether the response explicitly carried an enrollment flag.
 */
export function mapFaceAttendanceStatusFromResponse(res: unknown): {
  status: FaceAttendanceStatus;
  hasExplicitEnrollmentFlag: boolean;
} {
  const data = extractObjectPayload<any>(res);

  let faceRegistered = false;
  let hasExplicitEnrollmentFlag = true;

  if (typeof data.is_face_enrolled === "boolean") faceRegistered = data.is_face_enrolled;
  else if (typeof data.isFaceEnrolled === "boolean") faceRegistered = data.isFaceEnrolled;
  else if (typeof data.face_registered === "boolean") faceRegistered = data.face_registered;
  else if (typeof data.faceRegistered === "boolean") faceRegistered = data.faceRegistered;
  else if (typeof data.is_enrolled === "boolean") faceRegistered = data.is_enrolled;
  else if (typeof data.isEnrolled === "boolean") faceRegistered = data.isEnrolled;
  else if (typeof data.face_enrolled === "boolean") faceRegistered = data.face_enrolled;
  else if (typeof data.faceEnrolled === "boolean") faceRegistered = data.faceEnrolled;
  else if (typeof data.enrolled === "boolean") faceRegistered = data.enrolled;
  else if (typeof data.has_face === "boolean") faceRegistered = data.has_face;
  else if (typeof data.hasFace === "boolean") faceRegistered = data.hasFace;
  else if (data.enrollment_status === "enrolled" || data.enrollmentStatus === "enrolled") faceRegistered = true;
  else if (data.enrollment_status === "not_enrolled" || data.enrollmentStatus === "not_enrolled") faceRegistered = false;
  else {
    // No explicit enrollment flag present in response — do NOT assume enrolled
    faceRegistered = false;
    hasExplicitEnrollmentFlag = false;
  }

  const enrolledAt =
    data.face_enrolled_at ||
    data.faceEnrolledAt ||
    data.enrolled_at ||
    data.enrolledAt ||
    null;

  const punchStatus = parseTodayPunchData(res);

  return {
    hasExplicitEnrollmentFlag,
    status: {
      faceRegistered,
      checkedIn: punchStatus.checkedIn,
      checkedOut: punchStatus.checkedOut,
      checkInTime: punchStatus.checkInTime,
      checkOutTime: punchStatus.checkOutTime,
      workingHours: punchStatus.workingHours,
      message: data.message || "",
      raw: data,
      enrolled_at: enrolledAt,
      shift: data.shift,
      timezone: data.timezone || data.organization_timezone || data.company_timezone,
    },
  };
}

function isCancellationError(err: unknown): boolean {
  return (
    axios.isCancel(err) ||
    (err instanceof Error && err.name === "AbortError")
  );
}

function mapFaceMeErrorToStatus(err: any): FaceAttendanceStatus {
  const errorCode = extractErrorCode(err);
  const errorMsg = extractFaceApiError(err);
  const status = err?.response?.status || err?.status;

  const isNotEnrolled =
    errorCode === "FACE_NOT_ENROLLED" ||
    errorCode === "face_not_enrolled" ||
    errorCode === "NOT_ENROLLED" ||
    errorCode === "USER_NOT_ENROLLED" ||
    errorMsg.toLowerCase().includes("face not enrolled") ||
    errorMsg.toLowerCase().includes("face not registered") ||
    errorMsg.toLowerCase().includes("no face registered") ||
    errorMsg.toLowerCase().includes("face is not registered") ||
    errorMsg.toLowerCase().includes("face registration required") ||
    errorMsg.toLowerCase().includes("not enrolled");

  if (isNotEnrolled) {
    return {
      faceRegistered: false,
      checkedIn: false,
      checkedOut: false,
      checkInTime: null,
      checkOutTime: null,
      workingHours: null,
      message: errorMsg,
      raw: {},
      errorCode: errorCode || "FACE_NOT_ENROLLED",
      enrolled_at: null,
    };
  }

  if (status === 404) {
    const isFaceMissing =
      errorMsg.toLowerCase().includes("face") ||
      errorMsg.toLowerCase().includes("profile") ||
      errorMsg.toLowerCase().includes("biometric");

    return {
      faceRegistered: !isFaceMissing,
      checkedIn: false,
      checkedOut: false,
      checkInTime: null,
      checkOutTime: null,
      workingHours: null,
      message: errorMsg || "No attendance record for today.",
      raw: {},
      enrolled_at: null,
    };
  }

  throw err;
}

/**
 * Get the authenticated employee's face attendance status.
 * Calls GET /api/v1/attendance/face/me (shared single-flight fetch) or maps a pre-fetched response.
 * Falls back to GET /api/v1/attendance/face-status when enrollment status is not included.
 */
export async function getFaceAttendanceStatus(options?: {
  signal?: AbortSignal;
  rawResponse?: unknown;
}): Promise<FaceAttendanceStatus> {
  try {
    const res =
      options?.rawResponse !== undefined
        ? options.rawResponse
        : await fetchFaceMeRaw({ signal: options?.signal });

    const { status, hasExplicitEnrollmentFlag } = mapFaceAttendanceStatusFromResponse(res);

    if (!hasExplicitEnrollmentFlag) {
      try {
        const faceStatus = await getFaceStatus({ signal: options?.signal });
        status.faceRegistered = Boolean(faceStatus.faceRegistered ?? faceStatus.is_enrolled);
        if (faceStatus.enrolled_at) {
          status.enrolled_at = faceStatus.enrolled_at;
        }
      } catch (faceStatusErr) {
        if (isCancellationError(faceStatusErr)) {
          throw faceStatusErr;
        }
        status.faceRegistered = false;
      }
    }

    return status;
  } catch (err: any) {
    if (isCancellationError(err)) {
      throw err;
    }
    return mapFaceMeErrorToStatus(err);
  }
}

/**
 * Consolidated fetch for CheckInPage: executes GET /api/v1/attendance/face/me ONCE
 * and derives punch status, today's attendance response, timeline, and face status
 * via pure mapping functions. Calls GET /api/v1/attendance/face-status only if
 * enrollment status is absent from the shared response.
 */
export async function getConsolidatedFaceAttendanceState(options?: {
  timeZone?: string | null;
  signal?: AbortSignal;
}): Promise<ConsolidatedFaceAttendanceState> {
  try {
    const rawRes = await fetchFaceMeRaw({ signal: options?.signal });
    const punchStatus = parseTodayPunchData(rawRes);
    const todayAttendance = mapAttendanceTodayFromFaceMe(rawRes);
    const timeline = mapTimelineFromFaceMe(rawRes, options?.timeZone || todayAttendance.timezone);
    const faceAttendanceStatus = await getFaceAttendanceStatus({
      signal: options?.signal,
      rawResponse: rawRes,
    });

    todayAttendance.is_face_enrolled = faceAttendanceStatus.faceRegistered;
    todayAttendance.face_enrolled_at = faceAttendanceStatus.enrolled_at ?? todayAttendance.face_enrolled_at;

    return {
      punchStatus,
      todayAttendance,
      timeline,
      faceAttendanceStatus,
    };
  } catch (err: any) {
    if (isCancellationError(err)) {
      throw err;
    }
    const mappedStatus = mapFaceMeErrorToStatus(err);
    const isNotEnrolled = mappedStatus.errorCode === "FACE_NOT_ENROLLED";
    const status = err?.response?.status || err?.status;

    if (status === 404 && !isNotEnrolled) {
      try {
        const fs = await getFaceStatus({ signal: options?.signal });
        mappedStatus.faceRegistered = Boolean(fs.faceRegistered ?? fs.is_enrolled);
        mappedStatus.enrolled_at = fs.enrolled_at ?? null;
      } catch (faceErr: any) {
        if (isCancellationError(faceErr)) {
          throw faceErr;
        }
        const fsStatus = faceErr?.response?.status || faceErr?.status;
        if (fsStatus === 401 || fsStatus === 403) {
          throw faceErr;
        }
      }
    }

    const emptyToday = mapAttendanceTodayFromFaceMe({});
    emptyToday.is_face_enrolled = mappedStatus.faceRegistered;
    emptyToday.face_enrolled_at = mappedStatus.enrolled_at ?? null;
    emptyToday.verification_status = mappedStatus.message || null;

    return {
      punchStatus: parseTodayPunchData({}),
      todayAttendance: emptyToday,
      timeline: [],
      faceAttendanceStatus: mappedStatus,
    };
  }
}

/**
 * Get employee face enrollment status (dedicated endpoint).
 * Calls GET /api/v1/attendance/face-status (canonical endpoint).
 * This is the authoritative source for enrollment status.
 */
export async function getFaceStatus(options?: {
  signal?: AbortSignal;
}): Promise<FaceStatusResponse> {
  try {
    const res: any = options?.signal
      ? await api.get("attendance/face-status", { signal: options.signal })
      : await api.get("attendance/face-status");
    const data = extractObjectPayload<any>(res);
    const isEnrolled = Boolean(
      data.is_enrolled ??
      data.isEnrolled ??
      data.is_face_enrolled ??
      data.isFaceEnrolled ??
      data.face_registered ??
      data.faceRegistered ??
      false
    );
    return {
      is_enrolled: isEnrolled,
      enrolled_at: data.enrolled_at || data.enrolledAt || data.face_enrolled_at || null,
      faceRegistered: isEnrolled,
    };
  } catch (err: any) {
    if (isCancellationError(err)) {
      throw err;
    }
    const errorCode = extractErrorCode(err);
    if (errorCode === "FACE_NOT_ENROLLED") {
      return { is_enrolled: false, enrolled_at: null, faceRegistered: false };
    }
    // Do NOT fall back to /attendance/face/me - use this endpoint as source of truth
    // If this endpoint fails, the enrollment status is UNKNOWN
    throw err;
  }
}

/**
 * Request a single-use server verification challenge token before live face capture submission.
 * Calls POST /api/v1/attendance/face/challenge.
 */
export async function requestFaceVerificationChallenge(
  operation: FaceChallengeOperation,
  options?: { signal?: AbortSignal }
): Promise<FaceChallengeResponse> {
  const reqOpts: RequestOptions = {};
  if (options?.signal) {
    reqOpts.signal = options.signal;
  }
  const body = { operation };
  const res: any =
    Object.keys(reqOpts).length > 0
      ? await api.post("attendance/face/challenge", body, reqOpts)
      : await api.post("attendance/face/challenge", body);
  const data = extractObjectPayload<any>(res);
  const token = data?.challenge_token ?? res?.challenge_token;
  if (!token || typeof token !== "string") {
    throw new Error("Server did not return a valid face verification challenge.");
  }
  return {
    challenge_token: token,
    challenge_id: data?.challenge_id ? String(data.challenge_id) : undefined,
    nonce: data?.nonce ? String(data.nonce) : undefined,
    operation: String(data?.operation ?? operation),
    expires_at: data?.expires_at ? String(data.expires_at) : undefined,
    expires_in_seconds:
      typeof data?.expires_in_seconds === "number" ? data.expires_in_seconds : undefined,
  };
}

/**
 * Enroll / register the authenticated employee's face via Base64 snapshot.
 * Calls POST /api/v1/attendance/face-enroll (canonical endpoint).
 * Default allow_re_enroll: false to prevent accidental overwrites.
 * Must explicitly pass allowReEnroll: true after HR reset / authorization.
 */
export async function enrollFace(
  imageBase64: string,
  allowReEnroll: boolean = false,
  options?: { idempotencyKey?: string; challengeToken?: string; signal?: AbortSignal }
): Promise<FaceEnrollResponse> {
  try {
    const reqOpts: RequestOptions = {};
    if (options?.idempotencyKey) {
      reqOpts.headers = { "Idempotency-Key": options.idempotencyKey };
    }
    if (options?.signal) {
      reqOpts.signal = options.signal;
    }
    const body: Record<string, any> = {
      image_base64: imageBase64,
      allow_re_enroll: allowReEnroll,
    };
    if (options?.challengeToken) {
      body.challenge_token = options.challengeToken;
    }
    const res: any =
      Object.keys(reqOpts).length > 0
        ? await api.post("attendance/face-enroll", body, reqOpts)
        : await api.post("attendance/face-enroll", body);
    const data = extractObjectPayload<any>(res);
    return {
      success: res.success ?? true,
      message: res.message || data.message || (allowReEnroll ? "Face profile updated successfully!" : "Face successfully registered!"),
    };
  } catch (err: any) {
    if (isCancellationError(err)) {
      throw err;
    }
    const errorCode = extractErrorCode(err);
    const errorMsg = extractFaceApiError(err);
    const enrichedError: any = new Error(errorMsg);
    enrichedError.errorCode = errorCode;
    enrichedError.status = err?.response?.status || err?.status;
    enrichedError.response = err?.response;
    throw enrichedError;
  }
}

// ─────────────────────────────────────────────────────────────
// Re-export Check-In & Check-Out for unified face attendance access
// ─────────────────────────────────────────────────────────────
export { checkIn, checkOut } from "./punchGeofenceApi";
