import { describe, expect, it } from "vitest";
import {
  addDaysISO,
  formatDateLocal,
  formatDateOnly,
  getCurrentYearMonthDayInTz,
  getMonthRangeISO,
  getWeekDaysFromISO,
  isOvernight,
  isValidISODate,
  minutesBetween,
  weekdayShort,
} from "../datetime";
import { shiftFormSchema } from "@/features/attendance/shifts/schemas/shiftFormSchema";
import { checkRouteAccess } from "../route-guards";

describe("attendance datetime utilities", () => {
  it("maps weekdayShort accurately without Sunday off-by-one bug", () => {
    expect(weekdayShort("2026-06-14")).toBe("Sun");
    expect(weekdayShort("2026-06-15")).toBe("Mon");
    expect(weekdayShort("2026-06-19")).toBe("Fri");
    expect(weekdayShort("2026-06-20")).toBe("Sat");
    expect(weekdayShort("2026-02-30")).toBe("—");
  });

  it("validates calendar ISO dates strictly including leap years", () => {
    expect(isValidISODate("2024-02-29")).toBe(true);
    expect(isValidISODate("2028-02-29")).toBe(true);
    expect(isValidISODate("2025-02-29")).toBe(false);
    expect(isValidISODate("2026-02-30")).toBe(false);
    expect(isValidISODate("2026-13-01")).toBe(false);
    expect(isValidISODate("15-08-2026")).toBe(false);
    expect(isValidISODate("")).toBe(false);
  });

  it("shifts dates across leap years and month boundaries cleanly", () => {
    expect(addDaysISO("2024-02-28", 1)).toBe("2024-02-29");
    expect(addDaysISO("2024-02-29", 1)).toBe("2024-03-01");
    expect(addDaysISO("2025-12-31", 1)).toBe("2026-01-01");
  });

  it("never shifts date-only ISO strings to previous day under negative UTC offsets", () => {
    expect(formatDateLocal("2026-06-15", "America/Los_Angeles")).toContain("June 15, 2026");
    expect(formatDateOnly("2026-06-15", { month: "short", day: "numeric", year: "numeric" })).toBe(
      "Jun 15, 2026"
    );
  });

  it("computes company timezone date parts and month/week ranges", () => {
    const nowTokyo = getCurrentYearMonthDayInTz("Asia/Tokyo");
    expect(nowTokyo.iso).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(nowTokyo.month).toBeGreaterThanOrEqual(1);
    expect(nowTokyo.month).toBeLessThanOrEqual(12);

    const febLeap = getMonthRangeISO(2024, 1);
    expect(febLeap.daysInMonth).toBe(29);
    expect(febLeap.startISO).toBe("2024-02-01");
    expect(febLeap.endISO).toBe("2024-02-29");

    const week = getWeekDaysFromISO("2026-06-17");
    expect(week[0].iso).toBe("2026-06-15");
    expect(week[6].iso).toBe("2026-06-21");
  });

  it("handles overnight shift durations and shiftFormSchema constraints", () => {
    expect(isOvernight("22:00", "06:00")).toBe(true);
    expect(minutesBetween("22:00", "06:00")).toBe(480);

    const validNight = shiftFormSchema.safeParse({
      name: "Night Ops",
      code: "NOPS-1",
      startTime: "22:00",
      endTime: "06:00",
      gracePeriodMinutes: 10,
      breakDurationMinutes: 45,
      nightShift: true,
      nightPremiumPercent: 20,
      workingDays: ["Mon", "Tue", "Wed", "Thu", "Fri"],
      isActive: true,
    });
    expect(validNight.success).toBe(true);

    const equalTimes = shiftFormSchema.safeParse({
      name: "Invalid",
      code: "INV-1",
      startTime: "09:00",
      endTime: "09:00",
      gracePeriodMinutes: 10,
      breakDurationMinutes: 30,
      nightShift: false,
      nightPremiumPercent: 0,
      workingDays: ["Mon"],
      isActive: true,
    });
    expect(equalTimes.success).toBe(false);
  });
});

describe("attendance RBAC route guards", () => {
  it("allows hr_admin, manager, and employee on attendance routes", () => {
    for (const role of ["hr_admin", "manager", "employee"]) {
      expect(checkRouteAccess("/dashboard/attendance/shifts", role).allowed).toBe(true);
      expect(checkRouteAccess("/dashboard/attendance/rosters", role).allowed).toBe(true);
      expect(checkRouteAccess("/dashboard/attendance/holidays", role).allowed).toBe(true);
    }
  });

  it("blocks super_admin from tenant attendance workflows", () => {
    const res = checkRouteAccess("/dashboard/attendance/shifts", "super_admin");
    expect(res.allowed).toBe(false);
    expect(res.redirectPath).toBe("/dashboard/super-admin");
  });

  it("blocks non-attendance company roles from shifts and rosters management routes", () => {
    expect(checkRouteAccess("/dashboard/attendance/shifts", "it_admin").allowed).toBe(false);
    expect(checkRouteAccess("/dashboard/attendance/rosters", "recruiter").allowed).toBe(false);
  });
});
