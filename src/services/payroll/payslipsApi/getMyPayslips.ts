import apiInstance from "@/api/apiInstance";
import { extractData, requestWithFallback } from "../utils";
import { normalizePayslipHistoryItem } from "../normalizers";
import type { PayslipHistoryItem } from "../types";

function mapMyPayslipsPayload(payload: unknown): { items: PayslipHistoryItem[]; total: number } {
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
      id: normalized.id || `${normalized.runId || ""}_me`,
    };
  });

  return {
    items,
    total: typeof data.total === "number" ? data.total : items.length,
  };
}

/**
 * Fetch current user's payslips for self-service portal.
 * GET /api/v2/payroll/my-payslips
 */
export async function getMyPayslips(
  params?: { page?: number; limit?: number },
): Promise<{ items: PayslipHistoryItem[]; total: number }> {
  const queryParams: Record<string, unknown> = {};
  if (params?.page) queryParams.page = params.page;
  if (params?.limit) queryParams.limit = params.limit;

  return requestWithFallback(
    async () => {
      const res = await apiInstance.get("/api/v2/payroll/my-payslips", {
        params: queryParams,
        headers: { "Cache-Control": "no-cache" },
        skipCache: true,
      });
      return mapMyPayslipsPayload(extractData(res));
    },
    async () => {
      const fbRes = await apiInstance.get("/payroll/my-payslips", {
        params: queryParams,
        headers: { "Cache-Control": "no-cache" },
        skipCache: true,
      });
      return mapMyPayslipsPayload(extractData(fbRes));
    }
  );
}