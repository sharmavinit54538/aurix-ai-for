import { api } from "@/api";
import {
  LeaveBalance,
  LeaveBalanceResponse,
  LeaveRequestCreate,
  LeaveRequestResponse,
  LeaveRequest,
  LeaveRequestExtended,
  LeaveEmployee,
  LeaveEmployeeResponse,
  LeaveHistoryResponse,
  LeavePendingResponse,
  LeavePaginationMeta,
  LeaveAllRequestsParams,
  LeaveAllRequestsResponse,
  LeaveReviewRequest,
  LeaveReviewResponse,
  LeaveCancelResponse,
} from "@/features/leaves/types";

function unwrapData<T>(res: unknown): T {
  if (!res || typeof res !== "object" || !("success" in res)) {
    throw new Error("Invalid leave API response");
  }
  const envelope = res as { success: boolean; message?: string; data?: T };
  if (!envelope.success) throw new Error(envelope.message || "Leave API request failed");
  if (envelope.data === undefined || envelope.data === null) {
    throw new Error("Leave API response is missing data");
  }
  return envelope.data;
}

function unwrapPaginated<T>(res: unknown): { items: T[]; meta: LeavePaginationMeta } {
  const items = unwrapData<T[]>(res);
  if (!Array.isArray(items)) throw new Error("Invalid leave list response");
  const envelope = res as { meta?: Partial<LeavePaginationMeta> };
  const meta = envelope.meta ?? {};
  return {
    items,
    meta: {
      total: meta.total ?? items.length,
      page: meta.page ?? 1,
      limit: meta.limit ?? items.length,
      pages: meta.pages ?? (meta.limit ? Math.ceil((meta.total ?? items.length) / meta.limit) : 1),
    },
  };
}

// ─────────────────────────────────────────────────────────────
// My Leave Balances
// ─────────────────────────────────────────────────────────────

/**
 * Get authenticated employee's leave balances.
 * Calls GET /api/v1/leaves/balances
 */
export async function getMyLeaveBalances(): Promise<LeaveBalance[]> {
  const res = await api.get("/leaves/balances", {
    headers: { "x-skip-cache": "true" },
  });
  const data = unwrapData<LeaveBalance[]>(res);
  if (!Array.isArray(data)) throw new Error("Invalid leave balance response");
  return data;
}

// ─────────────────────────────────────────────────────────────
// Apply for Leave
// ─────────────────────────────────────────────────────────────

/**
 * Submit a new leave request.
 * Calls POST /api/v1/leaves/apply
 * Backend calculates total_days, so omit it from payload.
 */
export async function applyLeave(payload: LeaveRequestCreate): Promise<LeaveRequestResponse> {
  const res = await api.post("/leaves/apply", payload);
  return unwrapData<LeaveRequestResponse>(res);
}

// ─────────────────────────────────────────────────────────────
// My Leave History
// ─────────────────────────────────────────────────────────────

/**
 * Get authenticated employee's leave history with pagination.
 * Calls GET /api/v1/leaves/history
 */
export async function getMyLeaveHistory(page = 1, limit = 20): Promise<{ items: LeaveRequest[]; meta: LeavePaginationMeta }> {
  const res = await api.get("/leaves/history", {
    params: { page, limit },
    headers: { "x-skip-cache": "true" },
  });
  return unwrapPaginated<LeaveRequest>(res);
}

// ─────────────────────────────────────────────────────────────
// Pending Approvals (for reviewers)
// ─────────────────────────────────────────────────────────────

/**
 * Get pending leave requests for the authenticated reviewer.
 * Calls GET /api/v1/leaves/pending
 */
export async function getPendingApprovals(): Promise<LeaveRequest[]> {
  const res = await api.get("/leaves/pending", {
    headers: { "x-skip-cache": "true" },
  });
  const data = unwrapData<LeaveRequest[]>(res);
  if (!Array.isArray(data)) throw new Error("Invalid pending leave response");
  return data;
}

// ─────────────────────────────────────────────────────────────
// Company Employees (for HR Admin)
// ─────────────────────────────────────────────────────────────

/**
 * Get company employees for leave balance lookup.
 * Calls GET /api/v1/leaves/employees
 */
export async function getCompanyEmployees(query?: string, page = 1, limit = 50): Promise<{ items: LeaveEmployee[]; meta: LeavePaginationMeta }> {
  const res = await api.get("/leaves/employees", {
    params: { q: query, page, limit },
    headers: { "x-skip-cache": "true" },
  });
  return unwrapPaginated<LeaveEmployee>(res);
}

// ─────────────────────────────────────────────────────────────
// Employee Leave Balances (for HR Admin / Manager)
// ─────────────────────────────────────────────────────────────

/**
 * Get specific employee's leave balances by UUID.
 * Calls GET /api/v1/leaves/balances/{employee_id}
 */
export async function getEmployeeLeaveBalances(employeeId: string): Promise<LeaveBalance[]> {
  const res = await api.get(`/leaves/balances/${employeeId}`, {
    headers: { "x-skip-cache": "true" },
  });
  const data = unwrapData<LeaveBalance[]>(res);
  if (!Array.isArray(data)) throw new Error("Invalid employee leave balance response");
  return data;
}

// ─────────────────────────────────────────────────────────────
// All Leave Requests (for HR Admin)
// ─────────────────────────────────────────────────────────────

/**
 * Get all leave requests with filters and pagination.
 * Calls GET /api/v1/leaves/requests
 * Supported params: page, limit, status, department, employee_id, search, from_date, to_date
 */
export async function getAllLeaveRequests(params: LeaveAllRequestsParams = {}): Promise<{ items: LeaveRequestExtended[]; meta: LeavePaginationMeta }> {
  const searchParams = new URLSearchParams();
  if (params.page) searchParams.set("page", String(params.page));
  if (params.limit) searchParams.set("limit", String(params.limit));
  if (params.status && params.status !== "all") searchParams.set("status", params.status);
  if (params.department) searchParams.set("department", params.department);
  if (params.employee_id) searchParams.set("employee_id", params.employee_id);
  if (params.search) searchParams.set("search", params.search);
  if (params.from_date) searchParams.set("from_date", params.from_date);
  if (params.to_date) searchParams.set("to_date", params.to_date);

  const res = await api.get(`/leaves/requests?${searchParams.toString()}`, {
    headers: { "x-skip-cache": "true" },
  });
  return unwrapPaginated<LeaveRequestExtended>(res);
}

// ─────────────────────────────────────────────────────────────
// Review Leave (Approve/Reject)
// ─────────────────────────────────────────────────────────────

/**
 * Review a leave request (approve or reject).
 * Calls POST /api/v1/leaves/{leave_id}/review
 */
export async function reviewLeave(leaveId: string, payload: LeaveReviewRequest): Promise<LeaveRequestResponse> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(leaveId)) {
    throw new Error("Invalid leave request ID");
  }
  const rejectionReason = payload.rejection_reason?.trim();
  if (payload.status === "REJECTED" && (!rejectionReason || rejectionReason.length < 3)) {
    throw new Error("Rejection reason must be at least 3 characters.");
  }
  const body: LeaveReviewRequest = payload.status === "APPROVED"
    ? { status: "APPROVED" }
    : { status: "REJECTED", rejection_reason: rejectionReason };
  const res = await api.post(`/leaves/${leaveId}/review`, body);
  return unwrapData<LeaveRequestResponse>(res);
}

/**
 * Approve a leave request.
 */
export async function approveLeave(leaveId: string): Promise<LeaveRequestResponse> {
  return reviewLeave(leaveId, { status: "APPROVED" });
}

/**
 * Reject a leave request.
 */
export async function rejectLeave(leaveId: string, rejectionReason: string): Promise<LeaveRequestResponse> {
  return reviewLeave(leaveId, { status: "REJECTED", rejection_reason: rejectionReason });
}

// ─────────────────────────────────────────────────────────────
// Cancel Leave
// ─────────────────────────────────────────────────────────────

/**
 * Cancel a leave request.
 * Calls POST /api/v1/leaves/{leave_id}/cancel
 */
export async function cancelLeave(leaveId: string): Promise<void> {
  const res = await api.post(`/leaves/${leaveId}/cancel`);
  unwrapData<LeaveRequestResponse>(res);
}

// ─────────────────────────────────────────────────────────────
// Export
// ─────────────────────────────────────────────────────────────

export const leavesApi = {
  getMyLeaveBalances,
  applyLeave,
  getMyLeaveHistory,
  getPendingApprovals,
  getCompanyEmployees,
  getEmployeeLeaveBalances,
  getAllLeaveRequests,
  reviewLeave,
  approveLeave,
  rejectLeave,
  cancelLeave,
};

export type { LeaveBalance, LeaveRequest, LeaveRequestCreate, LeaveRequestExtended, LeaveEmployee, LeaveAllRequestsParams } from "@/features/leaves/types";

export default leavesApi;
