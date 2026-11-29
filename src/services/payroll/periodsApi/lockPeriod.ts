import apiInstance from "@/api/apiInstance";
import { extractData } from "../utils";
import { generateIdempotencyKey } from "@/features/payroll/utils/idempotency";

/**
 * Lock pay cycle — freeze computed figures.
 * POST /api/v2/payroll/cycles/{id}/lock
 */
export async function lockPeriod(id: string, reason?: string): Promise<{ success: boolean; message?: string }> {
  const body = { reason: reason || null };
  const headers = {
    "Idempotency-Key": generateIdempotencyKey(),
    "Cache-Control": "no-cache",
  };
  const res = await apiInstance.post(`/api/v2/payroll/cycles/${id}/lock`, body, { headers });
  return extractData<{ success: boolean; message?: string }>(res);
}
