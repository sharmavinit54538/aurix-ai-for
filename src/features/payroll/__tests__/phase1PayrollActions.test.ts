import { describe, expect, it } from "vitest";
import { http, HttpResponse } from "msw";
import { server } from "@/test/setup";
import { compensationApi } from "../api/compensationApi";
import { payrollApi } from "@/services/payrollApi";

const component = {
  id: "component-1",
  code: "HRA",
  name: "House Rent Allowance",
  type: "earning",
  taxable: true,
  statutory: false,
  calculation_method: "formula",
  formula_expr: "basic * 0.4",
  effective_date: "2026-04-01",
  is_active: true,
};

describe("Phase 1 payroll action contracts", () => {
  it("updates and deactivates pay components using the backend paths and payload fields", async () => {
    let updateBody: Record<string, unknown> | null = null;
    let updateKey: string | null = null;
    let deleteKey: string | null = null;

    server.use(
      http.put("*/api/v2/payroll/pay-components/:id", async ({ request, params }) => {
        expect(params.id).toBe("component-1");
        updateBody = await request.json() as Record<string, unknown>;
        updateKey = request.headers.get("Idempotency-Key");
        return HttpResponse.json({ success: true, data: component });
      }),
      http.delete("*/api/v2/payroll/pay-components/:id", ({ request, params }) => {
        expect(params.id).toBe("component-1");
        deleteKey = request.headers.get("Idempotency-Key");
        return HttpResponse.json({ success: true, data: { id: params.id, is_active: false } });
      })
    );

    const updated = await compensationApi.updatePayComponent("component-1", {
      name: "House Rent Allowance",
      calculation_method: "formula",
      formula_expr: "basic * 0.4",
    });
    await compensationApi.deletePayComponent("component-1");

    expect(updateBody).toEqual({
      name: "House Rent Allowance",
      calculation_method: "formula",
      formula_expr: "basic * 0.4",
    });
    expect(updated.formulaDescription).toBe("basic * 0.4");
    expect(updateKey).toBeTruthy();
    expect(deleteKey).toBeTruthy();
  });

  it("evaluates formulas and seeds defaults through their dedicated routes", async () => {
    let formulaBody: Record<string, unknown> | null = null;
    let seedBody: unknown;
    let seedKey: string | null = null;

    server.use(
      http.post("*/api/v2/payroll/pay-components/evaluate-formula", async ({ request }) => {
        formulaBody = await request.json() as Record<string, unknown>;
        return HttpResponse.json({
          success: true,
          data: { formula: "basic * 0.4", computed_value: 20000, context: { basic: 50000 } },
        });
      }),
      http.post("*/api/v2/payroll/pay-components/seed-defaults", async ({ request }) => {
        seedBody = await request.json();
        seedKey = request.headers.get("Idempotency-Key");
        return HttpResponse.json({ success: true, data: [component] });
      })
    );

    const result = await compensationApi.evaluatePayComponentFormula({ formula: "basic * 0.4" });
    const seeded = await compensationApi.seedDefaultPayComponents();

    expect(formulaBody).toEqual({ formula: "basic * 0.4" });
    expect(result.computed_value).toBe(20000);
    expect(seedBody).toEqual({});
    expect(seedKey).toBeTruthy();
    expect(seeded).toHaveLength(1);
    expect(seeded[0].code).toBe("HRA");
  });

  it("sends idempotent lifecycle mutations with the run API request shapes", async () => {
    const calls: Array<{ path: string; body: unknown; key: string | null }> = [];
    const record = (path: string) => async ({ request }: { request: Request }) => {
      calls.push({ path, body: await request.json().catch(() => null), key: request.headers.get("Idempotency-Key") });
      return HttpResponse.json({ success: true, data: { status: "UPDATED" } });
    };

    server.use(
      http.post("*/api/v2/payroll/runs/:runId/submit-for-approval", record("submit")),
      http.post("*/api/v2/payroll/runs/:runId/send-back", record("send-back")),
      http.post("*/api/v2/payroll/runs/:runId/lock", record("lock")),
      http.post("*/api/v2/payroll/runs/:runId/mark-paid", record("mark-paid"))
    );

    await payrollApi.submitPayrollForApproval("run-1");
    await payrollApi.sendBackPayroll("run-1", { reason: "Correct overtime", comments: "Review hours" });
    await payrollApi.lockPayrollRun("run-1", { notes: "Approved payroll", lock: true });
    await payrollApi.markPayrollRunPaid("run-1");

    expect(calls.map(({ path }) => path)).toEqual(["submit", "send-back", "lock", "mark-paid"]);
    expect(calls.map(({ body }) => body)).toEqual([
      {},
      { reason: "Correct overtime", comments: "Review hours" },
      { notes: "Approved payroll", lock: true },
      {},
    ]);
    expect(calls.every(({ key }) => Boolean(key))).toBe(true);
  });
});
