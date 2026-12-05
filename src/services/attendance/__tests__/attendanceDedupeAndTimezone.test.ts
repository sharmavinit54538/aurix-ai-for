import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/api";
import {
  checkIn,
  checkOut,
  endBreak,
  getMyAttendanceHistory,
  getMyTodayStatus,
  getTimeline,
  startBreak,
} from "../punchGeofenceApi";
import {
  enrollFace,
  getConsolidatedFaceAttendanceState,
  getFaceAttendanceStatus,
} from "../faceBiometricsApi";
import {
  formatTimeInOrganizationTz,
  mapAttendanceTodayFromFaceMe,
  mapTimelineFromFaceMe,
  resolveOrganizationTimezone,
} from "../helpers";

vi.mock("@/api", () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

describe("A13 & A16: Attendance API Deduplication, Timezone Formatting, and Idempotency", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("fetches GET /api/v1/attendance/face/me only once when getMyTodayStatus, getTimeline, and getFaceAttendanceStatus run concurrently", async () => {
    let resolveApi!: (val: any) => void;
    const pending = new Promise((resolve) => {
      resolveApi = resolve;
    });
    vi.mocked(api.get).mockReturnValueOnce(pending as any);

    const p1 = getMyTodayStatus();
    const p2 = getTimeline("America/New_York");
    const p3 = getFaceAttendanceStatus();

    resolveApi({
      success: true,
      data: {
        is_face_enrolled: true,
        face_enrolled_at: "2026-12-01T08:00:00Z",
        checked_in: true,
        checked_out: false,
        check_in_time: "2026-12-04T14:30:00Z",
        is_late: true,
        late_minutes: 25,
        breaks: [],
        timezone: "America/New_York",
      },
    });

    const [punch, timeline, faceStatus] = await Promise.all([p1, p2, p3]);

    expect(api.get).toHaveBeenCalledTimes(1);
    expect(api.get).toHaveBeenCalledWith("attendance/face/me");
    expect(punch.checkedIn).toBe(true);
    expect(punch.isLate).toBe(true);
    expect(punch.lateMinutes).toBe(25);
    expect(faceStatus.faceRegistered).toBe(true);
    expect(timeline).toHaveLength(1);
    expect(timeline[0].label).toBe("Checked In");
    expect(timeline[0].time.toLowerCase()).toContain("09:30");
  });

  it("uses single face/me call in getConsolidatedFaceAttendanceState and retains face-status only when enrollment flag is missing", async () => {
    vi.mocked(api.get)
      .mockResolvedValueOnce({
        success: true,
        data: {
          checked_in: true,
          checked_out: false,
          check_in_time: "2026-12-04T04:00:00Z",
          is_late: false,
          late_minutes: 0,
        },
      })
      .mockResolvedValueOnce({
        success: true,
        data: {
          is_enrolled: true,
          enrolled_at: "2026-11-20T10:00:00Z",
        },
      });

    const state = await getConsolidatedFaceAttendanceState({ timeZone: "Asia/Kolkata" });

    expect(api.get).toHaveBeenCalledTimes(2);
    expect(vi.mocked(api.get).mock.calls[0][0]).toBe("attendance/face/me");
    expect(vi.mocked(api.get).mock.calls[1][0]).toBe("attendance/face-status");
    expect(state.faceAttendanceStatus.faceRegistered).toBe(true);
    expect(state.todayAttendance.is_late).toBe(false);
    expect(state.todayAttendance.late_minutes).toBe(0);
    expect(state.timeline[0].time.toLowerCase()).toContain("09:30");
  });

  it("preserves backend-provided late_minutes and is_late without recalculating or fabricating", () => {
    const mapped = mapAttendanceTodayFromFaceMe({
      data: {
        checked_in: true,
        checked_out: false,
        check_in_time: "2026-12-04T06:00:00Z",
        is_late: false,
        late_minutes: 0,
        shift: {
          shift_name: "Morning",
          start_time: "09:00",
          end_time: "18:00",
          is_overnight: false,
          is_off: false,
          is_holiday: false,
          source: "assignment",
          grace_period_mins: 5,
          break_duration_mins: 60,
          night_shift: false,
          night_premium_percent: 0,
          working_days: ["Mon", "Tue", "Wed", "Thu", "Fri"],
        },
      },
    });

    expect(mapped.is_late).toBe(false);
    expect(mapped.late_minutes).toBe(0);

    const missingLate = mapAttendanceTodayFromFaceMe({
      data: {
        checked_in: true,
        check_in_time: "2026-12-04T06:00:00Z",
      },
    });
    expect(missingLate.is_late).toBe(false);
    expect(missingLate.late_minutes).toBeNull();
  });

  it("validates organization timezone values and formats overnight shift timeline chronologically", () => {
    expect(resolveOrganizationTimezone("Invalid/Zone", "Asia/Kolkata (IST - UTC+05:30)")).toBe(
      "Asia/Kolkata"
    );
    expect(formatTimeInOrganizationTz("2026-12-04T16:30:00Z", "Asia/Kolkata")?.toLowerCase()).toContain(
      "10:00 pm"
    );
    expect(formatTimeInOrganizationTz("2026-12-04T16:30:00Z", "America/New_York")?.toLowerCase()).toContain(
      "11:30 am"
    );

    const overnightTimeline = mapTimelineFromFaceMe(
      {
        data: {
          check_in_time: "2026-12-04T16:30:00Z", // 10:00 PM IST
          breaks: [
            {
              id: "b-1",
              break_start: "2026-12-04T20:30:00Z", // 02:00 AM IST next day
              break_end: "2026-12-04T21:00:00Z", // 02:30 AM IST next day
              status: "completed",
            },
          ],
          check_out_time: "2026-12-05T00:30:00Z", // 06:00 AM IST next day
        },
      },
      "Asia/Kolkata"
    );

    expect(overnightTimeline.map((e) => e.label)).toEqual([
      "Checked In",
      "Break Started",
      "Break Ended",
      "Checked Out",
    ]);
    expect(overnightTimeline[0].time.toLowerCase()).toContain("10:00 pm");
    expect(overnightTimeline[3].time.toLowerCase()).toContain("06:00 am");
  });

  it("formats attendance history timestamps in the organization timezone", async () => {
    vi.mocked(api.get).mockResolvedValueOnce({
      items: [
        {
          id: "h-1",
          date: "2026-12-04",
          check_in_time: "2026-12-04T16:30:00Z",
          check_out_time: "2026-12-05T00:30:00Z",
          working_hours: 8,
          status: "Present",
        },
      ],
      total: 1,
    });

    const hist = await getMyAttendanceHistory(1, 20, { timeZone: "Asia/Kolkata" });
    expect(hist.items[0].checkInTime?.toLowerCase()).toContain("10:00 pm");
    expect(hist.items[0].checkOutTime?.toLowerCase()).toContain("06:00 am");
  });

  it("forwards Idempotency-Key header on enrollFace, checkIn, checkOut, startBreak, and endBreak", async () => {
    vi.mocked(api.post).mockResolvedValue({ success: true, data: { id: "1", status: "ok" } });

    await enrollFace("img-1", false, { idempotencyKey: "key-enroll" });
    await checkIn({ image_base64: "img-2", idempotencyKey: "key-checkin" });
    await checkOut({ image_base64: "img-3", idempotencyKey: "key-checkout" });
    await startBreak({ image_base64: "img-4", idempotencyKey: "key-break-in" });
    await endBreak({ image_base64: "img-5", idempotencyKey: "key-break-out" });

    expect(vi.mocked(api.post).mock.calls[0][2]).toEqual({
      headers: { "Idempotency-Key": "key-enroll" },
    });
    expect(vi.mocked(api.post).mock.calls[1][2]).toEqual({
      headers: { "Idempotency-Key": "key-checkin" },
    });
    expect(vi.mocked(api.post).mock.calls[2][2]).toEqual({
      headers: { "Idempotency-Key": "key-checkout" },
    });
    expect(vi.mocked(api.post).mock.calls[3][2]).toEqual({
      headers: { "Idempotency-Key": "key-break-in" },
    });
    expect(vi.mocked(api.post).mock.calls[4][2]).toEqual({
      headers: { "Idempotency-Key": "key-break-out" },
    });
  });

  it("prioritizes backend organization timezone over fallback hints and surfaces STATUS_UNAVAILABLE when face-status fails on 404 face/me", async () => {
    vi.mocked(api.get).mockResolvedValueOnce({
      success: true,
      data: {
        is_face_enrolled: true,
        checked_in: true,
        check_in_time: "2026-12-04T15:00:00Z", // 10:00 AM America/New_York
        timezone: "America/New_York",
      },
    });

    const state = await getConsolidatedFaceAttendanceState({
      timeZone: "Asia/Kolkata",
      forceRefresh: true,
    });
    expect(state.timeline[0].time.toLowerCase()).toContain("10:00");

    // Now simulate 404 on face/me + 503 on face-status
    vi.mocked(api.get)
      .mockRejectedValueOnce({ response: { status: 404, data: { detail: "No attendance record for today" } } })
      .mockRejectedValueOnce({ response: { status: 503, data: { detail: "Service unavailable" } } });

    const unavailableState = await getConsolidatedFaceAttendanceState({ forceRefresh: true });
    expect(unavailableState.faceAttendanceStatus.faceRegistered).toBe(false);
    expect(unavailableState.faceAttendanceStatus.errorCode).toBe("STATUS_UNAVAILABLE");
  });
});
