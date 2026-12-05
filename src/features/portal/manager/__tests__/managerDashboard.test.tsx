import React from "react";
import { configureStore } from "@reduxjs/toolkit";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Provider } from "react-redux";
import { beforeEach, describe, expect, it, vi } from "vitest";
import managerDashboardReducer, {
  createInitialManagerDashboardState,
  resetManagerDashboard,
  setCustomDateRange,
  setDateRangePreset,
  setTeamFilter,
} from "@/store/managerDashboard/managerDashboardSlice";
import {
  selectManagerAuthorizedDepartments,
  selectManagerPrimaryKpis,
  selectManagerSmartAlerts,
} from "@/store/managerDashboard/managerDashboardSelectors";
import {
  fetchManagerDashboardOverview,
  reviewManagerApproval,
} from "@/store/managerDashboard/managerDashboardThunks";
import { ManagerDashboard } from "../ManagerDashboard";
import { aurix } from "@/lib/aurix-store";

const mockApiGet = vi.fn();
const mockApiPost = vi.fn();
const mockApiPatch = vi.fn();

vi.mock("@/api/client", () => ({
  api: {
    get: (...args: any[]) => mockApiGet(...args),
    post: (...args: any[]) => mockApiPost(...args),
    patch: (...args: any[]) => mockApiPatch(...args),
  },
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    children,
    to,
    className,
  }: {
    children: React.ReactNode;
    to: string;
    className?: string;
  }) => (
    <a href={to} className={className}>
      {children}
    </a>
  ),
}));

vi.mock("recharts", () => {
  const MockBox = ({ children }: { children?: React.ReactNode }) => (
    <div data-testid="recharts-mock">{children}</div>
  );
  return {
    ResponsiveContainer: MockBox,
    PieChart: MockBox,
    Pie: MockBox,
    Cell: () => null,
    Tooltip: () => null,
    Legend: () => null,
    BarChart: MockBox,
    Bar: () => null,
    XAxis: () => null,
    YAxis: () => null,
    CartesianGrid: () => null,
  };
});

function createTestStore() {
  return configureStore({
    reducer: {
      managerDashboard: managerDashboardReducer,
    },
  });
}

function setupDefaultApiResponses(overrides?: { failAttendance?: boolean }) {
  mockApiGet.mockImplementation(async (url: string) => {
    if (url.startsWith("/managers/profile")) {
      return {
        data: {
          id: "mgr-1",
          full_name: "Aarav Mehta",
          designation: "Engineering Manager",
          department: "Engineering",
          team_name: "Core Platform",
          company_name: "OFC360 Corp",
        },
      };
    }
    if (url.startsWith("/managers/dashboard")) {
      return {
        data: {
          direct_reports_count: 2,
          team_attendance_rate: 50,
          pending_leave_approvals: 1,
          upcoming_reviews: 1,
          team_productivity_score: null,
        },
      };
    }
    if (url.startsWith("/managers/team")) {
      return {
        data: {
          items: [
            {
              id: "emp-1",
              employee_id: "EMP001",
              full_name: "Priya Sharma",
              designation: "Senior Engineer",
              department: "Engineering",
              status: "active",
              shift_name: "General Shift",
              joining_date: new Date().toISOString().slice(0, 10),
            },
            {
              id: "emp-2",
              employee_id: "EMP002",
              full_name: "Rohan Verma",
              designation: "Product Designer",
              department: "Design",
              status: "active",
              shift_name: "Morning Shift",
            },
          ],
        },
      };
    }
    if (url.startsWith("/attendance/team") || url.startsWith("/attendance/summary")) {
      if (overrides?.failAttendance) {
        throw new Error("Attendance service offline");
      }
      if (url.startsWith("/attendance/team")) {
        return {
          data: [
            {
              id: "att-1",
              employee_id: "emp-1",
              employee_name: "Priya Sharma",
              status: "present",
              check_in_time: "09:10",
              working_hours: 8.2,
              shift_name: "General Shift",
            },
            {
              id: "att-2",
              employee_id: "emp-2",
              employee_name: "Rohan Verma",
              status: "not_checked_in",
              shift_name: "Morning Shift",
            },
            {
              id: "att-unauthorized",
              employee_id: "emp-999",
              employee_name: "Unauthorized Outside Employee",
              status: "absent",
            },
          ],
        };
      }
      return { data: { total_scheduled: 2, present: 1, absent: 0, on_leave: 0, late: 0, not_checked_in: 1 } };
    }
    if (url.startsWith("/attendance/analytics") || url.startsWith("/ai/attendance/trend")) {
      return { data: [{ day: "Mon", present: 2, absent: 0, late: 0 }] };
    }
    if (url.startsWith("/attendance/late") || url.startsWith("/attendance/early-leaving") || url.startsWith("/attendance/missing") || url.startsWith("/attendance/regularization")) {
      return { data: [] };
    }
    if (url.startsWith("/leaves/pending")) {
      return {
        data: [
          {
            id: "11111111-2222-4333-8444-555555555555",
            employee_id: "emp-1",
            employee_name: "Priya Sharma",
            department: "Engineering",
            leave_type: "Casual Leave",
            start_date: "2026-12-03",
            end_date: "2026-12-04",
            total_days: 2,
            status: "pending",
          },
          {
            id: "lv-unauth",
            employee_id: "emp-999",
            employee_name: "Outside Employee",
            leave_type: "Medical",
            start_date: "2026-12-03",
            end_date: "2026-12-03",
            status: "pending",
          },
        ],
      };
    }
    if (url.startsWith("/timesheets/pending")) {
      return {
        data: [
          {
            id: "ts-1",
            employee_id: "emp-2",
            employee_name: "Rohan Verma",
            department: "Design",
            week_start_date: "2026-11-23",
            total_hours: 40,
            status: "pending",
          },
        ],
      };
    }
    if (url.startsWith("/timesheets/history")) {
      return { data: [] };
    }
    if (url.startsWith("/exits")) {
      return {
        data: [
          {
            id: "ex-1",
            employee_id: "emp-2",
            employee_name: "Rohan Verma",
            department: "Design",
            resignation_date: "2026-11-25",
            last_working_day: "2026-12-25",
            stage: "under_review",
            manager_approval_status: "pending",
            fnf_amount: 150000, // Should never leak
          },
        ],
      };
    }
    if (url.startsWith("/employees/emp-1/onboarding-status")) {
      return { data: { status: "in_progress", completion_percentage: 75 } };
    }
    if (url.startsWith("/performance/team")) {
      return { data: { goal_completion_rate: 72, average_rating: 4.4 } };
    }
    if (url.startsWith("/performance/goals")) {
      return {
        data: [
          {
            id: "g-1",
            employee_id: "emp-1",
            employee_name: "Priya Sharma",
            title: "Launch Q4 API Gateway",
            progress: 72,
            status: "in_progress",
          },
        ],
      };
    }
    if (url.startsWith("/performance/reviews")) {
      return {
        data: [
          {
            id: "rev-1",
            employee_id: "emp-1",
            employee_name: "Priya Sharma",
            status: "pending",
            rating: 4.5,
          },
        ],
      };
    }
    if (url.startsWith("/calendar/holidays")) {
      return { data: [{ id: "h-1", holiday_name: "Year End Holiday", holiday_date: "2026-12-25" }] };
    }
    if (url.startsWith("/notifications")) {
      return {
        data: [
          {
            id: "n-1",
            title: "Timesheet Reminder",
            body: "1 timesheet awaiting review",
            priority: "high",
            is_read: false,
            created_at: new Date().toISOString(),
          },
        ],
      };
    }
    return { data: [] };
  });
}

describe("ManagerDashboard Redux & Components", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    aurix.set({
      user: {
        id: "mgr-1",
        fullName: "Aarav Mehta",
        email: "aarav@ofc360.com",
        phone: "9999999999",
        role: "manager",
        companyId: "comp-1",
        companyName: "OFC360 Corp",
        emailVerified: true,
        onboardingComplete: true,
        createdAt: "2026-01-01T00:00:00Z",
      },
      company: {
        id: "comp-1",
        name: "OFC360 Corp",
      },
    });
    setupDefaultApiResponses();
  });

  it("updates filters and resets state cleanly on logout/reset", () => {
    let state = createInitialManagerDashboardState();
    state = managerDashboardReducer(state, setDateRangePreset("week"));
    expect(state.filters.preset).toBe("week");

    state = managerDashboardReducer(
      state,
      setCustomDateRange({ startDate: "2026-11-01", endDate: "2026-11-15" }),
    );
    expect(state.filters.preset).toBe("custom");
    expect(state.filters.startDate).toBe("2026-11-01");

    state = managerDashboardReducer(state, setTeamFilter("Engineering"));
    expect(state.filters.team).toBe("Engineering");

    state = managerDashboardReducer(state, resetManagerDashboard());
    expect(state.filters.preset).toBe("today");
    expect(state.filters.team).toBe("all");
    expect(state.scopeKey).toBeNull();
  });

  it("enforces reporting team scoping, pre-cutoff attendance handling, and honest missing tasks API", async () => {
    const store = createTestStore();
    await store.dispatch(fetchManagerDashboardOverview({ force: true }) as any);

    const state: any = store.getState();
    const dash = state.managerDashboard;

    expect(dash.team.data).toHaveLength(2);
    expect(selectManagerAuthorizedDepartments(state)).toEqual(["Design", "Engineering"]);

    // Unauthorized outside employee records are filtered out
    expect(dash.attendance.data.records.map((r: any) => r.employeeId)).toEqual(["emp-1", "emp-2"]);
    // Rohan Verma has not checked in yet and stays pending cutoff (absent remains 0)
    expect(dash.attendance.data.notCheckedIn).toBe(1);
    expect(dash.attendance.data.absent).toBe(0);

    // Non-team leave request filtered out; Priya's leave and Rohan's timesheet remain.
    const approvalEmployees = dash.approvals.data.items.map((a: any) => a.employeeName);
    expect(approvalEmployees).not.toContain("Outside Employee");
    expect(approvalEmployees).toContain("Priya Sharma");
    expect(approvalEmployees).toContain("Rohan Verma");

    // Tasks missing API honesty
    expect(dash.tasks.status).toBe("unavailable");
    expect(dash.tasks.missingNotice?.domain).toBe("Tasks & Assignments");

    const kpis = selectManagerPrimaryKpis(state);
    expect(kpis).toHaveLength(8);
    expect(kpis.find((k) => k.id === "open_tasks")?.valueText).toBe("No API");
    expect(kpis.find((k) => k.id === "present_today")?.value).toBe(1);
    expect(kpis.find((k) => k.id === "pending_approvals")?.value).toBe(2);

    // Exit state strips HR-only settlement fields
    expect(dash.lifecycle.data.activeExits.every((exit: any) => exit.fnf_amount === undefined)).toBe(true);

    // Smart alerts generated from genuine pending conditions
    const alerts = selectManagerSmartAlerts(state);
    expect(alerts.some((a) => a.id === "alert-pending-leaves")).toBe(true);
    expect(alerts.some((a) => a.id === "alert-pending-timesheets")).toBe(true);
  });

  it("renders all 9 dashboard sections cleanly and triggers real approval mutations", async () => {
    mockApiPost.mockResolvedValue({ success: true });
    const store = createTestStore();

    render(
      <Provider store={store}>
        <ManagerDashboard />
      </Provider>,
    );

    await waitFor(() => {
      expect(screen.getByText("Team Attendance Overview")).toBeInTheDocument();
      expect(screen.getByText("Approval Center")).toBeInTheDocument();
    });

    expect(screen.queryByText(/Welcome back/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Refresh Dashboard/i })).not.toBeInTheDocument();

    // All 8 KPI titles rendered inside Primary team KPIs region
    const kpiSection = screen.getByRole("region", { name: "Primary team KPIs" });
    expect(within(kpiSection).getByText("Total Team Members")).toBeInTheDocument();
    expect(within(kpiSection).getByText("Present Today")).toBeInTheDocument();
    expect(within(kpiSection).getByText("Absent Today")).toBeInTheDocument();
    expect(within(kpiSection).getByText("On Leave")).toBeInTheDocument();
    expect(within(kpiSection).getByText("Late Check-ins")).toBeInTheDocument();
    expect(within(kpiSection).getByText("Pending Approvals")).toBeInTheDocument();
    expect(within(kpiSection).getByText("Open Tasks")).toBeInTheDocument();
    expect(within(kpiSection).getByText("Overdue Tasks")).toBeInTheDocument();

    // Operational sections
    expect(screen.getByText("Team Attendance Overview")).toBeInTheDocument();
    expect(screen.getByText("Approval Center")).toBeInTheDocument();
    expect(screen.getByText("Tasks & Assignments API Pending Backend Contract")).toBeInTheDocument();
    expect(screen.getByText("Team Performance Overview")).toBeInTheDocument();
    expect(screen.getByText("Timesheet Overview")).toBeInTheDocument();
    expect(screen.getByText("Team Leaves Summary")).toBeInTheDocument();
    expect(screen.getByText("Roster Management Overview")).toBeInTheDocument();
    expect(screen.getByText("Employee Lifecycle")).toBeInTheDocument();
    expect(screen.getByText("Upcoming Events & Team Calendar")).toBeInTheDocument();
    expect(screen.getByText("Smart Alerts & Notifications")).toBeInTheDocument();
    expect(screen.getByText("Recent Team Activity")).toBeInTheDocument();
    expect(screen.getByText("Quick Actions")).toBeInTheDocument();

    // Approve first approval button (Casual Leave for Priya Sharma)
    const approveButtons = screen.getAllByRole("button", { name: /^Approve$/i });
    fireEvent.click(approveButtons[0]);

    await waitFor(() => {
      expect(mockApiPost).toHaveBeenCalledWith("/leaves/11111111-2222-4333-8444-555555555555/review", {
        status: "APPROVED",
      });
    });
  });

  it("displays genuine error states when backend attendance fails", async () => {
    setupDefaultApiResponses({ failAttendance: true });
    const store = createTestStore();

    render(
      <Provider store={store}>
        <ManagerDashboard />
      </Provider>,
    );

    await waitFor(() => {
      expect(
        screen.getByText("Could not load team attendance overview"),
      ).toBeInTheDocument();
    });
  });

  it("prevents duplicate concurrent approval calls via thunk condition", async () => {
    let resolvePost!: (val: any) => void;
    mockApiPost.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolvePost = resolve;
        }),
    );

    const store = createTestStore();
    const p1 = store.dispatch(
      reviewManagerApproval({
        id: "11111111-2222-4333-8444-555555555555",
        category: "leave",
        decision: "APPROVED",
      }) as any,
    );
    const p2 = store.dispatch(
      reviewManagerApproval({
        id: "11111111-2222-4333-8444-555555555555",
        category: "leave",
        decision: "APPROVED",
      }) as any,
    );

    resolvePost({ success: true });
    await Promise.all([p1, p2]);

    expect(mockApiPost).toHaveBeenCalledTimes(1);
  });
});
