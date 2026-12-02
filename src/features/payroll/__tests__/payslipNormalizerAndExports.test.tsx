import type { ReactNode } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import { http, HttpResponse } from "msw";
import { server } from "@/test/setup";
import { aurix } from "@/lib/aurix-store";
import { settingsApi } from "@/redux/settingsApi";
import sidebarReducer from "@/store/sidebar/sidebarSlice";
import * as payrollBarrel from "@/services/payroll";
import * as normalizersBarrel from "@/services/payroll/normalizers";
import {
  normalizePayrollPayslipData,
  normalizePayslip,
  normalizePayslipHistoryItem,
} from "@/services/payroll/normalizers/index";
import {
  getPayslip,
  getPayslipById,
  getMyPayslips,
  getEmployeePayslipHistory,
} from "@/services/payroll/payslipsApi";
import { PayrollPayslipPage } from "@/pages/PayrollPayslipPage";

const navigateMock = vi.hoisted(() => vi.fn());

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, ...props }: { children?: ReactNode; to?: string }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
  useNavigate: () => navigateMock,
  useParams: () => ({ runId: "run-oct-2026", employeeId: "emp-42" }),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

function createTestStore() {
  return configureStore({
    reducer: {
      sidebar: sidebarReducer,
      [settingsApi.reducerPath]: settingsApi.reducer,
    },
    preloadedState: {
      sidebar: {
        userPermissions: ["*"],
        userRole: "hr_admin",
        sidebarOpen: true,
        expandedSections: {},
        loading: false,
        error: null,
      },
    },
    middleware: (getDefault) => getDefault().concat(settingsApi.middleware),
  });
}

describe("Payroll Normalizer Barrel Exports & Payslip Data Flow", () => {
  beforeEach(() => {
    navigateMock.mockReset();
    aurix.set({
      isRestoring: false,
      user: {
        id: "hr-admin-1",
        fullName: "Payroll Admin",
        email: "admin@ofc360.in",
        phone: "",
        role: "hr_admin",
        companyId: "comp-1",
        emailVerified: true,
        onboardingComplete: true,
        createdAt: "2026-01-01T00:00:00Z",
      },
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
    aurix.set({ user: null });
  });

  it("exports normalizePayrollPayslipData and all payroll normalizers from barrel modules", () => {
    expect(typeof normalizePayrollPayslipData).toBe("function");
    expect(typeof normalizersBarrel.normalizePayrollPayslipData).toBe("function");
    expect(typeof normalizersBarrel.normalizePayslip).toBe("function");
    expect(typeof normalizersBarrel.normalizePayslipHistoryItem).toBe("function");
    expect(typeof payrollBarrel.normalizePayrollPayslipData).toBe("function");
    expect(typeof payrollBarrel.getPayslip).toBe("function");
    expect(typeof payrollBarrel.getPayslipById).toBe("function");
    expect(typeof payrollBarrel.payrollApi).toBe("object");
  });

  it("normalizes backend snake_case and paise payslip payloads cleanly without synthetic calculations", () => {
    const normalized = normalizePayrollPayslipData("run-2026-10", "emp-42", {
      payslip_number: "PS-202610-0042",
      period_name: "October 2026",
      financial_year: "2026-2027",
      status: "Finalized",
      payment_date: "2026-11-01",
      net_pay_paise: 8425007,
      employee: {
        employee_code: "EMP-0042",
        full_name: "Asha Kulkarni",
        department: "Engineering",
        designation: "Senior Engineer",
        pan_number: "ABCDE1234F",
        uan_number: "100200300400",
        bank_info: {
          bank_name: "HDFC Bank",
          account_number_masked: "XXXX6789",
          ifsc_code: "HDFC0001234",
          payment_mode: "NEFT",
        },
      },
      attendance: {
        working_days: 31,
        paid_days: 30,
        lop_days: 1,
      },
      earnings: {
        basic_paise: 5000000,
        hra_paise: 2500000,
        special_allowance: 25000.07,
        gross_earnings_paise: 10000007,
      },
      deductions: {
        pf_paise: 180000,
        esi: 0,
        pt: 200,
        tds_paise: 1375000,
        total_deductions_paise: 1575000,
      },
      employer_contributions: {
        pf_paise: 180000,
        eps_paise: 125000,
      },
    });

    expect(normalized.runId).toBe("run-2026-10");
    expect(normalized.employeeId).toBe("emp-42");
    expect(normalized.isFinalized).toBe(true);
    expect(normalized.payslipNumber).toBe("PS-202610-0042");
    expect(normalized.employee.id).toBe("EMP-0042");
    expect(normalized.employee.name).toBe("Asha Kulkarni");
    expect(normalized.employee.bankInfo?.paymentMode).toBe("NEFT");
    expect(normalized.attendance.lopDays).toBe(1);
    expect(normalized.earnings.basic).toBe(50000);
    expect(normalized.earnings.specialAllowance).toBe(25000.07);
    expect(normalized.earnings.grossEarnings).toBe(100000.07);
    expect(normalized.deductions.pf).toBe(1800);
    expect(normalized.deductions.esi).toBe(0);
    expect(normalized.deductions.pt).toBe(200);
    expect(normalized.deductions.tds).toBe(13750);
    expect(normalized.deductions.totalDeductions).toBe(15750);
    expect(normalized.netPay).toBe(84250.07);
    expect(normalized.employerContributions?.pf).toBe(1800);
    expect(normalized.deductions.loan).toBeNull();
    expect(normalizePayslip(null)).toBeNull();

    const hist = normalizePayslipHistoryItem({
      id: "ps-hist-1",
      run_id: "run-2026-10",
      employee_id: "emp-42",
      period_month: 10,
      period_year: 2026,
      net_pay_paise: 8425007,
      gross_earnings_paise: 10000007,
      status: "Finalized",
    });
    expect(hist.grossEarnings).toBe(100000.07);
    expect(hist.netPay).toBe(84250.07);
    expect(hist.isFinalized).toBe(true);
  });

  it("keeps issued company details and employee identity attached to the selected payslip", async () => {
    server.use(
      http.get("*/api/v1/payroll/payslips", () => HttpResponse.json({
        data: { items: [{ id: "ps-acme-1", run_id: "run-1", employee: { id: "emp-1", full_name: "Asha" }, net_pay: 45000 }] },
      })),
      http.get("*/api/v1/payroll/payslips/ps-acme-1/pdf", () => new HttpResponse("%PDF-test", { headers: { "Content-Type": "application/pdf" } })),
    );
    const list = await payrollBarrel.payrollApi.getOrganizationPayslips();
    expect(list.items[0]).toMatchObject({ id: "ps-acme-1", employeeId: "emp-1", employeeName: "Asha", netPay: 45000 });
    expect(await (await payrollBarrel.payrollApi.downloadPayslipById("ps-acme-1")).text()).toBe("%PDF-test");

    const slip = normalizePayslip({
      id: "ps-acme-1",
      run_id: "run-1",
      employee_id: "emp-1",
      status: "Finalized",
      company_snapshot: { legal_name: "Acme Pvt Ltd", company_logo_url: "/uploads/acme.png", cin: "U12345", show_stamp: false },
    });
    expect(slip?.company).toMatchObject({ name: "Acme Pvt Ltd", logoUrl: "/uploads/acme.png", cin: "U12345", showStamp: false });
  });

  it("loads getPayslip from v2 endpoint cleanly, propagates HTTP 404, and supports fallback metadata synthesis via normalizePayrollPayslipData", async () => {
    server.use(
      http.get("*/api/v2/payroll/runs/run-11/employees/emp-7/payslip", () =>
        HttpResponse.json({
          success: true,
          data: {
            id: "ps-11-7",
            period_name: "November 2026",
            status: "Finalized",
            is_finalized: true,
            reference_number: "FIN-202611-11",
            net_pay: 78000,
            employee: {
              employee_code: "OFC-007",
              name: "Vikram Nair",
              department: "Finance",
            },
            earnings: { basic: 45000, hra: 22500, allowances: 22500, gross_earnings: 90000 },
            deductions: { pf: 1800, pt: 200, tds: 10000, total_deductions: 12000 },
            employer_contributions: { pf: 1800, esi: 0, eps: 1250, edli: 500 },
          },
        })
      )
    );

    const slip = await getPayslip("run-11", "emp-7");
    expect(slip.runId).toBe("run-11");
    expect(slip.employeeId).toBe("emp-7");
    expect(slip.isFinalized).toBe(true);
    expect(slip.periodName).toBe("November 2026");
    expect(slip.referenceNumber).toBe("FIN-202611-11");
    expect(slip.employee.id).toBe("OFC-007");
    expect(slip.employee.name).toBe("Vikram Nair");
    expect(slip.earnings.grossEarnings).toBe(90000);
    expect(slip.deductions.pf).toBe(1800);
    expect(slip.deductions.pt).toBe(200);
    expect(slip.deductions.tds).toBe(10000);
    expect(slip.netPay).toBe(78000);
    expect(slip.employerContributions?.pf).toBe(1800);

    // Confirm real 404 propagates instead of being masked silently
    server.use(
      http.get("*/api/v2/payroll/runs/run-11/employees/emp-7/payslip", () =>
        HttpResponse.json({ detail: "Not yet generated" }, { status: 404 })
      )
    );
    await expect(getPayslip("run-11", "emp-7")).rejects.toMatchObject({
      response: { status: 404 },
    });

    // Direct normalizePayrollPayslipData also supports optional synthesis metadata cleanly
    const synthesized = normalizePayrollPayslipData(
      "run-11",
      "emp-7",
      {},
      {
        id: "emp-7",
        employeeId: "emp-7",
        employeeCode: "OFC-007",
        name: "Vikram Nair",
        department: "Finance",
        status: "Finalized",
        grossEarnings: 90000,
        totalDeductions: 12000,
        netPay: 78000,
        earnings: { basic: 45000, hra: 22500, allowances: 22500 },
        deductions: { pf: 1800, pt: 200, tds: 10000 },
        statutory: { employer: { epf: 1800, esi: 0, eps: 1250, edli: 500 } },
      },
      {
        runId: "run-11",
        periodId: "cycle-nov-2026",
        periodName: "November 2026",
        status: "Finalized",
        isFinalized: true,
        summary: null,
        validation: null,
        approval: null,
        finalization: {
          finalizedAt: "2026-11-30T10:00:00Z",
          finalizedByName: "Meera CFO",
          referenceNumber: "FIN-202611-11",
        },
      }
    );
    expect(synthesized.referenceNumber).toBe("FIN-202611-11");
    expect(synthesized.deductions.tds).toBe(10000);
    expect(synthesized.employerContributions?.pf).toBe(1800);
  });

  it("handles getPayslipById, getMyPayslips, and getEmployeePayslipHistory cleanly", async () => {
    server.use(
      http.get("*/api/v1/payroll/payslips/ps-99", () =>
        HttpResponse.json({
          success: true,
          data: {
            id: "ps-99",
            run_id: "run-9",
            employee_id: "emp-9",
            period_name: "September 2026",
            status: "Finalized",
            net_pay: 64000,
            earnings: { basic: 40000, gross_earnings: 70000 },
            deductions: { pf: 1800, tds: 4200, total_deductions: 6000 },
          },
        })
      ),
      http.get("*/api/v2/payroll/my-payslips", () =>
        HttpResponse.json({
          success: true,
          data: {
            items: [
              {
                id: "ps-99",
                run_id: "run-9",
                employee_id: "emp-9",
                period_month: 9,
                period_year: 2026,
                net_pay_paise: 6400000,
                gross_earnings_paise: 7000000,
                total_deductions_paise: 600000,
                status: "Finalized",
                pdf_url: "/files/ps-99.pdf",
              },
            ],
            total: 1,
          },
        })
      ),
      http.get("*/api/v2/payroll/employees/emp-9/payslips", () =>
        HttpResponse.json({
          success: true,
          data: {
            items: [
              {
                run_id: "run-9",
                period_name: "September 2026",
                period_month: 9,
                period_year: 2026,
                net_pay: 64000,
                gross_pay: 70000,
                status: "Paid",
              },
            ],
          },
        })
      )
    );

    const byId = await getPayslipById("ps-99");
    expect(byId.runId).toBe("run-9");
    expect(byId.employeeId).toBe("emp-9");
    expect(byId.netPay).toBe(64000);

    const my = await getMyPayslips({ page: 1, limit: 10 });
    expect(my.items).toHaveLength(1);
    expect(my.items[0].grossEarnings).toBe(70000);
    expect(my.items[0].netPay).toBe(64000);
    expect(my.items[0].hasDocument).toBe(true);
    expect(my.items[0].isFinalized).toBe(true);

    const empHist = await getEmployeePayslipHistory("emp-9");
    expect(empHist.items[0].employeeId).toBe("emp-9");
    expect(empHist.items[0].month).toBe("9");
    expect(empHist.items[0].year).toBe(2026);
    expect(empHist.items[0].grossEarnings).toBe(70000);
  });

  it("renders PayrollPayslipPage from normalized API data without runtime errors", async () => {
    server.use(
      http.get("*/api/v2/payroll/payslips/run-oct-2026/emp-42", () =>
        HttpResponse.json({
          success: true,
          data: {
            id: "ps-oct-42",
            run_id: "run-oct-2026",
            employee_id: "emp-42",
            payslip_number: "OFC-PS-2026-1042",
            period_name: "October 2026",
            financial_year: "2026-2027",
            status: "Finalized",
            is_finalized: true,
            payment_date: "2026-11-01",
            net_pay: 84250,
            employee: {
              employee_code: "EMP-042",
              full_name: "Riya Sharma",
              department: "Product",
              designation: "Product Lead",
            },
            earnings: {
              basic: 50000,
              hra: 25000,
              special_allowance: 25000,
              gross_earnings: 100000,
            },
            deductions: {
              pf: 1800,
              pt: 200,
              tds: 13750,
              total_deductions: 15750,
            },
          },
        })
      )
    );

    render(
      <Provider store={createTestStore()}>
        <PayrollPayslipPage />
      </Provider>
    );

    await waitFor(
      () => {
        expect(screen.getAllByText("Riya Sharma").length).toBeGreaterThanOrEqual(1);
        expect(screen.getByText("EMP-042")).toBeInTheDocument();
        expect(screen.getByText("OFC-PS-2026-1042")).toBeInTheDocument();
        expect(screen.getByText("₹84,250.00")).toBeInTheDocument();
        expect(screen.getAllByText("₹1,00,000.00").length).toBeGreaterThanOrEqual(2);
      },
      { timeout: 5000 }
    );
  });
});
