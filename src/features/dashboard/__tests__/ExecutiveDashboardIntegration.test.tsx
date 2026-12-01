import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ExecutiveDashboard } from "../ExecutiveDashboard";

const mockApiGet = vi.fn();
const mockApiPost = vi.fn();
const mockGetPendingApprovals = vi.fn();
const mockApproveLeave = vi.fn();
const mockRejectLeave = vi.fn();
const mockGetEmployeeDocuments = vi.fn();
const mockGetDocumentSummary = vi.fn();
const mockGetExpiringDocuments = vi.fn();
const mockVerifyDocument = vi.fn();
const mockRejectDocument = vi.fn();
const mockGetExpenses = vi.fn();
const mockApproveExpense = vi.fn();
const mockRejectExpense = vi.fn();
const mockGetWeeklyAttendance = vi.fn();
const mockGetAttendanceAnalytics = vi.fn();

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, className }: { children: React.ReactNode; to: string; className?: string }) => (
    <a href={to} className={className}>
      {children}
    </a>
  ),
}));

vi.mock("recharts", async () => {
  const original = await vi.importActual<typeof import("recharts")>("recharts");
  return {
    ...original,
    ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
      <div data-testid="responsive-container" style={{ width: 400, height: 220 }}>
        {children}
      </div>
    ),
  };
});

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    info: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("@/api", () => ({
  apiInstance: {
    get: (...args: unknown[]) => mockApiGet(...args),
    post: (...args: unknown[]) => mockApiPost(...args),
  },
}));

vi.mock("@/services/leavesApi", () => ({
  getPendingApprovals: (...args: unknown[]) => mockGetPendingApprovals(...args),
  approveLeave: (...args: unknown[]) => mockApproveLeave(...args),
  rejectLeave: (...args: unknown[]) => mockRejectLeave(...args),
}));

vi.mock("@/features/documents/api/documentsApi", () => ({
  documentsApi: {
    getEmployeeDocuments: (...args: unknown[]) => mockGetEmployeeDocuments(...args),
    getDocumentSummary: (...args: unknown[]) => mockGetDocumentSummary(...args),
    getExpiringDocuments: (...args: unknown[]) => mockGetExpiringDocuments(...args),
    verifyDocument: (...args: unknown[]) => mockVerifyDocument(...args),
    rejectDocument: (...args: unknown[]) => mockRejectDocument(...args),
  },
}));

vi.mock("@/services/expensesApi", () => ({
  expensesApi: {
    getExpenses: (...args: unknown[]) => mockGetExpenses(...args),
    approveExpense: (...args: unknown[]) => mockApproveExpense(...args),
    rejectExpense: (...args: unknown[]) => mockRejectExpense(...args),
  },
}));

vi.mock("@/services/attendanceApi", () => ({
  attendanceApi: {
    getWeeklyAttendance: (...args: unknown[]) => mockGetWeeklyAttendance(...args),
    getAttendanceAnalytics: (...args: unknown[]) => mockGetAttendanceAnalytics(...args),
  },
}));

vi.mock("@/features/notifications", () => ({
  useNotifications: () => ({ items: [] }),
  useArchive: () => ({ mutate: vi.fn() }),
}));

vi.mock("@/features/announcements/components/LatestAnnouncementsWidget", () => ({
  LatestAnnouncementsWidget: () => <div data-testid="announcements-widget">Announcements Widget</div>,
}));

function renderWithQueryClient(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

function setupPopulatedMocks() {
  const todayIso = new Date().toISOString().split("T")[0];

  mockApiGet.mockImplementation((url: string) => {
    if (url === "/departments") {
      return Promise.resolve({
        data: {
          items: [
            { id: "d1", name: "Platform Engineering", employee_count: 18, attendance_rate: 94, productivity_rate: 91 },
            { id: "d2", name: "People Operations", employee_count: 6, attendance_rate: 98, productivity_rate: 95 },
          ],
        },
      });
    }
    if (url === "/hierarchy") {
      return Promise.resolve({
        data: {
          total_nodes: 24,
          growth_mom: 8,
          history: [
            { month: "Jan", headcount: 20 },
            { month: "Feb", headcount: 24 },
          ],
        },
      });
    }
    if (url === "/employees") {
      return Promise.resolve({
        data: { items: Array.from({ length: 24 }, (_, idx) => ({ id: `emp_${idx}`, full_name: `Emp ${idx}` })) },
      });
    }
    if (url === "/jobs") {
      return Promise.resolve({
        data: {
          items: [
            { id: "job-101", title: "Staff Cloud Architect", department: "Platform Engineering", status: "OPEN", applicant_count: 12 },
          ],
        },
      });
    }
    if (url === "/assets") {
      return Promise.resolve({
        data: {
          items: [
            { id: "a1", status: "assigned", assigned_to: "emp_1" },
            { id: "a2", status: "available" },
          ],
        },
      });
    }
    if (url === "/exits") {
      return Promise.resolve({
        data: {
          items: [{ id: "exit-77", employee_name: "Arjun Nair", status: "PENDING", last_working_day: "2026-12-30" }],
        },
      });
    }
    if (url === "/payroll/salary-structures") {
      return Promise.resolve({ data: [] });
    }
    if (url === "/payroll/dashboard") {
      return Promise.resolve({
        data: {
          summary: { total_gross: 1850000, processed_count: 22, pending_count: 2, paid_count: 20 },
          recentRuns: [
            { periodName: "Oct", grossPayroll: 1650000 },
            { periodName: "Nov", grossPayroll: 1850000 },
          ],
        },
      });
    }
    if (url === "/recruitment/candidates") {
      return Promise.resolve({
        data: [{ id: "cand-1", full_name: "Nisha Verma", stage: "Offer Approval", job_title: "Staff Cloud Architect" }],
      });
    }
    if (url === "/interviews") {
      return Promise.resolve({
        data: [{ id: "iv-1", candidate_name: "Amina Patel", job_title: "Staff Cloud Architect", round_name: "Architecture", scheduled_at: `${todayIso}T11:30:00Z` }],
      });
    }
    if (url === "/attendance/regularization") {
      return Promise.resolve({ data: [] });
    }
    if (url === "/admin/employee-onboarding") {
      return Promise.resolve({ data: [{ id: "ob-1", full_name: "Vikram Sethi", status: "Docs Verification" }] });
    }
    if (url === "/recruitment/dashboard") {
      return Promise.resolve({
        data: { funnel: [{ stage: "Applied", count: 14 }, { stage: "Interview", count: 4 }] },
      });
    }
    if (url === "/calendar/dashboard") {
      return Promise.resolve({ data: { events: [] } });
    }
    if (url === "/calendar/holidays") {
      return Promise.resolve({ data: [{ id: "h1", name: "Founder's Day Holiday", date: "2026-12-25" }] });
    }
    if (url === "/settings/audit-logs") {
      return Promise.resolve({
        data: [{ id: "log-1", action: "Payroll Approved", details: "November 2026 batch", actor_name: "Finance Controller" }],
      });
    }
    if (url === "/ai/dashboard") {
      return Promise.resolve({
        data: {
          resumes_screened: 49,
          policy_queries: 112,
          hours_saved: 19,
          recent_activity: [{ action: "JD Draft", detail: "Generated Staff Cloud Architect JD", timestamp: new Date().toISOString() }],
        },
      });
    }
    if (url === "/ai/compliance/dashboard") {
      return Promise.resolve({ data: { compliance_score: 97 } });
    }
    if (url === "/ai/employee-health/dashboard") {
      return Promise.resolve({ data: { wellness_score: 89, high_risk_count: 1 } });
    }
    if (url === "/analytics/attrition") {
      return Promise.resolve({ data: { monthly: [{ month: "Nov", rate: 1.8 }] } });
    }
    if (url === "/analytics/workforce") {
      return Promise.resolve({ data: { gender_diversity: [{ name: "Women", value: 11 }, { name: "Men", value: 13 }] } });
    }
    return Promise.resolve({ data: {} });
  });

  mockGetPendingApprovals.mockResolvedValue([
    {
      id: "leave-404",
      employee_name: "Devika Rao",
      department: "Platform Engineering",
      leave_type: "Earned Leave",
      days: 2,
      start_date: "2026-12-10",
      end_date: "2026-12-11",
    },
  ]);
  mockApproveLeave.mockResolvedValue({ success: true });
  mockGetEmployeeDocuments.mockResolvedValue({
    data: [{ id: "doc-9", title: "PAN Verification Scan", status: "PENDING", created_at: "2026-11-30T10:00:00Z" }],
  });
  mockGetDocumentSummary.mockResolvedValue({ total: 42, verified: 38, pending: 3, rejected: 1, expiring: 2, expired: 0 });
  mockGetExpiringDocuments.mockResolvedValue([]);
  mockGetExpenses.mockResolvedValue({ items: [] });
  mockGetWeeklyAttendance.mockResolvedValue({ weekly: [{ day: "Mon", present: 23, late: 1 }] });
  mockGetAttendanceAnalytics.mockResolvedValue({ attendanceRate: 96 });
}

function setupEmptyMocks() {
  mockApiGet.mockResolvedValue({ data: [] });
  mockGetPendingApprovals.mockResolvedValue([]);
  mockGetEmployeeDocuments.mockResolvedValue({ data: [] });
  mockGetDocumentSummary.mockResolvedValue({ total: 0, verified: 0, pending: 0, rejected: 0, expiring: 0, expired: 0 });
  mockGetExpiringDocuments.mockResolvedValue([]);
  mockGetExpenses.mockResolvedValue({ items: [] });
  mockGetWeeklyAttendance.mockResolvedValue({ weekly: [] });
  mockGetAttendanceAnalytics.mockResolvedValue({ attendanceRate: 0 });
}

describe("ExecutiveDashboard Integration (No Mock Data)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders live backend metrics, removes all mock strings, and executes real leave approval + invalidation", async () => {
    setupPopulatedMocks();

    renderWithQueryClient(<ExecutiveDashboard />);

    await waitFor(() => {
      expect(screen.getByText("Devika Rao")).toBeInTheDocument();
      expect(screen.getByText("Staff Cloud Architect")).toBeInTheDocument();
      expect(screen.getByText("Amina Patel")).toBeInTheDocument();
      expect(screen.getByText("PAN Verification Scan")).toBeInTheDocument();
      expect(screen.getByText("Founder's Day Holiday")).toBeInTheDocument();
      expect(screen.getByText(/Payroll Approved/)).toBeInTheDocument();
      expect(screen.getByText("49")).toBeInTheDocument();
    });

    // Ensure removed mock constants never render
    expect(screen.queryByText("Kabir Mehta")).not.toBeInTheDocument();
    expect(screen.queryByText("Siddharth Rao")).not.toBeInTheDocument();
    expect(screen.queryByText("Senior Backend Engineer")).not.toBeInTheDocument();
    expect(screen.queryByText("6 / 6")).not.toBeInTheDocument();

    // Execute real leave approval mutation
    fireEvent.click(screen.getByRole("button", { name: /Approve/i }));

    await waitFor(() => {
      expect(mockApproveLeave).toHaveBeenCalledWith("leave-404");
    });
  });

  it("renders genuine empty states across all widgets when backend returns no records", async () => {
    setupEmptyMocks();

    renderWithQueryClient(<ExecutiveDashboard />);

    await waitFor(() => {
      expect(screen.getByText("All leave approvals are cleared.")).toBeInTheDocument();
      expect(screen.getByText("No active candidates in the recruitment pipeline yet.")).toBeInTheDocument();
      expect(screen.getByText("No active job openings.")).toBeInTheDocument();
      expect(screen.getByText("No interviews scheduled for today.")).toBeInTheDocument();
      expect(screen.getByText("No weekly attendance records yet.")).toBeInTheDocument();
      expect(screen.getByText("No monthly payroll runs recorded yet.")).toBeInTheDocument();
      expect(screen.getByText("No recent documents uploaded")).toBeInTheDocument();
      expect(screen.getByText("No upcoming holidays or company events.")).toBeInTheDocument();
      expect(screen.getByText("No recent HR activity recorded yet.")).toBeInTheDocument();
      expect(screen.getByText("No department metrics available yet.")).toBeInTheDocument();
    });
  });

  it("shows API error banner and retries when core dashboard endpoints fail", async () => {
    mockApiGet.mockRejectedValue(new Error("Service unavailable"));
    mockGetPendingApprovals.mockResolvedValue([]);
    mockGetEmployeeDocuments.mockResolvedValue({ data: [] });
    mockGetDocumentSummary.mockResolvedValue({ total: 0, verified: 0, pending: 0, rejected: 0, expiring: 0, expired: 0 });
    mockGetExpiringDocuments.mockResolvedValue([]);
    mockGetExpenses.mockResolvedValue({ items: [] });
    mockGetWeeklyAttendance.mockResolvedValue({ weekly: [] });
    mockGetAttendanceAnalytics.mockResolvedValue({ attendanceRate: 0 });

    renderWithQueryClient(<ExecutiveDashboard />);

    await waitFor(() => {
      expect(screen.getByText(/Some live metrics could not be loaded \(Service unavailable\)/)).toBeInTheDocument();
    });

    const retryBtn = screen.getByRole("button", { name: /Retry/i });
    const callCountBeforeRetry = mockApiGet.mock.calls.length;
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(mockApiGet.mock.calls.length).toBeGreaterThan(callCountBeforeRetry);
    });
  });
});
