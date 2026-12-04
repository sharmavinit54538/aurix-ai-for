import apiInstance from "@/api/apiInstance";
import type {
  Shift,
  ShiftCreatePayload,
  ShiftUpdatePayload,
  ShiftOption,
  ShiftAssignPayload,
  ShiftAssignResult,
  ShiftChangeRequest,
  ShiftChangeRequestPayload,
  ShiftListResponse,
  ShiftEmployeesResponse,
  MyScheduleData,
  ListChangeRequestsParams,
  ApproveChangeRequestPayload,
  RejectChangeRequestPayload,
} from "./types";
import {
  mapShift,
  mapShiftList,
  mapShiftOption,
  mapShiftAssignResult,
  mapShiftChangeRequest,
  mapMySchedule,
  mapShiftEmployees,
} from "./shiftsMappers";

type RichError = Error & {
  status?: number;
  code?: string;
  response?: unknown;
  detail?: unknown;
};

function rethrowShiftApiError(err: unknown): never {
  const axiosErr = err as {
    response?: {
      status?: number;
      data?: {
        message?: string;
        detail?: string | { message?: string; code?: string };
        code?: string;
        errors?: Array<{ msg?: string; message?: string }>;
      };
    };
    message?: string;
  };
  const status = axiosErr?.response?.status;
  const data = axiosErr?.response?.data;
  const detailObj = typeof data?.detail === "object" && data?.detail ? data.detail : null;
  const code = detailObj?.code ?? data?.code;
  const detailStr =
    typeof data?.detail === "string"
      ? data.detail
      : detailObj?.message ??
        data?.message ??
        (Array.isArray(data?.errors) ? data.errors.map((e) => e.msg || e.message).filter(Boolean).join("; ") : undefined);

  let message = detailStr || axiosErr?.message || "Shift operation failed";
  if (status === 409 && !detailStr) {
    message = "Conflict: shift schedule overlaps or has active assignments.";
  } else if (status === 403 && !detailStr) {
    message = "You do not have permission to perform this shift action.";
  }

  const richError = new Error(message) as RichError;
  richError.status = status;
  richError.code = code;
  richError.response = axiosErr?.response;
  richError.detail = data?.detail;
  throw richError;
}

function unwrapData<T>(res: any): T {
  const payload = res.data?.data ?? res.data;
  if (payload && typeof payload === "object" && "success" in payload) {
    if (payload.success === false) {
      throw new Error(payload.message || "API request failed");
    }
    if ("data" in payload && payload.data !== undefined) {
      return payload.data as T;
    }
  }
  return payload as T;
}

export const getShifts = async (
  params?: Record<string, unknown>,
): Promise<ShiftListResponse> => {
  try {
    const res = await apiInstance.get("/api/v1/attendance/shifts", { params });
    const raw = unwrapData<Record<string, unknown>>(res);
    if (Array.isArray(raw)) {
      return mapShiftList({ items: raw, total: raw.length, page: 1, limit: Math.max(1, raw.length) });
    }
    return mapShiftList(raw);
  } catch (err) {
    rethrowShiftApiError(err);
  }
};

export const getShiftById = async (id: string): Promise<Shift> => {
  try {
    const res = await apiInstance.get(`/api/v1/attendance/shifts/${id}`);
    return mapShift(unwrapData<unknown>(res));
  } catch (err) {
    rethrowShiftApiError(err);
  }
};

export const getShiftOptions = async (): Promise<ShiftOption[]> => {
  try {
    const res = await apiInstance.get("/api/v1/attendance/shifts/options");
    const data = unwrapData<{ options?: unknown[]; items?: unknown[] } | unknown[]>(res);
    const list = Array.isArray(data)
      ? data
      : Array.isArray(data?.options)
        ? data.options
        : Array.isArray(data?.items)
          ? data.items
          : [];
    return list.map(mapShiftOption);
  } catch (err) {
    rethrowShiftApiError(err);
  }
};

export const getEmployeeShiftOptions = async (): Promise<ShiftOption[]> => {
  try {
    const res = await apiInstance.get("/api/v1/attendance/shifts/active-options");
    const data = unwrapData<{ options?: unknown[]; items?: unknown[] } | unknown[]>(res);
    const list = Array.isArray(data)
      ? data
      : Array.isArray(data?.options)
        ? data.options
        : Array.isArray(data?.items)
          ? data.items
          : [];
    return list.map(mapShiftOption);
  } catch (err) {
    rethrowShiftApiError(err);
  }
};

export const createShift = async (
  data: ShiftCreatePayload,
): Promise<Shift> => {
  try {
    const res = await apiInstance.post("/api/v1/attendance/shifts", data);
    return mapShift(unwrapData<unknown>(res));
  } catch (err) {
    rethrowShiftApiError(err);
  }
};

export const updateShift = async (
  id: string,
  data: ShiftUpdatePayload,
): Promise<Shift> => {
  try {
    const res = await apiInstance.put(`/api/v1/attendance/shifts/${id}`, data);
    return mapShift(unwrapData<unknown>(res));
  } catch (err) {
    rethrowShiftApiError(err);
  }
};

export const deleteShift = async (
  id: string,
  reassignTo?: string,
): Promise<{ success: boolean; reassigned?: boolean }> => {
  try {
    const res = await apiInstance.delete(`/api/v1/attendance/shifts/${id}`, {
      data: reassignTo ? { reassign_to: reassignTo } : undefined,
    });
    return unwrapData<{ success: boolean; reassigned?: boolean }>(res);
  } catch (err) {
    rethrowShiftApiError(err);
  }
};

export const assignShift = async (
  shiftId: string,
  payload: ShiftAssignPayload,
): Promise<ShiftAssignResult> => {
  try {
    const res = await apiInstance.post(`/api/v1/attendance/shifts/${shiftId}/assign`, payload);
    return mapShiftAssignResult(unwrapData<unknown>(res));
  } catch (err) {
    rethrowShiftApiError(err);
  }
};

export const getShiftEmployees = async (
  shiftId: string,
  params?: Record<string, unknown>,
): Promise<ShiftEmployeesResponse> => {
  try {
    const res = await apiInstance.get(`/api/v1/attendance/shifts/${shiftId}/employees`, { params });
    return mapShiftEmployees(unwrapData<unknown>(res));
  } catch (err) {
    rethrowShiftApiError(err);
  }
};

export const getMySchedule = async (
  params?: Record<string, unknown>,
): Promise<MyScheduleData> => {
  try {
    const res = await apiInstance.get("/api/v1/attendance/shifts/me/schedule", { params });
    return mapMySchedule(unwrapData<unknown>(res));
  } catch (err) {
    rethrowShiftApiError(err);
  }
};

export const getMyChangeRequests = async (): Promise<ShiftChangeRequest[]> => {
  try {
    const res = await apiInstance.get("/api/v1/attendance/shifts/change-requests/my");
    const data = unwrapData<{ items?: unknown[] } | unknown[]>(res);
    const items = Array.isArray(data) ? data : data?.items ?? [];
    return items.map(mapShiftChangeRequest);
  } catch (err) {
    rethrowShiftApiError(err);
  }
};

export const createChangeRequest = async (
  payload: ShiftChangeRequestPayload,
): Promise<ShiftChangeRequest> => {
  try {
    const res = await apiInstance.post("/api/v1/attendance/shifts/change-requests", {
      requested_shift_id: payload.requested_shift_id,
      start_date: payload.effective_date,
      effective_date: payload.effective_date,
      reason: payload.reason,
    });
    return mapShiftChangeRequest(unwrapData<unknown>(res));
  } catch (err) {
    rethrowShiftApiError(err);
  }
};

export const listChangeRequests = async (
  params?: ListChangeRequestsParams,
): Promise<{ items: ShiftChangeRequest[]; total: number; page: number; limit: number }> => {
  try {
    const res = await apiInstance.get("/api/v1/attendance/shifts/change-requests", { params });
    const raw = unwrapData<{ items?: unknown[]; total?: number; page?: number; limit?: number }>(res);
    const items = Array.isArray(raw?.items) ? raw.items.map(mapShiftChangeRequest) : [];
    return {
      items,
      total: Number(raw?.total ?? items.length),
      page: Number(raw?.page ?? 1),
      limit: Number(raw?.limit ?? Math.max(1, items.length)),
    };
  } catch (err) {
    rethrowShiftApiError(err);
  }
};

export const approveChangeRequest = async (
  id: string,
  payload?: ApproveChangeRequestPayload,
): Promise<ShiftChangeRequest> => {
  try {
    const note = payload?.note ?? payload?.reviewNote;
    const res = await apiInstance.post(
      `/api/v1/attendance/shifts/change-requests/${id}/approve`,
      note ? { note } : undefined,
    );
    return mapShiftChangeRequest(unwrapData<unknown>(res));
  } catch (err) {
    rethrowShiftApiError(err);
  }
};

export const rejectChangeRequest = async (
  id: string,
  payload: RejectChangeRequestPayload,
): Promise<ShiftChangeRequest> => {
  try {
    const note = payload.note ?? payload.reviewNote ?? "";
    const res = await apiInstance.post(`/api/v1/attendance/shifts/change-requests/${id}/reject`, { note });
    return mapShiftChangeRequest(unwrapData<unknown>(res));
  } catch (err) {
    rethrowShiftApiError(err);
  }
};

export const cancelChangeRequest = async (
  id: string,
): Promise<ShiftChangeRequest> => {
  try {
    const res = await apiInstance.post(`/api/v1/attendance/shifts/change-requests/${id}/cancel`, {});
    return mapShiftChangeRequest(unwrapData<unknown>(res));
  } catch (err) {
    rethrowShiftApiError(err);
  }
};

export const shiftsApi = {
  getShifts,
  getShiftById,
  getShiftOptions,
  getEmployeeShiftOptions,
  createShift,
  updateShift,
  deleteShift,
  assignShift,
  getShiftEmployees,
  getMySchedule,
  getMyChangeRequests,
  createChangeRequest,
  listChangeRequests,
  approveChangeRequest,
  rejectChangeRequest,
  cancelChangeRequest,
};

export default shiftsApi;
