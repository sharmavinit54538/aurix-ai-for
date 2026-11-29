import apiInstance from "@/api/apiInstance";
import { PayrollNotFoundError } from "../errors";
import { normalizePayslip } from "../normalizers/normalizePayslip";
import type { PayrollPayslipData } from "../types";
import { extractData } from "../utils";

export async function getPayslip(runId: string, employeeId: string): Promise<PayrollPayslipData> {
  const response = await apiInstance.get(
    `/api/v2/payroll/runs/${runId}/employees/${employeeId}/payslip`,
    { headers: { "Cache-Control": "no-cache" }, skipCache: true },
  );
  const payslip = normalizePayslip(extractData(response));
  if (!payslip) throw new PayrollNotFoundError();
  return { ...payslip, runId: payslip.runId || runId, employeeId: payslip.employeeId || employeeId };
}
