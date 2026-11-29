import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { server } from "@/test/setup";
import { aurix, type Role } from "@/lib/aurix-store";
import { checkRouteAccess } from "@/lib/route-guards";
import { variableInputsApi } from "../api/variableInputsApi";
import VariableInputsPage from "../pages/VariableInputsPage";

vi.mock("@tanstack/react-router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-router")>();
  return {
    ...actual,
    Link: ({
      children,
      to,
      className,
    }: {
      children?: ReactNode;
      to?: string;
      className?: string;
    }) => (
      <a href={to} className={className}>
        {children}
      </a>
    ),
  };
});

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

function setUser(role: Role = "hr_admin", id = "hr-1") {
  aurix.set({
    user: {
      id,
      fullName: "Priya Payroll",
      email: "priya@ofc360.in",
      phone: "",
      role,
      companyId: "comp-1",
      emailVerified: true,
      onboardingComplete: true,
      createdAt: "2026-01-01T00:00:00Z",
    },
  });
}

function installDefaultMetadataHandlers() {
  server.use(
    http.get("*/api/v2/payroll/cycles", () =>
      HttpResponse.json({
        success: true,
        data: [
          {
            id: "period-nov",
            name: "November 2026",
            month: 11,
            year: 2026,
            start_date: "2026-11-01",
            end_date: "2026-11-30",
            status: "Processing",
            is_current: true,
          },
        ],
      })
    ),
    http.get("*/api/v1/employees", () =>
      HttpResponse.json({
        success: true,
        data: {
          items: [
            {
              id: "11111111-1111-1111-1111-111111111111",
              employee_code: "EMP-001",
              full_name: "Rahul Sharma",
              department_name: "Engineering",
              designation: "Senior Engineer",
              employment_type: "full_time",
            },
            {
              id: "22222222-2222-2222-2222-222222222222",
              employee_code: "EMP-002",
              full_name: "Meera Nair",
              department_name: "Sales",
              designation: "Sales Lead",
              employment_type: "full_time",
            },
          ],
          total: 2,
        },
      })
    ),
    http.get("*/api/v1/departments", () =>
      HttpResponse.json({ success: true, data: { items: [{ id: "d1", name: "Engineering" }] } })
    ),
    http.get("*/api/v2/payroll/pay-components", () =>
      HttpResponse.json({
        success: true,
        data: [{ id: "pc-ot", code: "OVERTIME", name: "Overtime Allowance", type: "earning" }],
      })
    ),
    http.get("*/api/v2/payroll/runs", () =>
      HttpResponse.json({
        success: true,
        data: [{ id: "run-nov-1", run_number: "RUN-NOV-001", period_id: "period-nov" }],
      })
    )
  );
}

describe("Variable Inputs Management — Data Flow, Normalization & Controls", () => {
  beforeEach(() => {
    setUser("hr_admin");
    installDefaultMetadataHandlers();
  });

  afterEach(() => {
    aurix.set({ user: null });
  });

  it("blocks super_admin at route guard and component level without dispatching tenant API requests", () => {
    const guard = checkRouteAccess("/dashboard/payroll/variable-inputs", "super_admin");
    expect(guard.allowed).toBe(false);

    let calledApi = false;
    server.use(
      http.get("*/api/v2/payroll/variable-inputs", () => {
        calledApi = true;
        return HttpResponse.json({ success: true, data: { items: [], total: 0 } });
      })
    );

    setUser("super_admin", "sa-1");
    render(<VariableInputsPage />);

    expect(screen.getByText(/Access Denied/i)).toBeInTheDocument();
    expect(calledApi).toBe(false);
  });

  it("normalizes snake_case payloads, hydrates employee/code/department without UUID leak, formats contextual units & INR amounts, preserves real timestamps & statuses", async () => {
    server.use(
      http.get("*/api/v2/payroll/variable-inputs", () =>
        HttpResponse.json({
          success: true,
          data: {
            total: 4,
            page: 1,
            limit: 20,
            items: [
              {
                id: "vi-1",
                employee_id: "11111111-1111-1111-1111-111111111111",
                // UUID placed in employee_code -> must be stripped & hydrated from Employee Master as EMP-001
                employee_code: "11111111-1111-1111-1111-111111111111",
                input_type: "overtime",
                description: "Infrastructure Maintenance OT",
                quantity: 8,
                unit_type: "hours",
                rate: 500,
                amount: 4000,
                payroll_period_id: "period-nov",
                status: "approved",
                created_at: "2026-11-25T10:30:00+05:30",
              },
              {
                id: "vi-2",
                employee_id: "22222222-2222-2222-2222-222222222222",
                employee_code: "EMP-002",
                employee_name: "Meera Nair",
                input_type: "bonus",
                description: "Quarterly Performance Bonus",
                quantity: 1,
                amount_paise: 2500000,
                payroll_period_id: "period-nov",
                status: "pending_approval",
                created_at: "2026-11-24T09:15:00+05:30",
              },
              {
                id: "vi-3",
                employee_id: "emp-3",
                employee_code: "EMP-003",
                employee_name: "Arjun Mehta",
                input_type: "reimbursement",
                description: "Client Travel Claim",
                quantity: 1,
                unit_type: "claim",
                amount: 12500,
                payroll_period_id: "period-nov",
                payroll_run_id: "run-nov-1",
                status: "processed",
                created_at: "2026-11-20T14:00:00+05:30",
              },
              {
                id: "vi-4",
                employee_id: "emp-4",
                employee_code: "EMP-004",
                employee_name: "Sonia Kapoor",
                input_type: "incentive",
                description: "Enterprise Deal Closer",
                amount: null,
                status: null,
                created_at: null,
              },
            ],
          },
        })
      )
    );

    render(<VariableInputsPage />);

    await waitFor(
      () => {
        expect(screen.getByText("Rahul Sharma")).toBeInTheDocument();
        expect(screen.getByText(/EMP-001/)).toBeInTheDocument();
        expect(screen.getByText("8 hours")).toBeInTheDocument();
        expect(screen.getAllByText("₹4,000.00").length).toBeGreaterThanOrEqual(1);
        expect(screen.getByText("25 Nov 2026")).toBeInTheDocument();

        expect(screen.getByText("Meera Nair")).toBeInTheDocument();
        expect(screen.getByText("1 unit")).toBeInTheDocument();
        expect(screen.getAllByText("₹25,000.00").length).toBeGreaterThanOrEqual(1);
        expect(screen.getByText("Pending Approval")).toBeInTheDocument();

        expect(screen.getByText("Arjun Mehta")).toBeInTheDocument();
        expect(screen.getByText("1 claim")).toBeInTheDocument();
        expect(screen.getAllByText("₹12,500.00").length).toBeGreaterThanOrEqual(1);
        expect(screen.getByText("Processed")).toBeInTheDocument();

        // Missing amount/date/status rendered cleanly without synthetic defaults
        expect(screen.getByText("Sonia Kapoor")).toBeInTheDocument();
        expect(screen.getByText("Amount Not Configured")).toBeInTheDocument();
        expect(screen.getByText("Date Not Available")).toBeInTheDocument();
        expect(screen.getByText("Not Available")).toBeInTheDocument();
        expect(screen.queryByText("11111111-1111-1111-1111-111111111111")).not.toBeInTheDocument();
      },
      { timeout: 5000 }
    );

    // Reimbursement stays separated from Total Approved Amount (Bonus + OT = 29,000? Pending is 25k, Approved OT is 4k, Reimb is 12.5k!)
    // Total Approved Amount (earnings only: Rahul OT 4,000) == ₹4,000.00; Total Reimbursement Amount == ₹12,500.00
    expect(screen.getAllByText("₹4,000.00").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("₹12,500.00").length).toBeGreaterThanOrEqual(2);
  });

  it("opens Details drawer with Employee/Approval/Payroll Processing sections and submits Approval remarks cleanly", async () => {
    let approvedId: string | null = null;
    let approvalBody: Record<string, unknown> | null = null;

    server.use(
      http.get("*/api/v2/payroll/variable-inputs", () =>
        HttpResponse.json({
          success: true,
          data: {
            total: 1,
            page: 1,
            limit: 20,
            items: [
              {
                id: "vi-pending-99",
                employee_id: "22222222-2222-2222-2222-222222222222",
                employee_code: "EMP-002",
                employee_name: "Meera Nair",
                department_name: "Sales",
                input_type: "incentive",
                description: "Q3 Quota Overachievement",
                quantity: 1,
                amount: 15000,
                payroll_period_id: "period-nov",
                status: "pending_approval",
                created_by: "Rohan Manager",
                created_at: "2026-11-24T11:00:00+05:30",
              },
            ],
          },
        })
      ),
      http.post("*/api/v2/payroll/variable-inputs/vi-pending-99/approve", async ({ request }) => {
        approvedId = "vi-pending-99";
        approvalBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ success: true, data: { id: "vi-pending-99", status: "approved" } });
      })
    );

    render(<VariableInputsPage />);

    await waitFor(() => expect(screen.getByText("Meera Nair")).toBeInTheDocument(), {
      timeout: 5000,
    });

    fireEvent.click(screen.getByRole("button", { name: /^View$/i }));
    await waitFor(
      () => {
        expect(screen.getAllByText("Q3 Quota Overachievement").length).toBeGreaterThanOrEqual(2);
        expect(screen.getByText("Rohan Manager")).toBeInTheDocument();
        expect(screen.getByText(/excluded from payroll runs until approved/i)).toBeInTheDocument();
      },
      { timeout: 5000 }
    );

    fireEvent.click(screen.getByRole("button", { name: /Approve Input/i }));
    fireEvent.change(screen.getByPlaceholderText(/Verified against attendance/i), {
      target: { value: "Verified Q3 sales ledger" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Confirm Approval/i }));

    await waitFor(
      () => {
        expect(approvedId).toBe("vi-pending-99");
        expect(approvalBody?.remarks).toBe("Verified Q3 sales ledger");
      },
      { timeout: 5000 }
    );
  }, 15_000);

  it("integrates backend overtime calculation endpoint inside Create Variable Input dialog", async () => {
    let createdPayload: Record<string, unknown> | null = null;

    server.use(
      http.get("*/api/v2/payroll/variable-inputs", () =>
        HttpResponse.json({ success: true, data: { items: [], total: 0 } })
      ),
      http.post("*/api/v1/payroll/overtime/calculate", () =>
        HttpResponse.json({
          success: true,
          data: {
            amount: 4800,
            rate: 600,
            currency: "INR",
          },
        })
      ),
      http.post("*/api/v2/payroll/variable-inputs", async ({ request }) => {
        createdPayload = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ success: true, data: { id: "vi-created-1", status: "pending_approval" } });
      })
    );

    render(<VariableInputsPage />);
    await waitFor(() => expect(screen.getByRole("button", { name: /New Input/i })).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: /New Input/i }));
    await waitFor(() => expect(screen.getByLabelText(/Employee \*/i)).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText(/Employee \*/i), {
      target: { value: "11111111-1111-1111-1111-111111111111" },
    });
    fireEvent.change(screen.getByLabelText(/Overtime Hours/i), {
      target: { value: "8" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Calculate Overtime/i }));

    await waitFor(() => {
      expect((screen.getByLabelText(/Total Amount \(INR\)/i) as HTMLInputElement).value).toBe("4800");
    });

    fireEvent.change(screen.getByLabelText(/Description \*/i), {
      target: { value: "Weekend deployment support" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Submit Variable Input/i }));

    await waitFor(
      () => {
        expect(createdPayload).not.toBeNull();
        expect(createdPayload?.employeeId).toBe("11111111-1111-1111-1111-111111111111");
        expect(createdPayload?.amountPaise).toBe(480000);
        expect(createdPayload?.units).toBe(8);
        expect(createdPayload?.unitType).toBe("hours");
      },
      { timeout: 5000 }
    );
  }, 15_000);

  it("never defaults missing status to approved or substitutes 0 on API failure", async () => {
    server.use(
      http.get("*/api/v2/payroll/variable-inputs", () =>
        HttpResponse.json({ message: "Service unavailable" }, { status: 500 })
      )
    );

    render(<VariableInputsPage />);
    await waitFor(
      () => {
        expect(screen.getAllByText(/Unable to Load Variable Inputs/i).length).toBeGreaterThanOrEqual(
          1
        );
      },
      { timeout: 5000 }
    );
    expect(screen.queryByText("₹0.00")).not.toBeInTheDocument();

    // Also assert normalizer directly leaves missing status as unknown
    server.use(
      http.get("*/api/v2/payroll/variable-inputs", () =>
        HttpResponse.json({
          success: true,
          data: {
            items: [{ id: "v-empty", employee_id: "e1", input_type: "bonus", status: null }],
            total: 1,
          },
        })
      )
    );
    const parsed = await variableInputsApi.getVariableInputs();
    expect(parsed.items[0].status).toBe("unknown");
    expect(parsed.items[0].amountPaise).toBeNull();
    expect(parsed.items[0].createdAt).toBe("");
  }, 15_000);
});
