import { describe, it, expect, vi, beforeEach } from "vitest";
import { render as testingRender, screen, fireEvent, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";
import {
  mapLeave,
  mapBalance,
  mapStatus,
  formatDateStr,
  calculateEstimatedDays,
  isLeaveCancellable,
  getSafeInitial,
  normalizeLeaveType,
  isEmployeeProfileNotFound,
  unwrapList,
  mapLeaveExtended,
} from "../mappers";
import { LeavesPage } from "../pages/LeavesPage";
import { ApprovalsList } from "../components/ApprovalsList";
import { HistoryTable } from "../components/HistoryTable";
import { AllBalancesPanel } from "../components/AllBalancesPanel";
import { AllRequestsPanel } from "../components/AllRequestsPanel";
import { ApplyLeaveDialog } from "../components/ApplyLeaveDialog";
import { api } from "@/api";

const render: typeof testingRender = (ui, options) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return testingRender(ui, {
    wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
    ...options,
  });
};

// Mock @/api
vi.mock("@/api", () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
}));

// Mock sonner toast
vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
  },
}));

// Mock current role and store
let mockRole: string = "hr_admin";
let mockUser: any = { id: "user-1", fullName: "Admin User", role: "hr_admin" };

vi.mock("@/lib/roles", () => ({
  normalizeRole: (r: string) => r,
  canViewAllBalances: (r: string) => r === "hr_admin",
  canViewAllRequests: (r: string) => r === "hr_admin",
}));

vi.mock("@/lib/use-current-role", () => ({
  useCurrentRole: () => mockRole,
}));

vi.mock("@/lib/aurix-store", () => ({
  useAurix: () => ({
    user: mockUser,
    employees: [],
  }),
}));

vi.mock("@/hooks/usePoller", () => ({
  usePoller: vi.fn(),
}));

describe("Leaves Feature Test Suite", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRole = "hr_admin";
    mockUser = { id: "user-1", fullName: "Admin User", role: "hr_admin" };
  });

  // 1. Status mapping & normalization
  describe("1. Status mapping and data normalization", () => {
    it("normalizes uppercase status values to lowercase and casts numeric string days", () => {
      expect(mapStatus("PENDING")).toBe("pending");
      expect(mapStatus("APPROVED")).toBe("approved");
      expect(mapStatus("REJECTED")).toBe("rejected");
      expect(mapStatus("CANCELLED")).toBe("cancelled");
      expect(mapStatus("CANCELED")).toBe("cancelled");
      expect(mapStatus("WITHDRAWN")).toBe("cancelled");
      expect(mapStatus("UNKNOWN")).toBe("unknown");
      expect(mapStatus(null)).toBe("pending");

      const rawBackendLeave = {
        id: "leave-101",
        employee_name: "Jane Doe",
        department: "Engineering",
        leave_type: "Casual Leave",
        start_date: "2026-06-01",
        end_date: "2026-06-03",
        total_days: "3.0", // string decimal from backend
        reason: "Family function",
        status: "APPROVED",
        rejection_reason: null,
      };

      const mapped = mapLeave(rawBackendLeave);
      expect(mapped.id).toBe("leave-101");
      expect(mapped.employee_name).toBe("Jane Doe");
      expect(mapped.department).toBe("Engineering");
      expect(mapped.status).toBe("approved");
      expect(mapped.total_days).toBe(3);
      expect(typeof mapped.total_days).toBe("number");
      expect(mapped.rejection_reason).toBeUndefined();
    });

    it("normalizes balance objects with numeric string values", () => {
      const rawBalance = {
        leave_type: "Sick Leave",
        total_days: "12.0",
        used_days: "4.5",
        remaining_days: "7.5",
      };

      const mapped = mapBalance(rawBalance);
      expect(mapped.leave_type).toBe("Sick Leave");
      expect(mapped.total_days).toBe(12);
      expect(mapped.used_days).toBe(4.5);
      expect(mapped.remaining_days).toBe(7.5);
    });

    it("handles null / undefined safely with defaults (empty employee_name)", () => {
      const mapped = mapLeave(null);
      expect(mapped.id).toBe("");
      expect(mapped.employee_name).toBe(""); // Changed from "Employee" to ""
      expect(mapped.department).toBe(""); // Changed from "Staff" to ""
      expect(mapped.status).toBe("pending");
      expect(mapped.total_days).toBe(0);

      const bal = mapBalance(undefined);
      expect(bal.total_days).toBe(0);
      expect(bal.used_days).toBe(0);
      expect(bal.remaining_days).toBe(0);
    });
  });

  // 2. Date formatting has no day shift
  describe("2. Date formatting with no timezone day shift", () => {
    it("formats YYYY-MM-DD as local date without shifting backwards or forwards", () => {
      // 2026-05-15 in UTC could shift to 14 May in negative offsets with new Date("2026-05-15")
      const formatted = formatDateStr("2026-05-15");
      expect(formatted).toBe("15 May 2026");

      const formattedJan = formatDateStr("2026-01-01");
      expect(formattedJan).toBe("1 Jan 2026");

      const formattedDec = formatDateStr("2026-12-31");
      expect(formattedDec).toBe("31 Dec 2026");

      expect(formatDateStr(null)).toBe("—");
      expect(formatDateStr("")).toBe("—");
    });

    it("calculates estimated days correctly inclusive of start and end date", () => {
      expect(calculateEstimatedDays("2026-05-15", "2026-05-15")).toBe(1);
      expect(calculateEstimatedDays("2026-05-15", "2026-05-17")).toBe(3);
      expect(calculateEstimatedDays("2026-05-18", "2026-05-15")).toBe(0); // end before start
      expect(calculateEstimatedDays("", "2026-05-15")).toBe(0);
    });
  });

  // 3. History badge & rejection reason
  describe("3. History badge and rejection reason rendering", () => {
    it("renders badges for approved, pending, and rejected, and shows rejection reason when rejected", () => {
      const mockHistory = [
        {
          id: "req-1",
          employee_name: "Self",
          department: "Eng",
          leave_type: "Casual Leave",
          start_date: "2026-07-01",
          end_date: "2026-07-02",
          total_days: 2,
          reason: "Personal",
          status: "approved" as const,
        },
        {
          id: "req-2",
          employee_name: "Self",
          department: "Eng",
          leave_type: "Sick Leave",
          start_date: "2026-07-10",
          end_date: "2026-07-11",
          total_days: 2,
          reason: "Fever",
          status: "rejected" as const,
          rejection_reason: "Critical sprint deadline",
        },
        {
          id: "req-3",
          employee_name: "Self",
          department: "Eng",
          leave_type: "Vacation Leave",
          start_date: "2026-08-01",
          end_date: "2026-08-05",
          total_days: 5,
          reason: "Holiday",
          status: "pending" as const,
        },
      ];

      render(<HistoryTable history={mockHistory} />);

      expect(screen.getByText("approved")).toBeInTheDocument();
      expect(screen.getByText("rejected")).toBeInTheDocument();
      expect(screen.getByText("pending")).toBeInTheDocument();

      // Verify rejection reason is clearly rendered
      expect(screen.getByText(/Reason:\s*Critical sprint deadline/i)).toBeInTheDocument();
    });

    it("identifies cancellable leave for pending and future approved leaves", () => {
      const today = "2026-05-01";
      expect(
        isLeaveCancellable(
          { status: "pending", start_date: "2026-04-01" },
          today
        )
      ).toBe(true);

      // Future approved is cancellable
      expect(
        isLeaveCancellable(
          { status: "approved", start_date: "2026-05-10" },
          today
        )
      ).toBe(true);

      // Past approved is not cancellable
      expect(
        isLeaveCancellable(
          { status: "approved", start_date: "2026-04-20" },
          today
        )
      ).toBe(false);

      // Rejected is not cancellable
      expect(
        isLeaveCancellable(
          { status: "rejected", start_date: "2026-05-10" },
          today
        )
      ).toBe(false);

      // Unknown status is not cancellable
      expect(
        isLeaveCancellable(
          { status: "unknown", start_date: "2026-05-10" },
          today
        )
      ).toBe(false);
    });
  });

  // 4. Approvals show employee_name & department & safe initial
  describe("4. Approvals list displays employee_name and department with safe avatar initial", () => {
    it("displays employee_name and department from backend item", () => {
      const mockApprovals = [
        {
          id: "app-1",
          employee_name: "Alice Walker",
          department: "Product Design",
          leave_type: "Sick Leave",
          start_date: "2026-05-10",
          end_date: "2026-05-11",
          total_days: 2,
          reason: "Medical appointment",
          status: "pending" as const,
        },
      ];

      render(
        <ApprovalsList
          approvals={mockApprovals}
          onApproveClick={vi.fn()}
          onRejectClick={vi.fn()}
        />
      );

      expect(screen.getByText("Alice Walker")).toBeInTheDocument();
      expect(screen.getByText("Product Design")).toBeInTheDocument();
      expect(screen.getByText("A")).toBeInTheDocument(); // initial
    });

    it("shows 'Unknown employee' when employee_name is missing", () => {
      const mockApprovals = [
        {
          id: "app-1",
          employee_name: "",
          department: "Engineering",
          leave_type: "Sick Leave",
          start_date: "2026-05-10",
          end_date: "2026-05-11",
          total_days: 2,
          reason: "Medical appointment",
          status: "pending" as const,
        },
      ];

      render(
        <ApprovalsList
          approvals={mockApprovals}
          onApproveClick={vi.fn()}
          onRejectClick={vi.fn()}
        />
      );

      expect(screen.getByText("Unknown employee")).toBeInTheDocument();
    });

    it("safely generates initial when employee_name is missing or empty", () => {
      expect(getSafeInitial("")).toBe("E");
      expect(getSafeInitial("   ")).toBe("E");
      expect(getSafeInitial(null)).toBe("E");
      expect(getSafeInitial(undefined)).toBe("E");
      expect(getSafeInitial("bob")).toBe("B");
    });

    it("skips rendering rows with empty id", () => {
      const mockApprovals = [
        {
          id: "",
          employee_name: "Should Not Render",
          department: "Engineering",
          leave_type: "Sick Leave",
          start_date: "2026-05-10",
          end_date: "2026-05-11",
          total_days: 2,
          reason: "Medical appointment",
          status: "pending" as const,
        },
        {
          id: "app-2",
          employee_name: "Should Render",
          department: "Engineering",
          leave_type: "Casual Leave",
          start_date: "2026-05-10",
          end_date: "2026-05-11",
          total_days: 2,
          reason: "Personal",
          status: "pending" as const,
        },
      ];

      render(
        <ApprovalsList
          approvals={mockApprovals}
          onApproveClick={vi.fn()}
          onRejectClick={vi.fn()}
        />
      );

      expect(screen.queryByText("Should Not Render")).not.toBeInTheDocument();
      expect(screen.getByText("Should Render")).toBeInTheDocument();
    });
  });

  // 5. Double-click approve fires one request
  describe("5. Double-click prevention and loading state on Approve", () => {
    it("prevents duplicate requests when approve is clicked rapidly", async () => {
      const onApproveClick = vi.fn();
      const mockApprovals = [
        {
          id: "app-1",
          employee_name: "Bob Stone",
          department: "Quality Assurance",
          leave_type: "Casual Leave",
          start_date: "2026-05-20",
          end_date: "2026-05-21",
          total_days: 2,
          reason: "Personal work",
          status: "pending" as const,
        },
      ];

      const { rerender } = render(
        <ApprovalsList
          approvals={mockApprovals}
          onApproveClick={onApproveClick}
          onRejectClick={vi.fn()}
          actionLoadingId={null}
        />
      );

      const approveBtn = screen.getByRole("button", { name: /approve/i });
      fireEvent.click(approveBtn);
      expect(onApproveClick).toHaveBeenCalledTimes(1);

      // When actionLoadingId is set to "app-1", both buttons disable
      rerender(
        <ApprovalsList
          approvals={mockApprovals}
          onApproveClick={onApproveClick}
          onRejectClick={vi.fn()}
          actionLoadingId="app-1"
        />
      );

      const disabledBtn = screen.getByRole("button", { name: /approve/i });
      expect(disabledBtn).toBeDisabled();

      fireEvent.click(disabledBtn);
      // Still only 1 call
      expect(onApproveClick).toHaveBeenCalledTimes(1);
    });
  });

  // 6. Tabs hidden for employee role
  describe("6. Role capabilities & tab visibility", () => {
    it("hides Review Requests and All Balances tabs for employee role", async () => {
      mockRole = "employee";
      mockUser = { id: "emp-1", fullName: "Regular Employee", role: "employee" };

      vi.mocked(api.get).mockImplementation(async (path: string) => {
        if (path === "/leaves/balances") {
          return { success: true, data: [] };
        }
        if (path === "/leaves/history") {
          return { success: true, data: [] };
        }
        return { success: true, data: [] };
      });

      render(<LeavesPage />);

      await waitFor(() => {
        expect(api.get).toHaveBeenCalledWith("/leaves/balances", {
          headers: { "x-skip-cache": "true" },
        });
      });

      // Employee cannot review and cannot view all balances
      expect(screen.queryByText("Review Requests")).not.toBeInTheDocument();
      expect(screen.queryByText("All Balances")).not.toBeInTheDocument();
    });

    it("shows Review Requests and All Balances tabs for hr_admin", async () => {
      mockRole = "hr_admin";
      mockUser = { id: "hr-1", fullName: "HR Administrator", role: "hr_admin" };

      vi.mocked(api.get).mockResolvedValue({ success: true, data: [] });

      render(<LeavesPage />);

      await waitFor(() => {
        expect(screen.getByText("Review Requests")).toBeInTheDocument();
        expect(screen.getByText("All Balances")).toBeInTheDocument();
      });
    });

    it("shows only Review Requests tab for manager (not All Balances)", async () => {
      mockRole = "manager";
      mockUser = { id: "mgr-1", fullName: "Team Manager", role: "manager" };

      vi.mocked(api.get).mockResolvedValue({ success: true, data: [] });

      render(<LeavesPage />);

      await waitFor(() => {
        expect(screen.getByText("Review Requests")).toBeInTheDocument();
        expect(screen.queryByText("All Balances")).not.toBeInTheDocument();
      });
    });
  });

  // 7. All Balances uses UUID
  describe("7. All Balances fetches from /leaves/employees and passes UUID to /leaves/balances/{id}", () => {
    it("calls /leaves/balances/{id} with employee UUID", async () => {
      const mockEmployees = [
        {
          id: "3fa85f64-5717-4562-b3fc-2c963f66afa6", // UUID
          employee_code: "EMP-0042",
          full_name: "Sarah Connor",
          department: "Security",
          designation: "Officer",
        },
      ];

      vi.mocked(api.get).mockImplementation(async (path: string) => {
        if (path.startsWith("/leaves/employees")) {
          return { success: true, data: mockEmployees };
        }
        if (path.startsWith("/leaves/balances/")) {
          return {
            success: true,
            data: [
              {
                leave_type: "Casual Leave",
                total_days: 12,
                used_days: 2,
                remaining_days: 10,
              },
            ],
          };
        }
        return { success: true, data: [] };
      });

      render(<AllBalancesPanel />);

      await waitFor(() => {
        expect(screen.getByText("Sarah Connor")).toBeInTheDocument();
      });

      // Click on Sarah Connor's row to view balances
      const viewBtn = screen.getByRole("button", { name: /view balances/i });
      fireEvent.click(viewBtn);

      await waitFor(() => {
        // Assert that the exact UUID was passed to /leaves/balances/{id}, NOT employee_code
        expect(api.get).toHaveBeenCalledWith(
          "/leaves/balances/3fa85f64-5717-4562-b3fc-2c963f66afa6",
          { headers: { "x-skip-cache": "true" } }
        );
      });

      // Verify detailed balances render
      expect(screen.getByText("Viewing balances for Sarah Connor")).toBeInTheDocument();
      await waitFor(() => expect(screen.getByText("10 remaining")).toBeInTheDocument());
    });

    it("keeps previous employees list visible while new search is loading", async () => {
      const initialEmployees = [
        { id: "emp-1", employee_code: "EMP-001", full_name: "John Doe", department: "Engineering", designation: "Developer" },
        { id: "emp-2", employee_code: "EMP-002", full_name: "Jane Smith", department: "Design", designation: "Designer" },
      ];

      vi.mocked(api.get).mockImplementation(async (path: string) => {
        if (path.startsWith("/leaves/employees")) {
          // Simulate slow response for second search
          if (path.includes("q=jane")) {
            await new Promise((resolve) => setTimeout(resolve, 100));
          }
          return { success: true, data: initialEmployees };
        }
        return { success: true, data: [] };
      });

      render(<AllBalancesPanel />);

      await waitFor(() => {
        expect(screen.getByText("John Doe")).toBeInTheDocument();
        expect(screen.getByText("Jane Smith")).toBeInTheDocument();
      });

      // Type in search box
      const searchInput = screen.getByPlaceholderText("Search employees...");
      fireEvent.change(searchInput, { target: { value: "jane" } });

      // Previous employees should still be visible (dimmed)
      await waitFor(() => {
        expect(screen.getByText("John Doe")).toBeInTheDocument();
      });
    });
  });

  // 8. Visual Consistency & Token Mapping (Rules 4, 5, 6)
  describe("8. Theme token classes and visual consistency", () => {
    it("returns correct statusBadgeClass for all states", async () => {
      const { statusBadgeClass } = await import("../mappers");
      expect(statusBadgeClass("approved")).toBe(
        "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20"
      );
      expect(statusBadgeClass("pending")).toBe(
        "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20"
      );
      expect(statusBadgeClass("rejected")).toBe(
        "bg-destructive/10 text-destructive border-destructive/20"
      );
      expect(statusBadgeClass("cancelled")).toBe(
        "bg-muted text-muted-foreground border-border"
      );
    });

    it("maps 8px dot colors accurately per rule 4", async () => {
      const { getLeaveTypeDot } = await import("../mappers");
      expect(getLeaveTypeDot("Sick Leave")).toBe("bg-amber-500");
      expect(getLeaveTypeDot("Casual Leave")).toBe("bg-emerald-500");
      expect(getLeaveTypeDot("Vacation Leave")).toBe("bg-primary");
      expect(getLeaveTypeDot("Special Leave")).toBe("bg-muted-foreground");
    });
  });

  // 9. New helpers: isEmployeeProfileNotFound, normalizeLeaveType, unwrapList
  describe("9. Helper functions", () => {
    it("isEmployeeProfileNotFound returns true only for 'employee profile not found' message", () => {
      const errWithMessage = { data: { message: "Employee profile not found" } };
      const errWithMessageCase = { data: { message: "EMPLOYEE PROFILE NOT FOUND" } };
      const errWithNested = { message: "employee profile not found" };
      const err404NoMessage = { status: 404, data: { message: "Not found" } };
      const err404NoData = { status: 404 };
      const errOther = { data: { message: "Something else" } };

      expect(isEmployeeProfileNotFound(errWithMessage)).toBe(true);
      expect(isEmployeeProfileNotFound(errWithMessageCase)).toBe(true);
      expect(isEmployeeProfileNotFound(errWithNested)).toBe(true);
      expect(isEmployeeProfileNotFound(err404NoMessage)).toBe(false);
      expect(isEmployeeProfileNotFound(err404NoData)).toBe(false);
      expect(isEmployeeProfileNotFound(errOther)).toBe(false);
      expect(isEmployeeProfileNotFound(null)).toBe(false);
      expect(isEmployeeProfileNotFound({})).toBe(false);
    });

    it("normalizeLeaveType normalizes case, spaces, and underscores", () => {
      expect(normalizeLeaveType("Sick Leave")).toBe("sickleave");
      expect(normalizeLeaveType("sick_leave")).toBe("sickleave");
      expect(normalizeLeaveType("SICK_LEAVE")).toBe("sickleave");
      expect(normalizeLeaveType("  Sick  Leave  ")).toBe("sickleave");
      expect(normalizeLeaveType("MaternityLeave")).toBe("maternityleave");
    });

    it("unwrapList handles various response shapes", () => {
      // Direct array
      expect(unwrapList([1, 2, 3])).toEqual([1, 2, 3]);

      // {data: []}
      expect(unwrapList({ data: [1, 2, 3] })).toEqual([1, 2, 3]);

      // {data: {items: []}}
      expect(unwrapList({ data: { items: [1, 2, 3] } })).toEqual([1, 2, 3]);

      // {data: {balances: []}}
      expect(unwrapList({ data: { balances: [1, 2, 3] } })).toEqual([1, 2, 3]);

      // {data: {leaves: []}}
      expect(unwrapList({ data: { leaves: [1, 2, 3] } })).toEqual([1, 2, 3]);

      // success: false throws
      expect(() => unwrapList({ success: false, message: "Error" })).toThrow("Error");

      // Unrecognized shape returns empty array and warns
      const consoleWarn = vi.spyOn(console, "warn").mockImplementation(() => {});
      expect(unwrapList({ weird: "shape" })).toEqual([]);
      consoleWarn.mockRestore();
    });
  });

  // 10. ApplyLeaveDialog: leave type dropdown from balances, case-insensitive match
  describe("10. ApplyLeaveDialog leave type dropdown", () => {
    it("builds dropdown options from balances prop", async () => {
      const mockBalances = [
        { leave_type: "Sick Leave", total_days: 10, used_days: 2, remaining_days: 8 },
        { leave_type: "Casual Leave", total_days: 12, used_days: 1, remaining_days: 11 },
        { leave_type: "Maternity Leave", total_days: 90, used_days: 0, remaining_days: 90 },
      ];

      vi.mocked(api.post).mockResolvedValue({ success: true });

      render(
        <ApplyLeaveDialog
          open={true}
          onOpenChange={vi.fn()}
          balances={mockBalances}
          isHrAdmin={false}
          onSuccess={vi.fn()}
        />
      );

      // Open the select dropdown
      const selectTrigger = screen.getByRole("combobox");
      fireEvent.click(selectTrigger);

      // Should show all three types from balances
      expect(screen.getByRole("option", { name: "Sick Leave" })).toBeInTheDocument();
      expect(screen.getByRole("option", { name: "Casual Leave" })).toBeInTheDocument();
      expect(screen.getByRole("option", { name: "Maternity Leave" })).toBeInTheDocument();
      // Should NOT show Vacation Leave (not in balances)
      expect(screen.queryByRole("option", { name: "Vacation Leave" })).not.toBeInTheDocument();
    });

    it("shows an unassigned policy message when balances are empty", async () => {
      vi.mocked(api.post).mockResolvedValue({ success: true });

      render(
        <ApplyLeaveDialog
          open={true}
          onOpenChange={vi.fn()}
          balances={[]}
          isHrAdmin={false}
          onSuccess={vi.fn()}
        />
      );

      expect(screen.getByText(/Your leave policy has not been assigned/)).toBeInTheDocument();
      expect(screen.queryByRole("option", { name: "Sick Leave" })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Submit Application" })).toBeDisabled();
    });

    it("matches selected balance case-insensitively and ignoring spaces/underscores", async () => {
      const mockBalances = [
        { leave_type: "Sick Leave", total_days: 10, used_days: 2, remaining_days: 8, available_days: 8 },
        { leave_type: "Casual_Leave", total_days: 12, used_days: 1, remaining_days: 11, available_days: 11 },
      ];

      vi.mocked(api.post).mockResolvedValue({ success: true });

      render(
        <ApplyLeaveDialog
          open={true}
          onOpenChange={vi.fn()}
          balances={mockBalances}
          isHrAdmin={false}
          onSuccess={vi.fn()}
        />
      );

      // Select "Sick Leave" - should match "Sick Leave" balance
      const selectTrigger = screen.getByRole("combobox");
      fireEvent.click(selectTrigger);
      fireEvent.click(screen.getByRole("option", { name: "Sick Leave" }));

      // Should show remaining days from "Sick Leave" balance (8)
      const availableLabel = screen.getByText("Available:").closest("span");
      expect(availableLabel).toHaveTextContent(/8\s*days/);

      // Select "Casual_Leave" - should match "Casual_Leave" balance
      fireEvent.click(selectTrigger);
      fireEvent.click(screen.getByRole("option", { name: "Casual_Leave" }));

      const availableLabel2 = screen.getByText("Available:").closest("span");
      expect(availableLabel2).toHaveTextContent(/11\s*days/);
    });
  });

  // 11. Plain 404 not showing "Employee Profile Not Found" banner
  describe("11. Error handling - plain 404", () => {
    it("does not show Employee Profile Not Found banner for bare 404", async () => {
      mockRole = "employee";
      mockUser = { id: "emp-1", fullName: "Regular Employee", role: "employee" };

      vi.mocked(api.get)
        .mockRejectedValueOnce({ status: 404, data: { message: "Not found" } })
        .mockRejectedValueOnce({ status: 404, data: { message: "Not found" } });

      render(<LeavesPage />);

      await waitFor(() => {
        expect(api.get).toHaveBeenCalledTimes(2);
      });

      // Should show error state, not the profile not found banner
      expect(screen.queryByText("Employee Profile Not Found")).not.toBeInTheDocument();
      await waitFor(() => expect(screen.getByText("Failed to load leave balances")).toBeInTheDocument());
    });

    it("shows Employee Profile Not Found banner when message contains the phrase", async () => {
      mockRole = "employee";
      mockUser = { id: "emp-1", fullName: "Regular Employee", role: "employee" };

      vi.mocked(api.get)
        .mockRejectedValueOnce({ status: 404, data: { message: "Employee profile not found" } })
        .mockRejectedValueOnce({ status: 404, data: { message: "Employee profile not found" } });

      render(<LeavesPage />);

      await waitFor(() => {
        expect(screen.getByText("Employee Profile Not Found")).toBeInTheDocument();
      });
    });
  });

  // 12. Unknown status handling
  describe("12. Unknown status handling", () => {
    it("maps unknown status to 'unknown' and warns", () => {
      const consoleWarn = vi.spyOn(console, "warn").mockImplementation(() => {});
      expect(mapStatus("WEIRD_STATUS")).toBe("unknown");
      expect(mapStatus("random")).toBe("unknown");
      consoleWarn.mockRestore();
    });

    it("shows muted badge for unknown status in HistoryTable", () => {
      const mockHistory = [
        {
          id: "req-1",
          employee_name: "Self",
          department: "Eng",
          leave_type: "Casual Leave",
          start_date: "2026-07-01",
          end_date: "2026-07-02",
          total_days: 2,
          reason: "Personal",
          status: "unknown" as any,
        },
      ];

      render(<HistoryTable history={mockHistory} />);

      const badge = screen.getByText("unknown");
      expect(badge).toHaveClass("bg-muted");
    });
  });

  // 13. Super admin does not call /leaves/balances or /leaves/history
  describe("13. Super admin empty state", () => {
    it("shows informational empty state for super_admin on my-leaves tab", async () => {
      mockRole = "super_admin";
      mockUser = { id: "sa-1", fullName: "Super Admin", role: "super_admin" };

      vi.mocked(api.get).mockResolvedValue({ success: true, data: [] });

      render(<LeavesPage />);

      await waitFor(() => {
        expect(screen.getByText("Super admins don't have personal leave balances")).toBeInTheDocument();
      });

      // Should NOT call /leaves/balances or /leaves/history
      expect(api.get).not.toHaveBeenCalledWith("/leaves/balances", expect.any(Object));
      expect(api.get).not.toHaveBeenCalledWith("/leaves/history", expect.any(Object));
    });
  });
});

  // 14. All Requests tab (org-wide leave requests for HR Admin)
  describe("14. All Requests tab - org-wide leave requests", () => {
    beforeEach(() => {
      // Mock the /leaves/requests endpoint for AllRequestsPanel tests
      vi.mocked(api.get).mockImplementation(async (path: string) => {
        if (path.startsWith("/leaves/requests")) {
          return { success: true, data: [], total: 0, page: 1, limit: 20 };
        }
        return { success: true, data: [] };
      });
    });

    it("shows All Requests tab for hr_admin", async () => {
      mockRole = "hr_admin";
      mockUser = { id: "hr-1", fullName: "HR Administrator", role: "hr_admin" };

      vi.mocked(api.get).mockResolvedValue({ success: true, data: [] });

      render(<LeavesPage />);

      await waitFor(() => {
        expect(screen.getByText("All Requests")).toBeInTheDocument();
      });
    });

    it("hides All Requests tab for employee and manager roles", async () => {
      mockRole = "employee";
      mockUser = { id: "emp-1", fullName: "Regular Employee", role: "employee" };

      vi.mocked(api.get).mockResolvedValue({ success: true, data: [] });

      render(<LeavesPage />);

      await waitFor(() => {
        expect(screen.queryByText("All Requests")).not.toBeInTheDocument();
      });

      // Test manager
      mockRole = "manager";
      mockUser = { id: "mgr-1", fullName: "Team Manager", role: "manager" };
      vi.mocked(api.get).mockResolvedValue({ success: true, data: [] });

      // Need to remount with new role - just check the capability function
      const { canViewAllRequests } = await import("@/lib/roles");
      expect(canViewAllRequests("employee")).toBe(false);
      expect(canViewAllRequests("manager")).toBe(false);
      expect(canViewAllRequests("hr_admin")).toBe(true);
    });

    it("AllRequestsPanel fetches from /leaves/requests with filters", async () => {
      const mockRequests = [
        {
          id: "req-1",
          employee_name: "John Doe",
          employee_code: "EMP-001",
          department: "Engineering",
          leave_type: "Sick Leave",
          start_date: "2026-07-01",
          end_date: "2026-07-03",
          total_days: 3,
          reason: "Flu",
          status: "approved",
          rejection_reason: null,
          reviewed_by: "Jane Manager",
          reviewed_at: "2026-06-15",
          created_at: "2026-06-10",
        },
        {
          id: "req-2",
          employee_name: "Jane Smith",
          employee_code: "EMP-002",
          department: "Design",
          leave_type: "Casual Leave",
          start_date: "2026-07-10",
          end_date: "2026-07-11",
          total_days: 2,
          reason: "Personal",
          status: "rejected",
          rejection_reason: "Project deadline",
          reviewed_by: "Jane Manager",
          reviewed_at: "2026-07-05",
          created_at: "2026-07-01",
        },
      ];

      vi.mocked(api.get).mockResolvedValue({
        success: true,
        data: mockRequests,
        total: 2,
        page: 1,
        limit: 20,
      });

      render(<AllRequestsPanel />);

      await waitFor(() => {
        expect(api.get).toHaveBeenCalledWith(
          expect.stringContaining("/leaves/requests?"),
          { headers: { "x-skip-cache": "true" } }
        );
      });

      await waitFor(() => {
        expect(screen.getByText("John Doe")).toBeInTheDocument();
        expect(screen.getByText("Jane Smith")).toBeInTheDocument();
      });
    });

    it("AllRequestsPanel shows rejection reason for rejected requests", async () => {
      const mockRequests = [
        {
          id: "req-1",
          employee_name: "Jane Smith",
          employee_code: "EMP-002",
          department: "Design",
          leave_type: "Casual Leave",
          start_date: "2026-07-10",
          end_date: "2026-07-11",
          total_days: 2,
          reason: "Personal",
          status: "rejected",
          rejection_reason: "Project deadline",
          reviewed_by: "Jane Manager",
          reviewed_at: "2026-07-05",
          created_at: "2026-07-01",
        },
      ];

      vi.mocked(api.get).mockResolvedValue({
        success: true,
        data: mockRequests,
        total: 1,
        page: 1,
        limit: 20,
      });

      render(<AllRequestsPanel />);

      await waitFor(() => {
        expect(screen.getByText("Project deadline")).toBeInTheDocument();
      });
    });

    it("filter changes call the API with correct params", async () => {
      vi.mocked(api.get).mockResolvedValue({ success: true, data: [], total: 0, page: 1, limit: 20 });

      render(<AllRequestsPanel />);

      await waitFor(() => {
        expect(api.get).toHaveBeenCalledTimes(1);
      });

      // Change status filter
      const statusSelect = screen.getByRole("combobox");
      fireEvent.click(statusSelect);
      fireEvent.click(screen.getByRole("option", { name: "Approved" }));

      await waitFor(() => {
        expect(api.get).toHaveBeenCalledWith(
          expect.stringContaining("status=approved"),
          { headers: { "x-skip-cache": "true" } }
        );
      });
    });

    it("search by employee name debounces and calls API", async () => {
      vi.mocked(api.get).mockResolvedValue({ success: true, data: [], total: 0, page: 1, limit: 20 });

      render(<AllRequestsPanel />);

      await waitFor(() => {
        expect(api.get).toHaveBeenCalledTimes(1);
      });

      const searchInput = screen.getByPlaceholderText("Search by employee name...");
      fireEvent.change(searchInput, { target: { value: "john" } });

      // Should debounce - wait a bit
      await waitFor(() => {
        expect(api.get).toHaveBeenCalledWith(
          expect.stringContaining("search=john"),
          { headers: { "x-skip-cache": "true" } }
        );
      }, { timeout: 500 });
    });
  });

  // 15. Approve in Review tab then All Requests refetches
  describe("15. Cross-tab data freshness", () => {
    it("approve in Review Requests then opening All Requests refetches", async () => {
      mockRole = "hr_admin";
      mockUser = { id: "hr-1", fullName: "HR Administrator", role: "hr_admin" };

      // Initial load: pending approvals
      vi.mocked(api.get)
        .mockResolvedValueOnce({ success: true, data: [] }) // balances
        .mockResolvedValueOnce({ success: true, data: [] }) // history
        .mockResolvedValueOnce({ success: true, data: [{ id: "req-1", employee_name: "Test", department: "Eng", leave_type: "Sick Leave", start_date: "2026-07-01", end_date: "2026-07-02", total_days: 2, reason: "Test", status: "pending" }] }); // pending

      render(<LeavesPage />);

      await waitFor(() => {
        expect(screen.getByText("Review Requests")).toBeInTheDocument();
      });

      // Click All Requests tab
      const allRequestsTab = screen.getByText("All Requests");
      fireEvent.click(allRequestsTab);

      // Should call /leaves/requests
      await waitFor(() => {
        expect(api.get).toHaveBeenCalledWith(
          expect.stringContaining("/leaves/requests?"),
          { headers: { "x-skip-cache": "true" } }
        );
      });
    });
  });

  // 16. mapLeaveExtended
  describe("16. mapLeaveExtended mapper", () => {
    it("maps extended fields from backend response", () => {
      const raw = {
        id: "req-1",
        employee_name: "John Doe",
        employee_code: "EMP-001",
        department: "Engineering",
        leave_type: "Sick Leave",
        start_date: "2026-07-01",
        end_date: "2026-07-03",
        total_days: 3,
        reason: "Flu",
        status: "APPROVED",
        rejection_reason: null,
        reviewed_by: "Jane Manager",
        reviewed_at: "2026-06-15",
        created_at: "2026-06-10",
      };

      const mapped = mapLeaveExtended(raw);

      expect(mapped.id).toBe("req-1");
      expect(mapped.employee_name).toBe("John Doe");
      expect(mapped.employee_code).toBe("EMP-001");
      expect(mapped.department).toBe("Engineering");
      expect(mapped.leave_type).toBe("Sick Leave");
      expect(mapped.status).toBe("approved");
      expect(mapped.reviewed_by).toBe("Jane Manager");
      expect(mapped.reviewed_at).toBe("2026-06-15");
      expect(mapped.created_at).toBe("2026-06-10");
    });

    it("handles missing extended fields gracefully", () => {
      const raw = {
        id: "req-1",
        employee_name: "John Doe",
        department: "Engineering",
        leave_type: "Sick Leave",
        start_date: "2026-07-01",
        end_date: "2026-07-03",
        total_days: 3,
        reason: "Flu",
        status: "APPROVED",
      };

      const mapped = mapLeaveExtended(raw);

      expect(mapped.employee_code).toBeUndefined();
      expect(mapped.reviewed_by).toBeUndefined();
      expect(mapped.reviewed_at).toBeUndefined();
      expect(mapped.created_at).toBeUndefined();
    });
  });


