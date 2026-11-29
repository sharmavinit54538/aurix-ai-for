import { describe, expect, it } from "vitest";
import { http, HttpResponse } from "msw";
import { server } from "@/test/setup";
import { payrollApi } from "@/services/payrollApi";
import { runPayroll as runPayrollModular } from "@/services/payroll/runsApi";
import { createPeriod } from "@/services/payroll/periodsApi/createPeriod";
import { lockPeriod } from "@/services/payroll/periodsApi/lockPeriod";
import { fnfApi } from "../api/fnfApi";

describe("canonical payroll write routes", () => {
  it("sends the backend periodId schema and idempotency key for both run services", async () => {
    const bodies: unknown[] = [];
    server.use(http.post("*/api/v2/payroll/runs", async ({ request }) => {
      expect(request.headers.get("Idempotency-Key")).toBeTruthy();
      bodies.push(await request.json());
      return HttpResponse.json({ success: true, data: { runId: "run-1", status: "queued" } }, { status: 201 });
    }));
    await payrollApi.runPayroll("period-1", { processImmediately: false });
    await runPayrollModular("period-1");
    expect(bodies).toEqual([{ periodId: "period-1" }, { periodId: "period-1" }]);
  });

  it("creates and locks a v2 cycle without trying legacy routes", async () => {
    server.use(
      http.post("*/api/v2/payroll/cycles", async ({ request }) => {
        expect(request.headers.get("Idempotency-Key")).toBeTruthy();
        const body = await request.json() as Record<string, unknown>;
        expect(body).toMatchObject({ name: "November", periodMonth: 11, periodYear: 2026 });
        expect(body).not.toHaveProperty("company_id");
        return HttpResponse.json({ success: true, data: { id: "cycle-1", name: "November", status: "open", startDate: "2026-11-01", endDate: "2026-11-30" } });
      }),
      http.post("*/api/v2/payroll/cycles/:id/lock", ({ request }) => {
        expect(request.headers.get("Idempotency-Key")).toBeTruthy();
        return HttpResponse.json({ success: true, data: { success: true } });
      }),
    );
    await createPeriod({ name: "November", startDate: "2026-11-01", endDate: "2026-11-30", payDate: "2026-12-01" });
    await lockPeriod("cycle-1", "Ready");
  });

  it("settles finalized FnF using an idempotency key", async () => {
    server.use(http.post("*/api/v2/payroll/full-and-final/:id/settle", ({ request }) => {
      expect(request.headers.get("Idempotency-Key")).toBeTruthy();
      return HttpResponse.json({ success: true, data: { id: "fnf-1", status: "settled" } });
    }));
    expect((await fnfApi.settleFnf("fnf-1")).status).toBe("settled");
  });
});
