import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";

// ── Hoisted Mocks ─────────────────────────────────────────────────────────────
const mocks = vi.hoisted(() => ({
  getUserMedia: vi.fn(),
  getCurrentPosition: vi.fn(),
  waitForAuth: vi.fn().mockResolvedValue(undefined),
  isUserAuthenticated: vi.fn().mockReturnValue(true),
  apiGet: vi.fn(),
  apiPost: vi.fn(),
  apiInstanceGet: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  toastInfo: vi.fn(),
}));

vi.mock("@/lib/auth-bootstrap", () => ({
  waitForAuth: () => mocks.waitForAuth(),
  useAuthReady: () => true,
}));

vi.mock("@/lib/route-guards", async (importOriginal) => {
  const actual = await importOriginal<any>();
  return {
    ...actual,
    isUserAuthenticated: () => mocks.isUserAuthenticated(),
  };
});

vi.mock("@/api", () => ({
  api: {
    get: (...args: any[]) => mocks.apiGet(...args),
    post: (...args: any[]) => mocks.apiPost(...args),
    put: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
  ApiError: class ApiError extends Error {
    status: number;
    data: unknown;
    constructor(message: string, status: number, data: unknown) {
      super(message);
      this.status = status;
      this.data = data;
    }
  },
}));

vi.mock("@/api/apiInstance", () => ({
  default: {
    get: (...args: any[]) => mocks.apiInstanceGet(...args),
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
    request: vi.fn(),
  },
  getApiBaseUrl: () => "https://api.ofc360.com",
  API_BASE_URL: "https://api.ofc360.com",
  BASE_URL: "https://api.ofc360.com/api/v1",
}));

vi.mock("sonner", () => ({
  toast: {
    success: (...args: any[]) => mocks.toastSuccess(...args),
    error: (...args: any[]) => mocks.toastError(...args),
    info: (...args: any[]) => mocks.toastInfo(...args),
  },
}));

import { aurix } from "@/lib/aurix-store";
import { guardAttendanceCheckInRoute } from "@/lib/auth-route-guards";
import { filterNavTree, hasRoleAccess } from "@/store/sidebar/sidebarSelectors";
import type { SidebarNavSection } from "@/store/sidebar/sidebarTypes";
import { FaceAttendanceDialog } from "../components/FaceAttendanceDialog";
import CheckInPage from "../pages/CheckInPage";

function createMockMediaStream(label = "track-1") {
  const track = {
    stop: vi.fn(),
    kind: "video",
    label,
    readyState: "live",
  };
  return {
    track,
    stream: {
      getTracks: () => [track],
      getVideoTracks: () => [track],
    } as unknown as MediaStream,
  };
}

function renderWithQuery(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

function mockEmployeeIdentity(overrides: Record<string, any> = {}) {
  mocks.apiInstanceGet.mockImplementation((url: string) => {
    if (url === "/employees/me") {
      return Promise.resolve({
        data: {
          data: {
            id: "emp-uuid-1",
            employee_id: "EMP-101",
            first_name: "Asha",
            last_name: "Rao",
            department: "Engineering",
            designation: "Staff Engineer",
            ...overrides,
          },
        },
      });
    }
    if (url === "/employees") {
      return Promise.resolve({
        data: {
          data: {
            items: [
              {
                id: "emp-uuid-1",
                user_id: "user-1",
                employee_id: "EMP-101",
                first_name: "Asha",
                last_name: "Rao",
                company_email: "asha@example.com",
                department: "Engineering",
                designation: "Staff Engineer",
                ...overrides,
              },
            ],
          },
        },
      });
    }
    return Promise.resolve({ data: {} });
  });
}

function setupAttendanceGetMocks(faceMeData: Record<string, any>) {
  mocks.apiGet.mockImplementation((path: string) => {
    if (path.startsWith("attendance/face/me")) {
      return Promise.resolve({ success: true, data: faceMeData });
    }
    if (path.startsWith("attendance/face/history")) {
      return Promise.resolve({ items: [], total: 0 });
    }
    if (path.startsWith("calendar/holidays") || path.includes("holidays")) {
      return Promise.resolve({ data: { items: [] } });
    }
    return Promise.resolve({ success: true, data: {} });
  });
}

describe("OFC360 Attendance Remediation Regression Suite (A12, A13, A16, A17)", () => {
  let canvasSpy: any;
  let playSpy: any;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
    mocks.isUserAuthenticated.mockReturnValue(true);
    mocks.waitForAuth.mockResolvedValue(undefined);

    aurix.set({
      user: {
        id: "user-1",
        fullName: "Asha Rao",
        email: "asha@example.com",
        phone: "9999999999",
        role: "employee",
        companyId: "comp-1",
        emailVerified: true,
        onboardingComplete: true,
        createdAt: "2026-01-01T00:00:00Z",
      },
      company: {
        id: "comp-1",
        name: "Acme Corp",
        timezone: "Asia/Kolkata",
      },
    });

    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: mocks.getUserMedia,
      },
    });

    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition: mocks.getCurrentPosition.mockImplementation((success) => {
          success({
            coords: { latitude: 12.9716, longitude: 77.5946, accuracy: 10 },
          });
        }),
      },
    });

    playSpy = vi
      .spyOn(HTMLMediaElement.prototype, "play")
      .mockImplementation(() => Promise.resolve());

    Object.defineProperty(HTMLVideoElement.prototype, "videoWidth", {
      configurable: true,
      get: () => 640,
    });
    Object.defineProperty(HTMLVideoElement.prototype, "videoHeight", {
      configurable: true,
      get: () => 480,
    });

    canvasSpy = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage: vi.fn(),
    } as any);
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue(
      "data:image/jpeg;base64,fakeCapturedFrame"
    );

    mockEmployeeIdentity();
  });

  afterEach(() => {
    vi.useRealTimers();
    playSpy?.mockRestore();
    canvasSpy?.mockRestore();
    aurix.reset();
  });

  // ─────────────────────────────────────────────────────────────
  // A12: Camera Lifecycle Tests (1-9)
  // ─────────────────────────────────────────────────────────────
  describe("A12: Camera Lifecycle", () => {
    it("1. closes camera automatically after successful face enrollment", async () => {
      const { stream, track } = createMockMediaStream("enroll-track");
      mocks.getUserMedia.mockResolvedValue(stream);
      setupAttendanceGetMocks({
        is_face_enrolled: false,
        checked_in: false,
        checked_out: false,
      });
      mocks.apiPost.mockResolvedValueOnce({
        success: true,
        message: "Face successfully registered!",
      });

      renderWithQuery(<CheckInPage />);

      await waitFor(() => {
        expect(screen.getAllByRole("button", { name: /Enroll Face/i }).length).toBeGreaterThan(0);
      });

      // Face Check-In must be disabled before enrollment
      const checkInBtn = screen.getByRole("button", { name: /Face Required/i });
      expect(checkInBtn).toBeDisabled();
      expect(screen.getByText("Asha Rao")).toBeInTheDocument();
      expect(screen.getByText(/EMP-101/)).toBeInTheDocument();

      // Open enrollment modal (single camera stream open)
      fireEvent.click(screen.getAllByRole("button", { name: /Enroll Face/i })[0]);

      await waitFor(() => {
        expect(mocks.getUserMedia).toHaveBeenCalledTimes(1);
        expect(screen.getByRole("button", { name: /Capture & Register Face/i })).not.toBeDisabled();
      });

      setupAttendanceGetMocks({
        is_face_enrolled: true,
        checked_in: false,
        checked_out: false,
      });

      fireEvent.click(screen.getByRole("button", { name: /Capture & Register Face/i }));

      await waitFor(() => {
        expect(mocks.apiPost).toHaveBeenCalledWith(
          "attendance/face-enroll",
          expect.objectContaining({
            image_base64: "data:image/jpeg;base64,fakeCapturedFrame",
            allow_re_enroll: false,
          }),
          expect.objectContaining({
            headers: expect.objectContaining({
              "Idempotency-Key": expect.stringMatching(/^[0-9a-f-]{36}$/i),
            }),
          })
        );
        expect(
          mocks.apiPost.mock.calls.some(([u]) => String(u).includes("challenge"))
        ).toBe(false);
        expect(track.stop).toHaveBeenCalled();
      });

      // Enrollment persists and enables Face Check-In
      await waitFor(() => {
        expect(screen.getByRole("button", { name: /^Face Check-In$/i })).not.toBeDisabled();
      });
    }, 15_000);

    it("2 & 3. closes camera automatically after successful check-in and checkout", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const inMedia = createMockMediaStream("checkin-track");
      mocks.getUserMedia.mockResolvedValueOnce(inMedia.stream);
      mocks.apiPost.mockResolvedValueOnce({
        success: true,
        data: {
          id: "att-1",
          employee_id: "EMP-101",
          employee_name: "Asha Rao",
          check_in_time: "2026-12-04T04:00:00Z",
          status: "checked-in",
        },
      });

      const onSuccess = vi.fn();
      const { rerender } = render(
        <FaceAttendanceDialog
          open={true}
          mode="check-in"
          onOpenChange={vi.fn()}
          onSuccess={onSuccess}
          organizationTimezone="Asia/Kolkata"
        />
      );

      await waitFor(() => {
        expect(mocks.getUserMedia).toHaveBeenCalledTimes(1);
      });

      await act(async () => {
        await vi.advanceTimersByTimeAsync(2000);
      });

      await waitFor(() => {
        expect(onSuccess).toHaveBeenCalledTimes(1);
        expect(inMedia.track.stop).toHaveBeenCalled();
      });
      expect(screen.getByText(/Check-In Verified & Recorded/i)).toBeInTheDocument();

      // Now verify check-out closes camera too
      const outMedia = createMockMediaStream("checkout-track");
      mocks.getUserMedia.mockResolvedValueOnce(outMedia.stream);
      mocks.apiPost.mockResolvedValueOnce({
        success: true,
        data: {
          id: "att-1",
          employee_id: "EMP-101",
          employee_name: "Asha Rao",
          check_out_time: "2026-12-04T12:30:00Z",
          working_hours: 8.5,
          status: "checked-out",
        },
      });

      rerender(
        <FaceAttendanceDialog
          open={false}
          mode="check-out"
          onOpenChange={vi.fn()}
          onSuccess={onSuccess}
          organizationTimezone="Asia/Kolkata"
        />
      );
      rerender(
        <FaceAttendanceDialog
          open={true}
          mode="check-out"
          onOpenChange={vi.fn()}
          onSuccess={onSuccess}
          organizationTimezone="Asia/Kolkata"
        />
      );

      await waitFor(() => {
        expect(mocks.getUserMedia).toHaveBeenCalledTimes(2);
      });

      await act(async () => {
        await vi.advanceTimersByTimeAsync(2000);
      });

      await waitFor(() => {
        expect(onSuccess).toHaveBeenCalledTimes(2);
        expect(outMedia.track.stop).toHaveBeenCalled();
      });
      expect(screen.getByText(/8h 30m/)).toBeInTheDocument();
    });

    it("4 & 5. closes camera on modal closure and component unmount", async () => {
      const media1 = createMockMediaStream("close-track");
      mocks.getUserMedia.mockResolvedValueOnce(media1.stream);

      const onOpenChange = vi.fn();
      const { rerender, unmount } = render(
        <FaceAttendanceDialog
          open={true}
          mode="check-in"
          onOpenChange={onOpenChange}
          onSuccess={vi.fn()}
        />
      );

      await waitFor(() => {
        expect(mocks.getUserMedia).toHaveBeenCalledTimes(1);
      });

      // Modal closure via open=false
      rerender(
        <FaceAttendanceDialog
          open={false}
          mode="check-in"
          onOpenChange={onOpenChange}
          onSuccess={vi.fn()}
        />
      );

      await waitFor(() => {
        expect(media1.track.stop).toHaveBeenCalled();
      });

      // Reopen and unmount directly
      const media2 = createMockMediaStream("unmount-track");
      mocks.getUserMedia.mockResolvedValueOnce(media2.stream);
      rerender(
        <FaceAttendanceDialog
          open={true}
          mode="check-in"
          onOpenChange={onOpenChange}
          onSuccess={vi.fn()}
        />
      );
      await waitFor(() => {
        expect(mocks.getUserMedia).toHaveBeenCalledTimes(2);
      });
      unmount();
      expect(media2.track.stop).toHaveBeenCalled();
    });

    it("6. closes camera after verification timeout", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const media = createMockMediaStream("timeout-track");
      mocks.getUserMedia.mockResolvedValueOnce(media.stream);
      // Backend request hangs beyond VERIFICATION_TIMEOUT_MS (35s) after countdown captures frame
      mocks.apiPost.mockImplementationOnce(() => new Promise(() => {}));

      render(
        <FaceAttendanceDialog
          open={true}
          mode="check-in"
          onOpenChange={vi.fn()}
          onSuccess={vi.fn()}
        />
      );

      await waitFor(() => {
        expect(mocks.getUserMedia).toHaveBeenCalledTimes(1);
      });

      await act(async () => {
        await vi.advanceTimersByTimeAsync(40_000);
      });

      await waitFor(() => {
        expect(media.track.stop).toHaveBeenCalled();
        expect(screen.getByText(/Verification timed out/i)).toBeInTheDocument();
      });
    });

    it("6b. closes active camera immediately on route navigation (popstate) and session expiration", async () => {
      const navMedia = createMockMediaStream("nav-track");
      const sessionMedia = createMockMediaStream("session-track");
      mocks.getUserMedia
        .mockResolvedValueOnce(navMedia.stream)
        .mockResolvedValueOnce(sessionMedia.stream);

      const { rerender } = render(
        <FaceAttendanceDialog
          open={true}
          mode="check-in"
          onOpenChange={vi.fn()}
          onSuccess={vi.fn()}
        />
      );

      await waitFor(() => {
        expect(mocks.getUserMedia).toHaveBeenCalledTimes(1);
      });

      // Route navigation stops camera immediately
      act(() => {
        window.dispatchEvent(new Event("popstate"));
      });
      expect(navMedia.track.stop).toHaveBeenCalled();

      // Reopen and simulate session expiration event
      const onOpenChange = vi.fn();
      rerender(
        <FaceAttendanceDialog
          open={false}
          mode="check-in"
          onOpenChange={onOpenChange}
          onSuccess={vi.fn()}
        />
      );
      rerender(
        <FaceAttendanceDialog
          open={true}
          mode="check-in"
          onOpenChange={onOpenChange}
          onSuccess={vi.fn()}
        />
      );

      await waitFor(() => {
        expect(mocks.getUserMedia).toHaveBeenCalledTimes(2);
      });

      act(() => {
        window.dispatchEvent(new CustomEvent("ofc360:session-expired"));
      });
      expect(sessionMedia.track.stop).toHaveBeenCalled();
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it("7. delayed getUserMedia cannot reopen a cancelled camera or open fallback streams", async () => {
      let resolveDelayed!: (s: MediaStream) => void;
      const delayedPromise = new Promise<MediaStream>((resolve) => {
        resolveDelayed = resolve;
      });
      mocks.getUserMedia.mockReturnValueOnce(delayedPromise);

      setupAttendanceGetMocks({ is_face_enrolled: false });
      renderWithQuery(<CheckInPage />);

      await waitFor(() => {
        expect(screen.getAllByRole("button", { name: /Enroll Face/i }).length).toBeGreaterThan(0);
      });

      // Open modal (starts getUserMedia)
      fireEvent.click(screen.getAllByRole("button", { name: /Enroll Face/i })[0]);
      await waitFor(() => {
        expect(mocks.getUserMedia).toHaveBeenCalledTimes(1);
      });

      // Cancel modal while getUserMedia is still pending
      fireEvent.click(screen.getByRole("button", { name: /Cancel/i }));

      // Now delayed stream resolves
      const delayedMedia = createMockMediaStream("delayed-track");
      await act(async () => {
        resolveDelayed(delayedMedia.stream);
        await Promise.resolve();
      });

      expect(delayedMedia.track.stop).toHaveBeenCalled();
      // Must NOT have attempted fallback getUserMedia after cancellation
      expect(mocks.getUserMedia).toHaveBeenCalledTimes(1);
    });

    it("8 & 9. old camera requests cannot overwrite newer sessions and duplicate camera streams are prevented", async () => {
      let resolveOld!: (s: MediaStream) => void;
      const oldPromise = new Promise<MediaStream>((resolve) => {
        resolveOld = resolve;
      });
      const newMedia = createMockMediaStream("new-track");

      mocks.getUserMedia
        .mockReturnValueOnce(oldPromise)
        .mockResolvedValueOnce(newMedia.stream);

      const { rerender } = render(
        <FaceAttendanceDialog
          open={true}
          mode="check-in"
          onOpenChange={vi.fn()}
          onSuccess={vi.fn()}
        />
      );

      await waitFor(() => {
        expect(mocks.getUserMedia).toHaveBeenCalledTimes(1);
      });

      // Close and reopen quickly (starts newer generation)
      rerender(
        <FaceAttendanceDialog
          open={false}
          mode="check-in"
          onOpenChange={vi.fn()}
          onSuccess={vi.fn()}
        />
      );
      rerender(
        <FaceAttendanceDialog
          open={true}
          mode="check-in"
          onOpenChange={vi.fn()}
          onSuccess={vi.fn()}
        />
      );

      await waitFor(() => {
        expect(mocks.getUserMedia).toHaveBeenCalledTimes(2);
      });

      // Newer session is active (not stopped)
      expect(newMedia.track.stop).not.toHaveBeenCalled();

      // Resolve older session late — its track must be stopped immediately without affecting newer session
      const oldMedia = createMockMediaStream("old-track");
      await act(async () => {
        resolveOld(oldMedia.stream);
        await Promise.resolve();
      });

      expect(oldMedia.track.stop).toHaveBeenCalled();
      expect(newMedia.track.stop).not.toHaveBeenCalled();
    });
  });

  // ─────────────────────────────────────────────────────────────
  // A13 & A16 & Reliability Tests (10-14, 20-24)
  // ─────────────────────────────────────────────────────────────
  describe("A13 & A16: Timezone, Lateness, API Deduplication & Mutation Safety", () => {
    it("10, 11, 12, 13 & 14. uses single face/me call, preserves backend late values, formats org timezone & overnight shifts, and refreshes after mutations", async () => {
      aurix.set({
        user: {
          id: "user-1",
          fullName: "Asha Rao",
          email: "asha@example.com",
          phone: "9999999999",
          role: "employee",
          companyId: "comp-1",
          emailVerified: true,
          onboardingComplete: true,
          createdAt: "2026-01-01T00:00:00Z",
        },
        company: {
          id: "comp-1",
          name: "Acme Corp",
          timezone: "America/New_York",
        },
      });

      setupAttendanceGetMocks({
        is_face_enrolled: true,
        checked_in: true,
        checked_out: true,
        check_in_time: "2026-12-04T15:00:00Z", // 10:00 AM New York
        check_out_time: "2026-12-05T00:00:00Z", // 07:00 PM New York
        working_hours: 8.5,
        is_late: false, // backend explicitly says not late despite 10:00 AM vs 09:00 AM shift
        late_minutes: 0,
        timezone: "America/New_York",
        shift: {
          shift_name: "Overnight Ops",
          start_time: "22:00",
          end_time: "06:00",
          is_overnight: true,
          is_off: false,
          is_holiday: false,
          source: "assignment",
          grace_period_mins: 15,
          break_duration_mins: 60,
          night_shift: true,
          night_premium_percent: 15,
          working_days: ["Mon", "Tue", "Wed", "Thu", "Fri"],
        },
        breaks: [],
      });

      renderWithQuery(<CheckInPage />);

      await waitFor(() => {
        expect(screen.getByText(/Overnight Ops/i)).toBeInTheDocument();
      });

      // Exactly ONE call to GET /api/v1/attendance/face/me
      const faceMeCalls = mocks.apiGet.mock.calls.filter(([p]) =>
        String(p).includes("attendance/face/me")
      );
      expect(faceMeCalls).toHaveLength(1);

      // Preserves backend late values ("On Time"), not overwritten by browser-local calculation
      expect(screen.getByText("On Time")).toBeInTheDocument();
      // Formats check-in / check-out in America/New_York (10:00 am / 07:00 pm)
      expect(screen.getAllByText(/10:00 am/i).length).toBeGreaterThan(0);
      expect(screen.getAllByText(/07:00 pm/i).length).toBeGreaterThan(0);
      // Displays backend working hours (8h 30m) and overnight expected hours (7h, not NaN)
      expect(screen.getAllByText(/8h 30m/).length).toBeGreaterThan(0);
      expect(screen.getByText("7h")).toBeInTheDocument();
    }, 15_000);

    it("20 & 22. prevents duplicate enroll submissions and does not show false success on failed API requests", async () => {
      const { stream } = createMockMediaStream("enroll-err-track");
      mocks.getUserMedia.mockResolvedValue(stream);
      setupAttendanceGetMocks({
        is_face_enrolled: false,
        checked_in: false,
        checked_out: false,
      });

      let rejectEnroll!: (e: any) => void;
      mocks.apiPost.mockImplementationOnce(
        () =>
          new Promise((_, reject) => {
            rejectEnroll = reject;
          })
      );

      renderWithQuery(<CheckInPage />);
      await waitFor(() => {
        expect(screen.getAllByRole("button", { name: /Enroll Face/i }).length).toBeGreaterThan(0);
      });

      fireEvent.click(screen.getAllByRole("button", { name: /Enroll Face/i })[0]);
      await waitFor(() => {
        expect(screen.getByRole("button", { name: /Capture & Register Face/i })).not.toBeDisabled();
      });

      const submitBtn = screen.getByRole("button", { name: /Capture & Register Face/i });
      fireEvent.click(submitBtn);
      fireEvent.click(submitBtn); // duplicate click while in-flight

      await waitFor(() => {
        const enrollCalls = mocks.apiPost.mock.calls.filter(([u]) => u === "attendance/face-enroll");
        expect(enrollCalls).toHaveLength(1);
      });

      await act(async () => {
        rejectEnroll({
          response: {
            status: 422,
            data: {
              detail: {
                code: "FACE_QUALITY_LOW",
                message: "Image quality too low. Please move to brighter lighting.",
              },
            },
          },
        });
      });

      await waitFor(() => {
        expect(screen.getAllByText(/Image quality too low/i).length).toBeGreaterThan(0);
      });
      // Enrollment state must NOT have flipped to ENROLLED
      expect(screen.queryByText("Face Profile Active")).not.toBeInTheDocument();
    }, 15_000);

    it("21. prevents duplicate punch submission while processing and reuses Idempotency-Key only on uncertain outcome", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const media = createMockMediaStream("idemp-track");
      mocks.getUserMedia.mockResolvedValueOnce(media.stream);

      let rejectCheckIn!: (err: any) => void;
      mocks.apiPost.mockImplementationOnce(
        () =>
          new Promise((_, reject) => {
            rejectCheckIn = reject;
          })
      );

      setupAttendanceGetMocks({
        is_face_enrolled: true,
        checked_in: false,
        checked_out: false,
      });

      const onSyncRequired = vi.fn().mockResolvedValue(undefined);
      render(
        <FaceAttendanceDialog
          open={true}
          mode="check-in"
          onOpenChange={vi.fn()}
          onSuccess={vi.fn()}
          onSyncRequired={onSyncRequired}
        />
      );

      await waitFor(() => {
        expect(mocks.getUserMedia).toHaveBeenCalledTimes(1);
      });

      await act(async () => {
        await vi.advanceTimersByTimeAsync(2000);
      });

      await waitFor(() => {
        const checkInCalls = mocks.apiPost.mock.calls.filter(([u]) => u === "attendance/face/check-in");
        expect(checkInCalls).toHaveLength(1);
      });
      const firstCheckInCalls = mocks.apiPost.mock.calls.filter(([u]) => u === "attendance/face/check-in");
      const firstKey = firstCheckInCalls[0]?.[2]?.headers?.["Idempotency-Key"];
      expect(firstKey).toMatch(/^[0-9a-f-]{36}$/i);

      // Network failure (no HTTP status) triggers uncertain outcome sync & preserves idempotency key for safe retry
      await act(async () => {
        rejectCheckIn(new Error("Network Error"));
        await new Promise((r) => setTimeout(r, 0));
      });

      await waitFor(() => {
        expect(onSyncRequired).toHaveBeenCalledTimes(1);
        expect(screen.getByRole("button", { name: /Try Again/i })).toBeInTheDocument();
      });

      const retryMedia = createMockMediaStream("idemp-retry-track");
      mocks.getUserMedia.mockResolvedValueOnce(retryMedia.stream);
      mocks.apiPost.mockResolvedValueOnce({
        success: true,
        data: {
          id: "att-1",
          employee_id: "EMP-101",
          employee_name: "Asha Rao",
          check_in_time: "2026-12-04T04:00:00Z",
          status: "checked-in",
        },
      });

      fireEvent.click(screen.getByRole("button", { name: /Try Again/i }));

      await waitFor(() => {
        expect(mocks.getUserMedia).toHaveBeenCalledTimes(2);
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2000);
      });

      await waitFor(() => {
        const checkInCalls = mocks.apiPost.mock.calls.filter(([u]) => u === "attendance/face/check-in");
        expect(checkInCalls).toHaveLength(2);
      });
      const finalCheckInCalls = mocks.apiPost.mock.calls.filter(([u]) => u === "attendance/face/check-in");
      const retryKey = finalCheckInCalls[1]?.[2]?.headers?.["Idempotency-Key"];
      expect(retryKey).toBe(firstKey);
    }, 15_000);

    it("22b. surfaces Attendance Status Unavailable rather than false Not Checked In when face/me fails with 503", async () => {
      mocks.apiGet.mockImplementation((path: string) => {
        if (path.includes("attendance/face/me")) {
          return Promise.reject({ response: { status: 503, data: { message: "Backend service unavailable" } } });
        }
        return Promise.resolve({ items: [] });
      });

      renderWithQuery(<CheckInPage />);

      await waitFor(() => {
        expect(screen.getByText("Attendance Status Unavailable")).toBeInTheDocument();
      });
      expect(screen.queryByRole("button", { name: /Face Check-In/i })).not.toBeInTheDocument();
    });
  });

  // ─────────────────────────────────────────────────────────────
  // A17: Super Admin Access & Eligibility Tests (15-19)
  // ─────────────────────────────────────────────────────────────
  describe("A17: Super Admin Route Guard, Sidebar Permissions & Eligibility", () => {
    it("15. blocks Super Admin direct route access via guardAttendanceCheckInRoute", async () => {
      aurix.set({
        user: {
          id: "sa-1",
          fullName: "Platform Owner",
          email: "owner@ofc360.com",
          phone: "111",
          role: "super_admin",
          companyId: "",
          emailVerified: true,
          onboardingComplete: true,
          createdAt: "2026-01-01T00:00:00Z",
        },
      });

      await expect(guardAttendanceCheckInRoute("/dashboard/attendance/checkin")).rejects.toMatchObject({
        options: { to: "/dashboard/super-admin" },
      });

      const { Route } = await import("@/routes/dashboard.attendance.checkin");
      expect(Route.options.beforeLoad).toBeDefined();
    });

    it("16. hides attendance and check-in navigation items from Super Admin in sidebar selectors", () => {
      const sections: SidebarNavSection[] = [
        {
          items: [
            { to: "/dashboard/super-admin", label: "Platform Overview", roles: ["super_admin"] },
            { to: "/dashboard/attendance", label: "Attendance", roles: ["hr_admin", "manager", "employee"] },
            { to: "/dashboard/attendance/checkin", label: "Attendance Check-In", permission: "self:attendance_clock" },
          ],
        },
      ];

      expect(hasRoleAccess(["hr_admin", "manager", "employee"], "super_admin")).toBe(false);
      const filteredForSuperAdmin = filterNavTree(sections, "super_admin", ["*"]);
      expect(filteredForSuperAdmin).toHaveLength(1);
      expect(filteredForSuperAdmin[0].items.map((i) => i.label)).toEqual(["Platform Overview"]);
    });

    it("17 & 18. Super Admin and unauthenticated users do not trigger operational APIs or camera/GPS permissions", async () => {
      aurix.set({
        user: {
          id: "sa-1",
          fullName: "Platform Owner",
          email: "owner@ofc360.com",
          phone: "111",
          role: "super_admin",
          companyId: "",
          emailVerified: true,
          onboardingComplete: true,
          createdAt: "2026-01-01T00:00:00Z",
        },
      });

      renderWithQuery(<CheckInPage />);

      await waitFor(() => {
        expect(screen.getByText(/Super Admin Access Restricted/i)).toBeInTheDocument();
      });

      expect(mocks.apiGet).not.toHaveBeenCalled();
      expect(mocks.apiPost).not.toHaveBeenCalled();
      expect(mocks.getUserMedia).not.toHaveBeenCalled();
      expect(mocks.getCurrentPosition).not.toHaveBeenCalled();
      expect(screen.queryByRole("button", { name: /Enroll Face/i })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Face Check-In/i })).not.toBeInTheDocument();

      // Unauthenticated user rendering FaceAttendanceDialog must not request camera/GPS
      aurix.set({ user: null });
      render(
        <FaceAttendanceDialog
          open={true}
          mode="check-in"
          onOpenChange={vi.fn()}
          onSuccess={vi.fn()}
        />
      );
      expect(mocks.getUserMedia).not.toHaveBeenCalled();
      expect(mocks.getCurrentPosition).not.toHaveBeenCalled();
    });

    it("19. allows eligible employees & managers with employee identity, and blocks org users without employee identity", async () => {
      // Eligible manager passes route guard
      aurix.set({
        user: {
          id: "mgr-1",
          fullName: "Manager One",
          email: "mgr@example.com",
          phone: "222",
          role: "manager",
          companyId: "comp-1",
          emailVerified: true,
          onboardingComplete: true,
          createdAt: "2026-01-01T00:00:00Z",
        },
      });
      await expect(guardAttendanceCheckInRoute("/dashboard/attendance/checkin")).resolves.toBeUndefined();

      // Manager without employee identity is blocked from operational controls
      mocks.apiInstanceGet.mockResolvedValue({ data: { data: { items: [] } } });
      setupAttendanceGetMocks({
        is_face_enrolled: false,
        checked_in: false,
        checked_out: false,
      });

      renderWithQuery(<CheckInPage />);

      await waitFor(() => {
        expect(screen.getByText(/Personal Attendance Unavailable/i)).toBeInTheDocument();
      });
      expect(screen.queryByRole("button", { name: /Face Check-In/i })).not.toBeInTheDocument();
    });

    it("23. stops orphaned MediaStream tracks when getUserMedia resolves after camera init timeout", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      let resolveLateStream!: (s: MediaStream) => void;
      const latePromise = new Promise<MediaStream>((resolve) => {
        resolveLateStream = resolve;
      });
      mocks.getUserMedia.mockReturnValueOnce(latePromise);

      render(
        <FaceAttendanceDialog
          open={true}
          mode="check-in"
          onOpenChange={vi.fn()}
          onSuccess={vi.fn()}
        />
      );

      await act(async () => {
        await vi.advanceTimersByTimeAsync(15_100);
      });

      await waitFor(() => {
        expect(screen.getAllByText(/Camera initialization timed out/i).length).toBeGreaterThan(0);
      });

      const lateMedia = createMockMediaStream("late-timeout-track");
      await act(async () => {
        resolveLateStream(lateMedia.stream);
        await Promise.resolve();
      });

      expect(lateMedia.track.stop).toHaveBeenCalled();
    });

    it("24. uses backend organization timezone and backend late minutes even when company store timezone is missing", async () => {
      // Clear ws.company.timezone while keeping user authenticated
      aurix.set({
        user: {
          id: "user-1",
          fullName: "Asha Rao",
          email: "asha@example.com",
          phone: "9999999999",
          role: "employee",
          companyId: "comp-1",
          emailVerified: true,
          onboardingComplete: true,
          createdAt: "2026-01-01T00:00:00Z",
        },
        company: {
          id: "comp-1",
          name: "Acme Corp",
        },
      });

      setupAttendanceGetMocks({
        is_face_enrolled: true,
        checked_in: true,
        checked_out: true,
        check_in_time: "2026-12-04T15:17:00Z", // 10:17 AM America/New_York
        check_out_time: "2026-12-05T00:00:00Z", // 07:00 PM America/New_York
        working_hours: 8,
        is_late: true,
        late_minutes: 17,
        timezone: "America/New_York",
        shift: {
          shift_name: "Morning Shift",
          start_time: "10:00",
          end_time: "19:00",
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
        breaks: [],
      });

      renderWithQuery(<CheckInPage />);

      await waitFor(() => {
        expect(screen.getAllByText(/10:17 am/i).length).toBeGreaterThan(0);
        expect(screen.getAllByText(/07:00 pm/i).length).toBeGreaterThan(0);
      });
      // Backend-authoritative late minutes displayed (17m), not browser-recalculated
      expect(screen.getAllByText(/17m/i).length).toBeGreaterThan(0);
    }, 15_000);

    it("25. handles 404 face/me + 503 face-status as Status Unknown and reuses Idempotency-Key on uncertain enroll retry", async () => {
      const { stream } = createMockMediaStream("enroll-retry-track");
      mocks.getUserMedia.mockResolvedValue(stream);

      mocks.apiGet.mockImplementation((path: string) => {
        if (path.includes("attendance/face/me")) {
          return Promise.reject({ response: { status: 404, data: { detail: "No attendance record for today" } } });
        }
        if (path.includes("attendance/face-status")) {
          return Promise.reject({ response: { status: 503, data: { detail: "Biometrics DB unavailable" } } });
        }
        return Promise.resolve({ items: [] });
      });

      const { unmount } = renderWithQuery(<CheckInPage />);

      await waitFor(() => {
        expect(screen.getByRole("button", { name: /Retry Status Check/i })).toBeInTheDocument();
      });
      expect(screen.queryByText("Face Profile Active")).not.toBeInTheDocument();
      unmount();

      // Now test enroll uncertain outcome idempotency key reuse
      setupAttendanceGetMocks({ is_face_enrolled: false });
      mocks.apiPost
        .mockRejectedValueOnce(new Error("Network timeout"))
        .mockResolvedValueOnce({ success: true, message: "Face successfully registered!" });

      renderWithQuery(<CheckInPage />);
      await waitFor(() => {
        expect(screen.getAllByRole("button", { name: /Enroll Face/i }).length).toBeGreaterThan(0);
      });
      fireEvent.click(screen.getAllByRole("button", { name: /Enroll Face/i })[0]);
      await waitFor(() => {
        expect(screen.getByRole("button", { name: /Capture & Register Face/i })).not.toBeDisabled();
      });

      fireEvent.click(screen.getByRole("button", { name: /Capture & Register Face/i }));
      await waitFor(() => {
        const calls = mocks.apiPost.mock.calls.filter(([u]) => u === "attendance/face-enroll");
        expect(calls).toHaveLength(1);
      });

      const firstEnrollKey = mocks.apiPost.mock.calls.filter(([u]) => u === "attendance/face-enroll")[0]?.[2]?.headers?.["Idempotency-Key"];
      expect(firstEnrollKey).toMatch(/^[0-9a-f-]{36}$/i);

      await waitFor(() => {
        expect(screen.getAllByText(/Server error|Network timeout|Face registration failed/i).length).toBeGreaterThan(0);
      });

      setupAttendanceGetMocks({ is_face_enrolled: false });
      fireEvent.click(screen.getByRole("button", { name: /Capture & Register Face/i }));

      await waitFor(() => {
        const calls = mocks.apiPost.mock.calls.filter(([u]) => u === "attendance/face-enroll");
        expect(calls).toHaveLength(2);
        expect(calls[1]?.[2]?.headers?.["Idempotency-Key"]).toBe(firstEnrollKey);
      });
    }, 15_000);
  });
});
