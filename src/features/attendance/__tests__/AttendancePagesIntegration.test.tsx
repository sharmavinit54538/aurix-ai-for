import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ShiftsPage } from "@/features/attendance/shifts/ShiftsPage";
import HolidaysPage from "@/features/attendance/pages/HolidaysPage";
import RostersPage from "@/features/attendance/pages/RostersPage";
import { buildSafeCsv } from "@/features/payroll/utils/csvProtection";

const mockRole = vi.fn(() => "hr_admin");
vi.mock("@/lib/use-current-role", () => ({
  useCurrentRole: () => mockRole(),
}));

vi.mock("@tanstack/react-router", () => ({
  useRouterState: () => ({
    location: { pathname: "/dashboard/attendance/shifts", search: {} },
  }),
  Link: ({ children }: any) => <a>{children}</a>,
}));

vi.mock("@/lib/aurix-store", () => ({
  useAurix: () => ({
    user: { id: "u-1", role: mockRole(), fullName: "HR Admin" },
    company: { timezone: "Asia/Kolkata", city: "Bengaluru" },
  }),
  aurix: { get: () => ({ user: { id: "u-1", role: "hr_admin" }, company: { timezone: "Asia/Kolkata", city: "Bengaluru" } }) },
}));

vi.mock("@/lib/auth-bootstrap", () => ({
  useAuthReady: () => true,
}));

const mockGetShifts = vi.fn();
const mockDeleteShift = vi.fn();
vi.mock("@/services/attendance/shiftsApi", () => ({
  getShifts: (...args: any[]) => mockGetShifts(...args),
  getShiftById: vi.fn(),
  getShiftOptions: vi.fn().mockResolvedValue([]),
  getEmployeeShiftOptions: vi.fn().mockResolvedValue([]),
  createShift: vi.fn(),
  updateShift: vi.fn(),
  deleteShift: (...args: any[]) => mockDeleteShift(...args),
  assignShift: vi.fn(),
  getShiftEmployees: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, limit: 15 }),
  getMySchedule: vi.fn().mockResolvedValue({
    has_assigned_shift: false,
    timezone: "Asia/Kolkata",
    employee: { id: "e-1", employee_id: "EMP-1", full_name: "Emp One", department: "Eng", designation: "Dev", branch: "BLR" },
    current_shift: null,
    today: null,
    upcoming: [],
    history: [],
  }),
  getMyChangeRequests: vi.fn().mockResolvedValue([]),
  createChangeRequest: vi.fn(),
  listChangeRequests: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, limit: 20 }),
  approveChangeRequest: vi.fn(),
  rejectChangeRequest: vi.fn(),
  cancelChangeRequest: vi.fn(),
}));

const mockGetHolidays = vi.fn();
const mockGetRostersPaginated = vi.fn();
const mockUpdateRoster = vi.fn();
const mockCreateRoster = vi.fn();
const mockDeleteRoster = vi.fn();

vi.mock("@/services/attendanceApi", () => ({
  attendanceApi: {
    getHolidays: (...args: any[]) => mockGetHolidays(...args),
    createHoliday: vi.fn(),
    updateHoliday: vi.fn(),
    deleteHoliday: vi.fn(),
    archiveHoliday: vi.fn(),
    restoreHoliday: vi.fn(),
    importHolidays: vi.fn().mockResolvedValue({ importedCount: 0, skippedCount: 0, rejectedCount: 0, errors: [] }),
    exportHolidays: vi.fn(),
    getRosters: vi.fn().mockResolvedValue([]),
    getMyRoster: vi.fn().mockResolvedValue({ entries: [], hasRoster: false, employeeName: "Emp", shiftName: "None" }),
    createRoster: (...args: any[]) => mockCreateRoster(...args),
    updateRoster: (...args: any[]) => mockUpdateRoster(...args),
    deleteRoster: (...args: any[]) => mockDeleteRoster(...args),
  },
}));

vi.mock("@/services/attendance/rostersApi", () => ({
  getRostersPaginated: (...args: any[]) => mockGetRostersPaginated(...args),
  createRosterPlan: vi.fn().mockRejectedValue(Object.assign(new Error("Endpoint unavailable"), { status: 404 })),
  getShiftViolations: vi.fn().mockResolvedValue({ items: [], total: 0 }),
}));

vi.mock("@/api/apiInstance", () => ({
  default: {
    get: vi.fn().mockResolvedValue({
      data: {
        data: {
          items: [
            { id: "emp-uuid-1", employee_id: "EMP-01", full_name: "Asha Rao", department: "Ops", designation: "Lead" },
          ],
          total: 1,
        },
      },
    }),
  },
}));

function renderWithQuery(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

describe("Attendance UI RBAC, SSR, and functional integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRole.mockReturnValue("hr_admin");
  });

  it("renders ShiftsPage safely via SSR and shows Error + Retry when backend shifts fetch fails", async () => {
    mockGetShifts.mockRejectedValue(new Error("Service temporarily unavailable"));
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const html = renderToString(
      <QueryClientProvider client={qc}>
        <ShiftsPage />
      </QueryClientProvider>
    );
    expect(html).toContain("Shifts");

    renderWithQuery(<ShiftsPage />);
    await waitFor(() => {
      expect(screen.getByText("Failed to Load Shifts")).toBeInTheDocument();
      expect(screen.getByText("Service temporarily unavailable")).toBeInTheDocument();
    });
  });

  it("blocks admin actions on ShiftsPage when role switches from hr_admin to employee without hook errors", async () => {
    mockGetShifts.mockResolvedValue({ items: [], total: 0, page: 1, limit: 20 });
    mockRole.mockReturnValue("employee");
    renderWithQuery(<ShiftsPage />);

    await waitFor(() => {
      expect(screen.queryByText("Create Shift")).not.toBeInTheDocument();
    });
    expect(mockGetShifts).not.toHaveBeenCalled();
  });

  it("passes string reassignTo (not object) from DeleteShiftDialog to deleteShift", async () => {
    mockGetShifts.mockResolvedValue({
      items: [
        {
          id: "shift-old",
          name: "Old Shift",
          code: "OLD-1",
          start_time: "09:00",
          end_time: "18:00",
          is_overnight: false,
          duration_minutes: 540,
          work_hours: 8,
          grace_period_minutes: 15,
          break_duration_minutes: 60,
          night_shift: false,
          night_premium_percent: 0,
          working_days: ["Mon"],
          is_active: true,
          is_default: false,
          color: "#6366F1",
          description: "",
          assigned_employees_count: 0,
          created_at: "2026-01-01T00:00:00Z",
          updated_at: "2026-01-01T00:00:00Z",
        },
      ],
      total: 1,
      page: 1,
      limit: 20,
    });
    mockDeleteShift.mockResolvedValue({ success: true });

    renderWithQuery(<ShiftsPage />);
    await waitFor(() => {
      expect(screen.getByText("Old Shift")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByLabelText("Delete shift"));
    await waitFor(() => {
      expect(screen.getByText("Delete Shift")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Delete Shift" }));
    await waitFor(() => {
      expect(mockDeleteShift).toHaveBeenCalledWith("shift-old", undefined);
    });
  });

  it("persists Approve action in RostersPage via updateRoster and rolls back on failure", async () => {
    mockGetHolidays.mockResolvedValue([]);
    mockGetRostersPaginated.mockResolvedValue({
      items: [
        {
          id: "ros-1",
          employeeId: "emp-uuid-1",
          employeeName: "Asha Rao",
          department: "Ops",
          designation: "Lead",
          date: "2026-06-15",
          shift: "Morning",
          startTime: "09:00",
          endTime: "18:00",
          workingHours: 8,
          breakTime: "60 mins",
          location: "Bengaluru",
          manager: "Mgr",
          status: "Pending",
        },
      ],
      total: 1,
      page: 1,
      limit: 500,
    });
    mockUpdateRoster.mockRejectedValue(new Error("409 Conflict"));

    renderWithQuery(<RostersPage />);
    await waitFor(() => {
      expect(screen.getByLabelText("List view table")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByLabelText("List view table"));

    await waitFor(() => {
      expect(screen.getByLabelText("Approve Asha Rao")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByLabelText("Approve Asha Rao"));
    await waitFor(() => {
      expect(mockUpdateRoster).toHaveBeenCalledWith("ros-1", { status: "Approved" });
      // Verify rolled back back to Pending after rejected backend promise
      expect(screen.getByText("Pending")).toBeInTheDocument();
    });
  });

  it("rejects CSV rows with missing date in HolidaysPage without substituting today's date", async () => {
    mockGetHolidays.mockResolvedValue([]);
    renderWithQuery(<HolidaysPage />);

    await waitFor(() => {
      expect(screen.getAllByRole("button", { name: /Import Holidays/i }).length).toBeGreaterThan(0);
    });
    fireEvent.click(screen.getAllByRole("button", { name: /Import Holidays/i })[0]);

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput).toBeTruthy();

    const csvFile = new File(["holiday_name,holiday_date,holiday_type\nBroken Row,,Public\nBadDate,2026-02-30,Public\n"], "holidays.csv", {
      type: "text/csv",
    });
    fireEvent.change(fileInput, { target: { files: [csvFile] } });

    await waitFor(() => {
      expect(screen.getAllByText(/Invalid or missing date/i)).toHaveLength(2);
      expect(screen.getByRole("button", { name: /Import 0 Valid Holidays/i })).toBeDisabled();
    });
  });

  it("protects CSV export output against spreadsheet formula injection", () => {
    const csv = buildSafeCsv(["Name", "Notes"], [["=CMD|'/C calc'!A0", "@SUM(1+1)"]]);
    expect(csv).toContain("\"'=CMD");
    expect(csv).toContain("\"'@SUM");
  });
});
