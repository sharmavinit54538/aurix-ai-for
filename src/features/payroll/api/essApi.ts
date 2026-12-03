/**
 * Employee Self-Service (ESS) Payroll API Service.
 * Ensures strict security: employees can only fetch their own payroll, payslips, and tax declarations.
 */

import apiInstance from "@/api/apiInstance";
import { getDownloadFilename, parseContentType } from "@/services/payroll/utils";
import type { EmployeeSelfServiceData, ProvisionSlipRecord } from "../types/ess";
import { formatPaiseToINR } from "../utils/money";

export interface MyPayslipItem {
  id: string;
  runId: string;
  periodName: string;
  payDate?: string | null;
  grossAmountFormatted: string;
  netPayFormatted: string;
  status: string;
  downloadUrl?: string;
}

interface RawMyPayslipItem {
  id: string;
  run_id: string;
  period_month: number;
  period_year: number;
  payment_date?: string | null;
  gross_earnings: number;
  total_deductions: number;
  net_pay: number;
  status: string;
}

interface LegacyMyPayslipItem {
  id: string;
  runId: string;
  periodName: string;
  payDate?: string | null;
  grossAmountFormatted: string;
  netPayFormatted: string;
  status: string;
  downloadUrl?: string;
}

function isLegacyPayslip(item: RawMyPayslipItem | LegacyMyPayslipItem): item is LegacyMyPayslipItem {
  return "periodName" in item && "grossAmountFormatted" in item;
}

function normalizeMyPayslip(raw: RawMyPayslipItem | LegacyMyPayslipItem): MyPayslipItem {
  if (isLegacyPayslip(raw)) {
    return raw;
  }
  const periodName = `${raw.period_month}/${raw.period_year}`;
  return {
    id: raw.id,
    runId: raw.run_id,
    periodName,
    payDate: raw.payment_date ?? null,
    grossAmountFormatted: formatPaiseToINR(raw.gross_earnings),
    netPayFormatted: formatPaiseToINR(raw.net_pay),
    status: raw.status,
  };
}

interface RawProvisionSlip {
  id: string;
  slip_number: string;
  period_month: number;
  period_year: number;
  gross_earnings_paise: number;
  net_pay_paise: number;
  created_at: string;
}

interface LegacyProvisionSlip {
  provisionId: string;
  runId: string;
  periodName: string;
  generatedAt: string;
  provisionalGrossFormatted: string;
  provisionalNetFormatted: string;
  status: string;
}

function isLegacyProvisionSlip(item: RawProvisionSlip | LegacyProvisionSlip): item is LegacyProvisionSlip {
  return "provisionalGrossFormatted" in item;
}

function normalizeProvisionSlip(raw: RawProvisionSlip | LegacyProvisionSlip): ProvisionSlipRecord {
  if (isLegacyProvisionSlip(raw)) {
    return raw;
  }
  const periodName = `${raw.period_month}/${raw.period_year}`;
  return {
    provisionId: raw.id,
    runId: raw.slip_number,
    periodName,
    generatedAt: raw.created_at,
    provisionalGrossFormatted: formatPaiseToINR(raw.gross_earnings_paise),
    provisionalNetFormatted: formatPaiseToINR(raw.net_pay_paise),
    status: "provisional",
  };
}

export const essApi = {
  /**
   * Fetch current user's personal payroll summary (strict self-access).
   */
  async getMyPayrollDashboard(): Promise<EmployeeSelfServiceData> {
    const res = await apiInstance.get<{
      success: boolean;
      data: EmployeeSelfServiceData;
    }>("/api/v2/payroll/employee/dashboard", {
      headers: { "Cache-Control": "no-store" },
    });
    return res.data.data;
  },

  /**
   * List personal payslip history for current employee.
   * Normalizes snake_case backend response to camelCase frontend shape.
   * Also handles legacy pre-formatted responses for backward compatibility.
   */
  async getMyPayslips(params?: {
    page?: number;
    limit?: number;
  }): Promise<{ items: MyPayslipItem[]; total: number }> {
    const res = await apiInstance.get<{
      success: boolean;
      data: { items: (RawMyPayslipItem | LegacyMyPayslipItem)[]; total: number };
    }>("/api/v2/payroll/my-payslips", {
      params,
      headers: { "Cache-Control": "no-store" },
    });
    const rawItems = res.data.data?.items || [];
    return {
      items: rawItems.map(normalizeMyPayslip),
      total: res.data.data?.total ?? rawItems.length,
    };
  },

  /**
   * Fetch personal provisional payslips (if supported by backend).
   * Normalizes snake_case/paise backend response to formatted frontend shape.
   * Also handles legacy pre-formatted responses for backward compatibility.
   */
  async getMyProvisionSlips(): Promise<ProvisionSlipRecord[]> {
    const res = await apiInstance.get<{
      success: boolean;
      data: (RawProvisionSlip | LegacyProvisionSlip)[];
    }>("/api/v2/payroll/employee/provision-slips", {
      headers: { "Cache-Control": "no-store" },
    });
    const rawItems = res.data.data || [];
    return rawItems.map(normalizeProvisionSlip);
  },

  /**
   * Download own payslip PDF.
   */
  async downloadMyPayslip(runId: string): Promise<{ blob: Blob; filename: string; mimeType: string }> {
    const res = await apiInstance.get(
      `/api/v2/payroll/my-payslips/${runId}/download`,
      {
        responseType: "blob",
        headers: { "Cache-Control": "no-store" },
      }
    );
    const contentDisposition = res.headers["content-disposition"];
    const contentType = res.headers["content-type"];
    const filename = getDownloadFilename(contentDisposition, contentType, `payslip-${runId}`);
    const mimeType = parseContentType(contentType)?.mimeType || "application/octet-stream";
    return { blob: res.data as Blob, filename, mimeType };
  },
};
