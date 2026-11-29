import apiInstance from "@/api/apiInstance";
import { extractData, requestWithFallback } from "../utils";
import { normalizePayslipHistoryItem } from "../normalizers";
import type { PayslipHistoryItem } from "../types";

function mapEmployeeHistoryPayload(
  payload: unknown,
  employeeId: string
): { items: PayslipHistoryItem[]; total: number } {
  const data = (payload && typeof payload === "object" ? payload : {}) as Record<string, unknown>;
  const rawItems: unknown[] = Array.isArray(payload)
    ? payload
    : Array.isArray(data.items)
      ? data.items
      : Array.isArray(data.records)
        ? data.records
        : [];

  const items = rawItems.map((entry) => {
    const normalized = normalizePayslipHistoryItem(entry);
    return {
      ...normalized,
      id: normalized.id || `${normalized.runId || ""}_${employeeId}`,
      employeeId: normalized.employeeId || employeeId,
    };
  });

  return {
    items,
    total: typeof data.total === "number" ? data.total : items.length,
  };
}

/**
 * Fetch employee payslip history.
 * GET /api/v2/payroll/employees/{employeeId}/payslips
 */
export async function getEmployeePayslipHistory(
  employeeId: string,
  params?: { page?: number; limit?: number },
): Promise<{ items: PayslipHistoryItem[]; total: number }> {
  const queryParams: Record<string, unknown> = {};
  if (params?.page) queryParams.page = params.page;
  if (params?.limit) queryParams.limit = params.limit;

  return requestWithFallback(
    async () => {
      const res = await apiInstance.get(`/api/v2/payroll/employees/${employeeId}/payslips`, {
        params: queryParams,
        headers: { "Cache-Control": "no-cache" },
        skipCache: true,
      });
      return mapEmployeeHistoryPayload(extractData(res), employeeId);
    },
    async () => {
      const fbRes = await apiInstance.get(`/payroll/employees/${employeeId}/payslips`, {
        params: queryParams,
        headers: { "Cache-Control": "no-cache" },
        skipCache: true,
      });
      return mapEmployeeHistoryPayload(extractData(fbRes), employeeId);
    }
  );
}