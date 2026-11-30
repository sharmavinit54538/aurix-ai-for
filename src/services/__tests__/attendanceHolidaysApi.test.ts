import { beforeEach, describe, expect, it, vi } from "vitest";
import { attendanceApi } from "../attendanceApi";

const mockGet = vi.fn();

vi.mock("@/api", () => ({
  api: {
    get: (...args: any[]) => mockGet(...args),
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

describe("attendanceApi holiday methods", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("exposes all holiday methods directly on attendanceApi", () => {
    expect(typeof attendanceApi.getHolidays).toBe("function");
    expect(typeof attendanceApi.createHoliday).toBe("function");
    expect(typeof attendanceApi.updateHoliday).toBe("function");
    expect(typeof attendanceApi.deleteHoliday).toBe("function");
    expect(typeof attendanceApi.importHolidays).toBe("function");
    expect(typeof attendanceApi.archiveHoliday).toBe("function");
    expect(typeof attendanceApi.restoreHoliday).toBe("function");
    expect(typeof attendanceApi.exportHolidays).toBe("function");
    expect(typeof attendanceApi.getHolidayStatistics).toBe("function");
  });

  it("unwraps calendar/holidays payload properly instead of reading array.items", async () => {
    mockGet.mockResolvedValue({
      data: {
        items: [
          {
            id: "hol-1",
            holiday_name: "Republic Day",
            holiday_date: "2026-01-26",
            holiday_type: "Public",
          },
        ],
      },
    });

    const result = await attendanceApi.getHolidays({ year: 2026 });
    expect(mockGet).toHaveBeenCalledWith("calendar/holidays?year=2026");
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      id: "hol-1",
      name: "Republic Day",
      date: "2026-01-26",
      type: "Public",
    });
  });
});
