import { api } from "@/api";
import apiInstance from "@/api/apiInstance";
import { z } from "zod";
import type {
  RosterEntryRecord,
  RosterCreatePayload,
  RosterUpdatePayload,
  RosterListResponse,
  RosterPlanCreatePayload,
  RosterPlanRecord,
  ShiftViolationsResponse,
} from "./types";

function normalizeTimeHHmm(val: unknown): unknown {
  if (typeof val !== "string") return val;
  const trimmed = val.trim();
  const match = trimmed.match(/^(\d{2}:\d{2})(?::\d{2})?$/);
  return match ? match[1] : trimmed;
}

function normalizeRosterItemRaw(item: unknown): Record<string, unknown> {
  const raw = (item && typeof item === "object" ? { ...(item as Record<string, unknown>) } : {});
  const start = raw.start_time ?? raw.startTime;
  const end = raw.end_time ?? raw.endTime;
  return {
    id: String(raw.id ?? ""),
    employee_id: String(raw.employee_id ?? raw.employeeId ?? ""),
    employee_name: String(raw.employee_name ?? raw.employeeName ?? ""),
    department: String(raw.department ?? "General"),
    designation: String(raw.designation ?? "Staff"),
    date: String(raw.date ?? "").slice(0, 10),
    shift: String(raw.shift ?? ""),
    shift_id: raw.shift_id ?? raw.shiftId ?? undefined,
    start_time: String(normalizeTimeHHmm(start) || "00:00"),
    end_time: String(normalizeTimeHHmm(end) || "00:00"),
    working_hours: raw.working_hours ?? raw.workingHours ?? null,
    break_time: String(raw.break_time ?? raw.breakTime ?? "—"),
    location: String(raw.location ?? "—"),
    manager: String(raw.manager ?? "—"),
    status: (raw.status as string) || "Pending",
    is_overnight: Boolean(raw.is_overnight ?? raw.isOvernight ?? false),
    notes: typeof raw.notes === "string" ? raw.notes : undefined,
    created_at: typeof raw.created_at === "string" ? raw.created_at : undefined,
    updated_at: typeof raw.updated_at === "string" ? raw.updated_at : undefined,
  };
}

const rosterEntrySchema = z.object({
  id: z.string().min(1),
  employee_id: z.string().min(1),
  employee_name: z.string(),
  department: z.string(),
  designation: z.string(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  shift: z.string().min(1),
  shift_id: z.string().optional(),
  start_time: z.string(),
  end_time: z.string(),
  working_hours: z.number().nullable(),
  break_time: z.string(),
  location: z.string(),
  manager: z.string(),
  status: z.enum(["Approved", "Pending", "Rejected"]),
  is_overnight: z.boolean().optional(),
  notes: z.string().optional(),
  created_at: z.string().optional(),
  updated_at: z.string().optional(),
});

const rosterListResponseSchema = z.object({
  items: z.array(rosterEntrySchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  limit: z.number().int().positive(),
});

function rethrowRosterError(err: unknown, action: string): never {
  const anyErr = err as {
    status?: number;
    data?: { detail?: unknown; message?: string; code?: string };
    response?: { status?: number; data?: { detail?: unknown; message?: string; code?: string } };
    message?: string;
  };
  const status = anyErr?.status ?? anyErr?.response?.status;
  const payload = anyErr?.data ?? anyErr?.response?.data;
  const detail =
    typeof payload?.detail === "string"
      ? payload.detail
      : (payload?.detail as { message?: string } | undefined)?.message ?? payload?.message;

  let msg = detail || anyErr?.message || `Failed to ${action}`;
  if (status === 409 && !detail) {
    msg = "Schedule conflict: employee already has a conflicting shift for this date.";
  } else if ((status === 404 || status === 405 || status === 501) && action.includes("plan")) {
    msg = "Roster plan creation endpoint is not supported by this backend version.";
  } else if (status === 403 && !detail) {
    msg = "You do not have permission to perform this roster action.";
  }

  const out = new Error(msg) as Error & { status?: number; code?: string };
  out.status = status;
  out.code = payload?.code ?? (status === 404 || status === 405 || status === 501 ? "ENDPOINT_UNAVAILABLE" : undefined);
  throw out;
}

function logParseError(context: string, payload: unknown, error: z.ZodError): never {
  if (process.env.NODE_ENV !== "production") {
    console.error(`[rostersApi] ${context} - Contract validation failed:`, {
      payload,
      errors: error.flatten(),
    });
  }
  throw new Error(
    `API contract violation in ${context}: ${error.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join("; ")}`
  );
}

function mapRosterEntry(item: unknown): RosterEntryRecord {
  const norm = normalizeRosterItemRaw(item);
  const start = String(norm.start_time || "");
  const end = String(norm.end_time || "");
  let derivedOvernight = Boolean(norm.is_overnight);
  if (!derivedOvernight && /^\d{2}:\d{2}$/.test(start) && /^\d{2}:\d{2}$/.test(end)) {
    const [sh, sm] = start.split(":").map(Number);
    const [eh, em] = end.split(":").map(Number);
    if (eh * 60 + em < sh * 60 + sm) derivedOvernight = true;
  }

  return {
    id: String(norm.id),
    employeeId: String(norm.employee_id),
    employeeName: String(norm.employee_name || ""),
    department: String(norm.department || "General"),
    designation: String(norm.designation || "Staff"),
    date: String(norm.date),
    shift: String(norm.shift),
    shiftId: norm.shift_id ? String(norm.shift_id) : undefined,
    startTime: start,
    endTime: end,
    workingHours: typeof norm.working_hours === "number" ? norm.working_hours : null,
    breakTime: String(norm.break_time || "—"),
    location: String(norm.location || "—"),
    manager: String(norm.manager || "—"),
    status: (norm.status as "Approved" | "Pending" | "Rejected") || "Pending",
    isOvernight: derivedOvernight,
    notes: norm.notes ? String(norm.notes) : undefined,
    createdAt: norm.created_at ? String(norm.created_at) : undefined,
    updatedAt: norm.updated_at ? String(norm.updated_at) : undefined,
    employee_id: String(norm.employee_id),
    employee_name: String(norm.employee_name || ""),
    shift_id: norm.shift_id ? String(norm.shift_id) : undefined,
    start_time: start,
    end_time: end,
    working_hours: typeof norm.working_hours === "number" ? norm.working_hours : null,
    break_time: String(norm.break_time || "—"),
  };
}

function mapRosterList(data: unknown): RosterListResponse {
  const container =
    data && typeof data === "object" && "data" in (data as Record<string, unknown>) && !("items" in (data as Record<string, unknown>))
      ? (data as { data: unknown }).data
      : data;

  const rawArray = Array.isArray(container)
    ? container
    : Array.isArray((container as { items?: unknown[] })?.items)
      ? (container as { items: unknown[] }).items
      : [];

  const normalizedPayload = {
    items: rawArray.map(normalizeRosterItemRaw),
    total: Number((container as { total?: number })?.total ?? rawArray.length),
    page: Math.max(1, Number((container as { page?: number })?.page ?? 1)),
    limit: Math.max(1, Number((container as { limit?: number })?.limit ?? Math.max(1, rawArray.length))),
  };

  const result = rosterListResponseSchema.safeParse(normalizedPayload);
  if (!result.success) {
    logParseError("mapRosterList", data, result.error);
  }
  return {
    items: result.data.items.map(mapRosterEntry),
    total: result.data.total,
    page: result.data.page,
    limit: result.data.limit,
  };
}

function toSnakeCase(obj: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value === undefined) continue;
    const snakeKey = key.replace(/([A-Z])/g, "_$1").toLowerCase();
    result[snakeKey] = value;
  }
  return result;
}

// ─────────────────────────────────────────────────────────────
// 4. Rosters Management (/api/v1/attendance/rosters & /api/v2/shifts/plans)
// ─────────────────────────────────────────────────────────────

export interface RosterQueryParams {
  date_from?: string;
  date_to?: string;
  department?: string;
  employee_id?: string;
  location?: string;
  shift?: string;
  status?: string;
  search?: string;
  page?: number;
  limit?: number;
}

export async function getRostersPaginated(
  params?: RosterQueryParams
): Promise<RosterListResponse> {
  try {
    const query = new URLSearchParams();
    if (params?.date_from) query.set("date_from", params.date_from);
    if (params?.date_to) query.set("date_to", params.date_to);
    if (params?.department && params.department !== "all") query.set("department", params.department);
    if (params?.employee_id) query.set("employee_id", params.employee_id);
    if (params?.location && params.location !== "all") query.set("location", params.location);
    if (params?.shift && params.shift !== "all") query.set("shift", params.shift);
    if (params?.status && params.status !== "all") query.set("status", params.status);
    if (params?.search) query.set("search", params.search);
    if (params?.page) query.set("page", String(params.page));
    if (params?.limit) query.set("limit", String(params.limit));
    const qs = query.toString();

    const res = await api.get(`attendance/rosters${qs ? `?${qs}` : ""}`);
    return mapRosterList(res);
  } catch (err) {
    rethrowRosterError(err, "fetch rosters");
  }
}

export async function getRosters(params?: RosterQueryParams): Promise<RosterEntryRecord[]> {
  const res = await getRostersPaginated(params);
  return res.items;
}

export async function createRoster(data: RosterCreatePayload): Promise<RosterEntryRecord> {
  try {
    const body = toSnakeCase({
      employee_id: data.employeeId ?? data.employee_id,
      date: data.date,
      shift: data.shift,
      shift_id: data.shiftId ?? data.shift_id,
      start_time: data.startTime ?? data.start_time,
      end_time: data.endTime ?? data.end_time,
      working_hours: data.workingHours ?? data.working_hours,
      break_time: data.breakTime ?? data.break_time,
      location: data.location,
      status: data.status,
      recurring: data.recurring,
      notes: data.notes,
    });

    const res = await api.post("attendance/rosters", body);
    const payload = (res as { data?: unknown })?.data ?? res;
    return mapRosterEntry(payload);
  } catch (err) {
    rethrowRosterError(err, "create roster entry");
  }
}

export async function updateRoster(
  id: string,
  data: RosterUpdatePayload
): Promise<RosterEntryRecord> {
  try {
    const body = toSnakeCase({
      employee_id: data.employeeId ?? data.employee_id,
      date: data.date,
      shift: data.shift,
      shift_id: data.shiftId ?? data.shift_id,
      start_time: data.startTime ?? data.start_time,
      end_time: data.endTime ?? data.end_time,
      working_hours: data.workingHours ?? data.working_hours,
      break_time: data.breakTime ?? data.break_time,
      location: data.location,
      status: data.status,
      notes: data.notes,
    });

    const res = await api.put(`attendance/rosters/${id}`, body);
    const payload = (res as { data?: unknown })?.data ?? res;
    return mapRosterEntry(payload);
  } catch (err) {
    rethrowRosterError(err, "update roster entry");
  }
}

export async function deleteRoster(id: string): Promise<{ success: boolean }> {
  try {
    await api.delete(`attendance/rosters/${id}`);
    return { success: true };
  } catch (err) {
    rethrowRosterError(err, "delete roster entry");
  }
}

export async function createRosterPlan(
  payload: RosterPlanCreatePayload
): Promise<RosterPlanRecord> {
  try {
    const res = await apiInstance.post("/api/v2/shifts/plans", payload);
    const d = res.data?.data ?? res.data ?? {};
    return {
      id: String(d.id ?? ""),
      name: String(d.name ?? payload.name),
      start_date: String(d.start_date ?? payload.start_date),
      end_date: String(d.end_date ?? payload.end_date),
      status: String(d.status ?? "draft"),
      created_at: typeof d.created_at === "string" ? d.created_at : undefined,
    };
  } catch (err) {
    rethrowRosterError(err, "create roster plan");
  }
}

export async function getShiftViolations(params?: {
  start_date?: string;
  end_date?: string;
  department?: string;
}): Promise<ShiftViolationsResponse> {
  try {
    const res = await apiInstance.get("/api/v1/ai/attendance/shift-violations", { params });
    const d = res.data?.data ?? res.data ?? {};
    const items = Array.isArray(d) ? d : Array.isArray(d?.items) ? d.items : Array.isArray(d?.violations) ? d.violations : [];
    return {
      items,
      total: Number(d?.total ?? items.length),
    };
  } catch (err) {
    rethrowRosterError(err, "fetch shift violations");
  }
}