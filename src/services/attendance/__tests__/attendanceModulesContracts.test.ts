import { beforeEach, describe, expect, it, vi } from "vitest";
import apiInstance from "@/api/apiInstance";
import { api } from "@/api";
import {
  deleteShift,
  getShiftById,
  createShift,
  createChangeRequest,
} from "../shiftsApi";
import {
  getHolidays,
  createHoliday,
  updateHoliday,
  archiveHoliday,
  importHolidays,
  exportHolidays,
} from "../holidaysApi";
import {
  getRostersPaginated,
  createRoster,
  createRosterPlan,
  getShiftViolations,
} from "../rostersApi";

vi.mock("@/api/apiInstance", () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
    request: vi.fn(),
  },
}));

vi.mock("@/api", () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

describe("Shifts API contract & bug fixes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("serializes deleteShift reassignTo string properly as { data: { reassign_to } }", async () => {
    vi.mocked(apiInstance.delete).mockResolvedValue({
      data: { success: true, data: { success: true, reassigned: true } },
    } as any);

    const res = await deleteShift("shift-1", "shift-2");
    expect(apiInstance.delete).toHaveBeenCalledWith("/api/v1/attendance/shifts/shift-1", {
      data: { reassign_to: "shift-2" },
    });
    expect(res).toEqual({ success: true, reassigned: true });
  });

  it("fetches single shift details via getShiftById", async () => {
    vi.mocked(apiInstance.get).mockResolvedValue({
      data: {
        id: "123e4567-e89b-12d3-a456-426614174000",
        name: "Night Ops",
        code: "NO-1",
        start_time: "22:00:00",
        end_time: "06:00:00",
        is_overnight: true,
        duration_minutes: 480,
        work_hours: 7,
        grace_period_minutes: 15,
        break_duration_minutes: 60,
        is_night_shift: true,
        night_premium_percent: 25,
        working_days: ["Mon", "Tue", "Wed"],
        is_active: true,
        is_default: false,
        color: null,
        description: null,
        assigned_employees_count: 5,
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      },
    } as any);

    const shift = await getShiftById("123e4567-e89b-12d3-a456-426614174000");
    expect(shift.night_shift).toBe(true);
    expect(shift.start_time).toBe("22:00");
    expect(shift.end_time).toBe("06:00");
    expect(shift.assigned_employees_count).toBe(5);
  });

  it("preserves HTTP 409 conflict status and detail message on createShift", async () => {
    vi.mocked(apiInstance.post).mockRejectedValue({
      response: {
        status: 409,
        data: { detail: { code: "DUPLICATE_SHIFT_CODE", message: "Shift code MS-01 already exists" } },
      },
    });

    await expect(
      createShift({
        name: "Morning",
        code: "MS-01",
        start_time: "09:00",
        end_time: "18:00",
        grace_period_minutes: 15,
        break_duration_minutes: 60,
        night_shift: false,
        night_premium_percent: 0,
        working_days: ["Mon"],
      })
    ).rejects.toMatchObject({
      status: 409,
      code: "DUPLICATE_SHIFT_CODE",
      message: "Shift code MS-01 already exists",
    });
  });

  it("maps change request effective_date to start_date cleanly", async () => {
    vi.mocked(apiInstance.post).mockResolvedValue({
      data: {
        id: "123e4567-e89b-12d3-a456-426614174011",
        requested_shift_id: "123e4567-e89b-12d3-a456-426614174012",
        requested_shift_name: "Evening",
        effective_date: "2026-07-01",
        reason: "Childcare",
        status: "pending",
        created_at: "2026-06-20T10:00:00Z",
      },
    } as any);

    await createChangeRequest({
      requested_shift_id: "123e4567-e89b-12d3-a456-426614174012",
      effective_date: "2026-07-01",
      reason: "Childcare",
    });

    expect(apiInstance.post).toHaveBeenCalledWith(
      "/api/v1/attendance/shifts/change-requests",
      expect.objectContaining({
        requested_shift_id: "123e4567-e89b-12d3-a456-426614174012",
        start_date: "2026-07-01",
        reason: "Childcare",
      })
    );
  });
});

describe("Holidays API strict adapter contracts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("maps backend fields without fabricating USA, Admin, or today's date", async () => {
    vi.mocked(api.get).mockResolvedValue({
      data: {
        items: [
          {
            id: "h-1",
            holiday_name: "Founder's Day",
            holiday_date: "2026-10-02",
            holiday_type: "Company",
            branch: "Mumbai HQ",
            is_recurring: true,
          },
        ],
      },
    } as any);

    const items = await getHolidays({ year: 2026 });
    expect(items[0]).toMatchObject({
      id: "h-1",
      name: "Founder's Day",
      date: "2026-10-02",
      type: "Company",
      office: "Mumbai HQ",
      recurring: true,
      applyToAll: false,
      createdBy: null,
      createdDate: null,
    });
    expect(items[0].country).toBeUndefined();
    expect(items[0].state).toBeUndefined();
  });

  it("sends backend snake_case payload on createHoliday and trusts server response on updateHoliday", async () => {
    vi.mocked(api.post).mockResolvedValue({
      id: "h-2",
      holiday_name: "Diwali",
      holiday_date: "2026-11-08",
      holiday_type: "Public",
      branch: null,
      is_recurring: false,
    } as any);

    await createHoliday({
      name: "Diwali",
      date: "2026-11-08",
      type: "Public",
      office: "All Offices",
      recurring: false,
    });

    expect(api.post).toHaveBeenCalledWith("calendar/holidays", {
      holiday_name: "Diwali",
      holiday_date: "2026-11-08",
      holiday_type: "Public",
      branch: null,
      is_recurring: false,
    });

    vi.mocked(api.put).mockResolvedValue({
      id: "h-2",
      holiday_name: "Diwali Server Authorized",
      holiday_date: "2026-11-08",
      holiday_type: "Public",
    } as any);

    const updated = await updateHoliday("h-2", { name: "Attempted Name" });
    expect(updated.name).toBe("Diwali Server Authorized");
  });

  it("surfaces unavailable endpoint error on archiveHoliday 404 without faking success", async () => {
    vi.mocked(api.patch).mockRejectedValue({ status: 404, message: "Not Found" });
    await expect(archiveHoliday("h-1")).rejects.toMatchObject({
      code: "ENDPOINT_UNAVAILABLE",
      status: 404,
    });
  });

  it("does not fabricate 1 on importHolidays when server reports 0, and unwraps export Blob directly", async () => {
    vi.mocked(api.post).mockResolvedValue({ imported_count: 0, skipped_count: 2 } as any);
    const file = new File(["name,date,type\n"], "test.csv", { type: "text/csv" });
    const imp = await importHolidays(file);
    expect(imp.importedCount).toBe(0);
    expect(imp.skippedCount).toBe(2);

    const expectedBlob = new Blob(["csv"], { type: "text/csv" });
    vi.mocked(api.get).mockResolvedValue(expectedBlob as any);
    const blob = await exportHolidays({ year: 2026 });
    expect(blob).toBe(expectedBlob);
  });
});

describe("Rosters API & Shift Plans contracts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("paginates rosters and normalizes HH:MM:SS + overnight flag", async () => {
    vi.mocked(api.get).mockResolvedValue({
      items: [
        {
          id: "r-1",
          employee_id: "emp-uuid-1",
          employee_name: "Asha",
          department: "Ops",
          date: "2026-06-15",
          shift: "Night",
          start_time: "22:00:00",
          end_time: "06:00:00",
          working_hours: 8,
          status: "Approved",
        },
      ],
      total: 42,
      page: 2,
      limit: 25,
    } as any);

    const res = await getRostersPaginated({ page: 2, limit: 25 });
    expect(res.total).toBe(42);
    expect(res.page).toBe(2);
    expect(res.items[0].startTime).toBe("22:00");
    expect(res.items[0].endTime).toBe("06:00");
    expect(res.items[0].isOvernight).toBe(true);
  });

  it("surfaces 409 conflict on createRoster and posts roster plan to /api/v2/shifts/plans", async () => {
    vi.mocked(api.post).mockRejectedValue({
      status: 409,
      data: { message: "Employee already scheduled for 2026-06-15" },
    });

    await expect(
      createRoster({
        employeeId: "emp-1",
        date: "2026-06-15",
        shift: "Morning",
        startTime: "09:00",
        endTime: "18:00",
        breakTime: "60 mins",
        location: "HQ",
        status: "Approved",
      })
    ).rejects.toMatchObject({
      status: 409,
      message: "Employee already scheduled for 2026-06-15",
    });

    vi.mocked(apiInstance.post).mockResolvedValue({
      data: { id: "plan-1", name: "June Plan", start_date: "2026-06-01", end_date: "2026-06-30", status: "draft" },
    } as any);
    const plan = await createRosterPlan({
      name: "June Plan",
      start_date: "2026-06-01",
      end_date: "2026-06-30",
    });
    expect(apiInstance.post).toHaveBeenCalledWith("/api/v2/shifts/plans", expect.objectContaining({ name: "June Plan" }));
    expect(plan.id).toBe("plan-1");

    vi.mocked(apiInstance.get).mockResolvedValue({
      data: { items: [{ employee_name: "Asha", violation_type: "Consecutive Night", date: "2026-06-15" }], total: 1 },
    } as any);
    const violations = await getShiftViolations({ start_date: "2026-06-15" });
    expect(violations.total).toBe(1);
  });
});
