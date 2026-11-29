import type { ReactNode } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import { http, HttpResponse } from "msw";
import { server } from "@/test/setup";
import { aurix, type Role } from "@/lib/aurix-store";
import { settingsApi } from "@/redux/settingsApi";
import sidebarReducer from "@/store/sidebar/sidebarSlice";
import { payrollApi, invalidatePayrollDashboardCache } from "@/services/payrollApi";
import { PayrollDashboardPage } from "@/pages/PayrollDashboardPage";

const navigateMock = vi.hoisted(() => vi.fn());

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, ...props }: { children?: ReactNode; to?: string }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
  useNavigate: () => navigateMock,
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

vi.mock("recharts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("recharts")>();
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children?: ReactNode }) => (
      <div data-testid="responsive-chart" style={{ width: 800, height: 280 }}>
        {children}
      </div>
    ),
  };
});

function createTestStore(role: Role = "hr_admin", permissions: string[] = ["*"]) {
  return configureStore({
    reducer: {
      sidebar: sidebarReducer,
      [settingsApi.reducerPath]: settingsApi.reducer,
    },
    preloadedState: {
      sidebar: {
        userPermissions: permissions,
        userRole: role,
        sidebarOpen: true,
        expandedSections: {},
        loading: false,
        error: null,
      },
    },
    middleware: (getDefault) => getDefault().concat(settingsApi.middleware),
  });
}

function setUser(role: Role = "hr_admin", id = "hr-user-1") {
  aurix.set({
    user: {
      id,
      fullName: "Payroll Admin",
      email: "payroll@ofc360.in",
      phone: "",
      role,
      companyId: "comp-1",
      emailVerified: true,
      onboardingComplete: true,
      createdAt: "2026-01-01T00:00:00Z",
    },
  });
}

describe("OFC360 Complete Payroll Dashboard End-to-End Integration", () => {
  beforeEach(() => {
    navigateMock.mockReset();
    invalidatePayrollDashboardCache();
    window.sessionStorage.clear();
    window.history.replaceState({}, "", "/dashboard/payroll");
    setUser("hr_admin", "hr-user-1");

    // Default auxiliary endpoint handlers so unexercised secondary panels never
    // fall through MSW (`onUnhandledRequest: "bypass"`) onto a live local backend (401 -> session clear).
    server.use(
      http.get("*/api/v2/payroll/cycles/:cycleId", ({ params }) =>
        HttpResponse.json({
          success: true,
          data: {
            id: String(params.cycleId ?? "cycle-nov"),
            name: "Payroll Period",
            period_month: 11,
            period_year: 2026,
            start_date: "2026-11-01",
            end_date: "2026-11-30",
            pay_date: "2026-12-01",
            status: "Open",
          },
        })
      ),
      http.get("*/api/v2/payroll/runs", () =>
        HttpResponse.json({ success: true, data: { items: [], total: 0 } })
      ),
      http.get("*/api/v2/payroll/runs/:runId/validation", () =>
        HttpResponse.json({ success: true, data: { run_id: "run", issues: [] } })
      ),
      http.get("*/api/v2/payroll/runs/:runId/approval", () =>
        HttpResponse.json({
          success: true,
          data: {
            approval: {
              pending_count: 0,
              approved_count: 0,
              rejected_count: 0,
              sent_back_count: 0,
            },
          },
        })
      ),
      http.get("*/api/v2/payroll/payment-batches/summary", () =>
        HttpResponse.json({
          success: true,
          data: {
            total_batches: 0,
            reconciliation_percentage: 0,
          },
        })
      ),
      http.get("*/api/v2/payroll/payment-batches", () =>
        HttpResponse.json({ success: true, data: { items: [], total: 0 } })
      ),
      http.get("*/api/v2/payroll/statutory/summary", () =>
        HttpResponse.json({ success: true, data: { financial_year: "2026-2027" } })
      ),
      http.get("*/api/v2/payroll/reports/department_payroll", () =>
        HttpResponse.json({ success: true, data: { rows: [] } })
      ),
      http.get("*/api/v1/payroll/admin/payslips", () =>
        HttpResponse.json({ success: true, data: { items: [], summary: {} } })
      ),
      http.get("*/api/v1/payroll/security/audit", () =>
        HttpResponse.json({ success: true, data: { items: [] } })
      )
    );
  });

  afterEach(() => {
    vi.clearAllMocks();
    aurix.set({ user: null });
  });

  it("uses canonical GET /api/v1/payroll/dashboard and /generation-status, never v2/dashboard or undeclared /status", async () => {
    let v1DashboardCalls = 0;
    let v2DashboardCalls = 0;
    let generationStatusCalls = 0;
    let undeclaredStatusCalls = 0;

    server.use(
      http.get("*/api/v1/payroll/dashboard", () => {
        v1DashboardCalls += 1;
        return HttpResponse.json({
          success: true,
          data: {
            period: {
              id: "cycle-nov-2026",
              name: "November 2026",
              month: 11,
              year: 2026,
              start_date: "2026-11-01",
              end_date: "2026-11-30",
              pay_date: "2026-12-01",
              status: "Finalized",
            },
            status: "Finalized",
            summary: {
              total_employees: 18,
              total_employees_paid: 12,
              gross_payroll_paise: 250000000, // ₹25,00,000.00
              total_deductions_paise: 15000000, // ₹1,50,000.00
              net_payroll_paise: 235000000, // ₹23,50,000.00
              employer_contributions_paise: 30000000, // ₹3,00,000.00
              total_payroll_cost_paise: 280000000, // ₹28,00,000.00 (no double counting!)
              pending_payroll_amount_paise: 45000000, // ₹4,50,000.00 still unsettled even when Finalized!
              failed_payments_count: 2,
              pending_approvals_count: 3,
              payroll_exceptions_count: 4,
            },
            issues: {
              errors: [
                { id: "e1", severity: "error", message: "Missing IFSC", resolved: false },
                { id: "e2", severity: "error", message: "Old Fixed Error", resolved: true },
              ],
              warnings: [
                { id: "w1", severity: "warning", message: "PAN unverified", resolved: false },
              ],
            },
            recent_runs: [
              {
                id: "run-nov",
                run_number: "PR-202611-01",
                period_id: "cycle-nov-2026",
                period_name: "November 2026",
                status: "Finalized",
                payment_status: "Partial",
                employee_count: 18,
                gross_payroll: 2500000,
                total_deductions: 150000,
                net_payroll: 2350000,
              },
              {
                id: "run-failed-calc",
                period_id: "cycle-oct-2026",
                period_name: "October 2026",
                status: "Failed",
                employee_count: 18,
                gross_payroll: null,
                net_payroll: null,
              },
            ],
          },
        });
      }),
      http.get("*/api/v2/payroll/dashboard", () => {
        v2DashboardCalls += 1;
        return new HttpResponse(null, { status: 404 });
      }),
      http.get("*/api/v2/payroll/runs/run-1/generation-status", () => {
        generationStatusCalls += 1;
        return HttpResponse.json({
          success: true,
          data: { run_id: "run-1", status: "Processing", progress: 65 },
        });
      }),
      http.get("*/api/v2/payroll/runs/run-1/status", () => {
        undeclaredStatusCalls += 1;
        return new HttpResponse(null, { status: 404 });
      })
    );

    const dash = await payrollApi.getDashboard({ cycleId: "cycle-nov-2026", month: 11, year: 2026 });
    expect(v1DashboardCalls).toBe(1);
    expect(v2DashboardCalls).toBe(0);

    // Exact KPI reconciliation assertions
    expect(dash.summary.totalPayrollCost).toBe(2800000);
    expect(dash.summary.employerContributions).toBe(300000);
    expect(dash.summary.grossPayroll).toBe(2500000);
    expect(dash.summary.totalDeductions).toBe(150000);
    expect(dash.summary.netPayroll).toBe(2350000);
    // Paid count must NOT copy cycle headcount (18), pending must NOT reset to 0 on Finalized
    expect(dash.summary.totalEmployeesPaid).toBe(12);
    expect(dash.summary.pendingPayrollAmount).toBe(450000);
    expect(dash.summary.failedPaymentsCount).toBe(2);
    expect(dash.summary.pendingApprovalsCount).toBe(3);
    // Resolved issue excluded from issues arrays
    expect(dash.issues?.errors).toHaveLength(1);
    expect(dash.summary.averageSalary).toBeCloseTo(2500000 / 18, 2);

    const runStatus = await payrollApi.getPayrollRunStatus("run-1");
    expect(generationStatusCalls).toBe(1);
    expect(undeclaredStatusCalls).toBe(0);
    expect(runStatus.status).toBe("Processing");
    expect(runStatus.progress).toBe(65);
  });

  it("blocks super_admin BEFORE firing cycles or dashboard API requests", () => {
    let apiCalls = 0;
    server.use(
      http.get("*/api/v2/payroll/cycles", () => {
        apiCalls += 1;
        return HttpResponse.json({ success: true, data: [] });
      }),
      http.get("*/api/v1/payroll/dashboard", () => {
        apiCalls += 1;
        return HttpResponse.json({ success: true, data: {} });
      })
    );

    setUser("super_admin", "sa-1");
    render(
      <Provider store={createTestStore("super_admin")}>
        <PayrollDashboardPage />
      </Provider>
    );

    expect(screen.getByText("Tenant Payroll Access Restricted")).toBeInTheDocument();
    expect(apiCalls).toBe(0);
  });

  it("surfaces HTTP 404 transparently instead of suppressing errors, and renders reconciled 11 KPIs + sections when loaded", async () => {
    server.use(
      http.get("*/api/v2/payroll/cycles", () =>
        HttpResponse.json({
          success: true,
          data: {
            items: [
              {
                id: "cycle-nov",
                name: "November 2026",
                period_month: 11,
                period_year: 2026,
                start_date: "2026-11-01",
                end_date: "2026-11-30",
                pay_date: "2026-12-01",
                status: "Finalized",
                is_current: true,
                employee_count: 18,
              },
              {
                id: "cycle-oct",
                name: "October 2026",
                period_month: 10,
                period_year: 2026,
                start_date: "2026-10-01",
                end_date: "2026-10-31",
                pay_date: "2026-11-01",
                status: "Closed",
                is_current: false,
                employee_count: 17,
              },
            ],
          },
        })
      ),
      http.get("*/api/v1/payroll/dashboard", () =>
        HttpResponse.json({ message: "Dashboard endpoint unavailable" }, { status: 404 })
      )
    );

    render(
      <Provider store={createTestStore("hr_admin")}>
        <PayrollDashboardPage />
      </Provider>
    );

    await waitFor(
      () => {
        expect(screen.getByText("Unable to Load Payroll Dashboard")).toBeInTheDocument();
        expect(screen.getByText(/404/)).toBeInTheDocument();
      },
      { timeout: 5000 }
    );

    // Fix endpoint to return rich backend payload and click Retry
    server.use(
      http.get("*/api/v1/payroll/dashboard", () =>
        HttpResponse.json({
          success: true,
          data: {
            period: { id: "cycle-nov", name: "November 2026", status: "Finalized" },
            status: "Finalized",
            summary: {
              total_employees: 18,
              total_employees_paid: 12,
              gross_payroll: 2500000,
              total_deductions: 150000,
              net_payroll: 2350000,
              employer_contributions: 300000,
              total_payroll_cost: 2800000,
              pending_payroll_amount: 450000,
              payroll_exceptions_count: 1,
              failed_payments_count: 2,
              pending_approvals_count: 3,
              average_salary: 138888.89,
            },
            readiness: {
              is_ready: false,
              items: [
                {
                  id: "bank",
                  label: "Bank Account Verification",
                  status: "Warning",
                  message: "2 employees pending IFSC validation",
                },
              ],
            },
            payment_summary: {
              total_payable_amount: 2350000,
              paid_amount: 1900000,
              outstanding_amount: 450000,
              failed_amount: 95000,
              on_hold_amount: 40000,
              fully_paid_employees: 12,
              reconciliation_status: "Partially Reconciled",
            },
            approval_summary: {
              pending_count: 3,
              approved_count: 1,
              rejected_count: 0,
              sent_back_count: 0,
              current_stage: "Finance Controller Sign-off",
              approver_role: "Finance Controller",
            },
            compliance_summary: {
              financial_year: "2026-2027",
              obligations: [
                {
                  component: "PF",
                  label: "Provident Fund (EPF / EPS)",
                  employee_contribution: 90000,
                  employer_contribution: 90000,
                  total_liability: 180000,
                  payment_status: "Pending",
                  filing_status: "Pending ECR",
                },
              ],
            },
            payslip_summary: {
              eligible_employees: 18,
              generated_count: 18,
              published_count: 12,
              pending_count: 6,
              failed_count: 0,
            },
            department_breakdown: [
              {
                department_id: "dept-eng",
                department_name: "Engineering",
                employee_count: 12,
                gross_payroll: 1900000,
                total_deductions: 110000,
                net_payroll: 1790000,
                employer_contributions: 228000,
                total_payroll_cost: 2128000,
                percentage_share: 76,
              },
            ],
            alerts: [
              {
                id: "al-1",
                severity: "warning",
                title: "Failed Salary Transfers Require Retry",
                message: "2 transfers returned by beneficiary bank",
                route: "/dashboard/payroll/payments",
              },
            ],
            activity_logs: [
              {
                id: "act-1",
                actor: "Rohan CFO",
                action: "Payroll Run Finalized",
                timestamp: "2026-11-28T09:00:00Z",
                entity_label: "November 2026",
              },
            ],
            recent_runs: [],
          },
        })
      )
    );

    fireEvent.click(screen.getByRole("button", { name: /Retry/i }));

    await waitFor(
      () => {
        expect(screen.getByTestId("payroll-dashboard-root")).toBeInTheDocument();
        expect(screen.getByText("₹28,00,000.00")).toBeInTheDocument(); // Total Payroll Cost
        expect(screen.getByText("₹25,00,000.00")).toBeInTheDocument(); // Gross
        expect(screen.getByText("₹1,50,000.00")).toBeInTheDocument(); // Deductions
        expect(screen.getByText("₹3,00,000.00")).toBeInTheDocument(); // Employer Contributions
        expect(screen.getAllByText("₹4,50,000.00").length).toBeGreaterThanOrEqual(2); // Pending Payroll
        expect(screen.getByText("Bank Account Verification")).toBeInTheDocument();
        expect(screen.getByText("Finance Controller Sign-off")).toBeInTheDocument();
        expect(screen.getByText("Provident Fund (EPF / EPS)")).toBeInTheDocument();
        expect(screen.getByText("Failed Salary Transfers Require Retry")).toBeInTheDocument();
        expect(screen.getByText("Payroll Run Finalized")).toBeInTheDocument();
      },
      { timeout: 5000 }
    );
  }, 15_000);

  it("executes full idempotent Run Payroll -> Process state machine cleanly and blocks double-clicks", async () => {
    let createCalls = 0;
    let processCalls = 0;
    let lastIdemKey: string | null = null;

    server.use(
      http.get("*/api/v2/payroll/cycles", () =>
        HttpResponse.json({
          success: true,
          data: {
            items: [
              {
                id: "cycle-dec-2026",
                name: "December 2026",
                period_month: 12,
                period_year: 2026,
                start_date: "2026-12-01",
                end_date: "2026-12-31",
                pay_date: "2027-01-01",
                status: "Open",
                is_current: true,
                is_locked: false,
                employee_count: 15,
              },
            ],
          },
        })
      ),
      http.get("*/api/v1/payroll/dashboard", () =>
        HttpResponse.json({
          success: true,
          data: {
            period: { id: "cycle-dec-2026", name: "December 2026", status: "Open", employee_count: 15 },
            status: "Open",
            summary: { employee_count: 15, gross_payroll: null, net_payroll: null, total_deductions: null, employer_cost: null },
            readiness: { is_ready: true, items: [{ id: "att", label: "Attendance", status: "Ready" }] },
            recent_runs: [],
          },
        })
      ),
      http.post("*/api/v2/payroll/runs", ({ request }) => {
        createCalls += 1;
        lastIdemKey = request.headers.get("Idempotency-Key");
        return HttpResponse.json({
          success: true,
          data: { id: "run-dec-99", status: "Draft" },
        });
      }),
      http.post("*/api/v2/payroll/runs/run-dec-99/process", () => {
        processCalls += 1;
        return HttpResponse.json({
          success: true,
          data: { id: "run-dec-99", status: "Processing", message: "Queued calculation" },
        });
      })
    );

    render(
      <Provider store={createTestStore("hr_admin")}>
        <PayrollDashboardPage />
      </Provider>
    );

    await waitFor(
      () => expect(screen.getByRole("button", { name: /Run Payroll/i })).toBeEnabled(),
      { timeout: 5000 }
    );

    fireEvent.click(screen.getByRole("button", { name: /Run Payroll/i }));
    await waitFor(() =>
      expect(screen.getByText("Confirm Provisional Payroll Run")).toBeInTheDocument()
    );

    const confirmBtn = screen.getByRole("button", { name: /Confirm & Run/i });
    fireEvent.click(confirmBtn);
    fireEvent.click(confirmBtn); // Rapid double-click must be ignored

    await waitFor(
      () => {
        expect(createCalls).toBe(1);
        expect(processCalls).toBe(1);
        expect(lastIdemKey).toBeTruthy();
        expect(navigateMock).toHaveBeenCalledWith({
          to: "/dashboard/payroll/runs/run-dec-99/processing",
        });
      },
      { timeout: 5000 }
    );
  }, 15_000);

  it("isolates auxiliary section failures in sectionErrors and prevents employer_cost double-counting and void run pollution", async () => {
    server.use(
      http.get("*/api/v1/payroll/dashboard", () =>
        HttpResponse.json({
          success: true,
          data: {
            period: {
              id: "cycle-sep-2026",
              name: "September 2026",
              month: 9,
              year: 2026,
              start_date: "2026-09-01",
              end_date: "2026-09-30",
              status: "Finalized",
            },
            status: "Finalized",
            summary: {
              total_employees: 10,
              gross_payroll: 1000000,
              total_deductions: 80000,
              net_payroll: 920000,
              // Backend packed gross + employer contributions (10,00,000 + 1,20,000) into legacy employer_cost
              employer_cost: 1120000,
            },
            recent_runs: [],
          },
        })
      ),
      http.get("*/api/v2/payroll/runs", () =>
        HttpResponse.json({
          success: true,
          data: {
            items: [
              {
                id: "run-sep-ok",
                period_id: "cycle-sep-2026",
                period_name: "September 2026",
                status: "Finalized",
                gross_payroll: 1000000,
                net_payroll: 920000,
                employer_cost: 120000,
              },
              {
                id: "run-aug-void",
                period_id: "cycle-aug-2026",
                period_name: "August 2026",
                status: "Void",
                gross_payroll: 9999999,
                net_payroll: 9999999,
              },
              {
                id: "run-aug-ok",
                period_id: "cycle-aug-2026",
                period_name: "August 2026",
                status: "Finalized",
                gross_payroll: 950000,
                net_payroll: 880000,
                employer_cost: 114000,
              },
            ],
          },
        })
      ),
      http.get("*/api/v2/payroll/reports/department_payroll", () =>
        HttpResponse.json({ detail: "Department aggregation timed out" }, { status: 500 })
      ),
      http.get("*/api/v2/payroll/statutory/summary", () =>
        HttpResponse.json({
          success: true,
          data: {
            financial_year: "2026-2027",
            pf_totals: { total_employee_pf_paise: 4500000, total_employer_pf_paise: 4500000 },
          },
        })
      )
    );

    const dash = await payrollApi.getDashboard({
      cycleId: "cycle-sep-2026",
      forceRefresh: true,
      hydrateSections: true,
    });

    // Must extract employer contributions (1,20,000) from packed legacy employer_cost (11,20,000) without adding gross twice
    expect(dash.summary.totalPayrollCost).toBe(1120000);
    expect(dash.summary.employerContributions).toBe(120000);
    expect(dash.summary.grossPayroll).toBe(1000000);

    // Void/superseded run must be excluded from recentRuns and payrollTrends
    expect(dash.recentRuns?.map((r) => r.id)).toEqual(["run-sep-ok", "run-aug-ok"]);
    expect(dash.payrollTrends?.map((t) => t.label)).toEqual(["August 2026", "September 2026"]);

    // Healthy section (statutory) populated while failing section (departmentBreakdown) is isolated in sectionErrors
    expect(dash.complianceSummary?.obligations).toHaveLength(1);
    expect(dash.sectionErrors?.departmentBreakdown?.status).toBe(500);
  });
});
