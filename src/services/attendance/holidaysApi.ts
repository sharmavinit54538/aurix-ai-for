import { api } from "@/api";
import type {
  HolidayRecord,
  HolidayCreatePayload,
  HolidayUpdatePayload,
  HolidayType,
} from "./types";
import { extractListPayload, extractObjectPayload } from "./helpers";

// ─────────────────────────────────────────────────────────────
// 5. Holidays Management (/api/v1/calendar/holidays)
// ─────────────────────────────────────────────────────────────

export interface HolidayImportResult {
  importedCount: number;
  skippedCount: number;
  rejectedCount: number;
  errors: Array<{ row?: number; name?: string; date?: string; message: string }>;
}

function normalizeHolidayType(rawType: unknown): HolidayType {
  const val = String(rawType ?? "").trim().toLowerCase();
  if (val.includes("reg")) return "Regional";
  if (val.includes("opt") || val.includes("float")) return "Optional";
  if (val.includes("comp") || val.includes("internal")) return "Company";
  return "Public";
}

function normalizeDateOnly(rawDate: unknown): string {
  if (!rawDate) return "";
  const str = String(rawDate).trim();
  const match = str.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : str;
}

function normalizeOfficeScope(rawBranch: unknown): string {
  if (typeof rawBranch !== "string") return "";
  const trimmed = rawBranch.trim();
  return trimmed;
}

function rethrowHolidayError(err: unknown, context: string): never {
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

  let msg = detail || anyErr?.message || `Failed to ${context}`;
  if (status === 409 && !detail) {
    msg = "Conflict: a holiday already exists for this date and location.";
  } else if ((status === 404 || status === 405 || status === 501) && (context === "archive" || context === "restore" || context === "export" || context === "statistics" || context === "import-file")) {
    msg = `Holiday ${context} endpoint is not supported by this backend version.`;
  } else if (status === 403 && !detail) {
    msg = "You do not have permission to modify holidays.";
  }

  const out = new Error(msg) as Error & { status?: number; code?: string };
  out.status = status;
  out.code = payload?.code ?? (status === 404 || status === 405 || status === 501 ? "ENDPOINT_UNAVAILABLE" : undefined);
  throw out;
}

export function mapHolidayRecord(raw: unknown): HolidayRecord {
  const item = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const branch = normalizeOfficeScope(item.branch ?? item.office);
  const recurring = Boolean(item.is_recurring ?? item.recurring ?? false);
  const applyToAllRaw = item.apply_to_all ?? item.applyToAll;
  const applyToAll =
    typeof applyToAllRaw === "boolean"
      ? applyToAllRaw
      : !branch || branch.toLowerCase() === "all" || branch.toLowerCase() === "all offices";

  const createdRaw = item.created_at ?? item.created_date ?? item.createdDate;
  const updatedRaw = item.updated_at ?? item.updated_date ?? item.updatedDate;
  const createdByRaw = item.created_by ?? item.createdBy;
  const isArchived =
    String(item.status ?? "").toLowerCase() === "archived" || Boolean(item.is_archived);

  return {
    id: String(item.id ?? item._id ?? ""),
    name: String(item.holiday_name ?? item.name ?? ""),
    description: typeof item.description === "string" ? item.description : "",
    date: normalizeDateOnly(item.holiday_date ?? item.date),
    type: normalizeHolidayType(item.holiday_type ?? item.type),
    country: typeof item.country === "string" && item.country.trim() ? item.country.trim() : undefined,
    state: typeof item.state === "string" && item.state.trim() ? item.state.trim() : undefined,
    office: branch || "All Offices",
    department: typeof item.department === "string" && item.department.trim() ? item.department.trim() : undefined,
    status: isArchived ? "Archived" : "Active",
    createdBy: typeof createdByRaw === "string" && createdByRaw.trim() ? createdByRaw.trim() : null,
    createdDate: createdRaw ? normalizeDateOnly(createdRaw) : null,
    updatedDate: updatedRaw ? normalizeDateOnly(updatedRaw) : null,
    notes: typeof item.notes === "string" ? item.notes : "",
    color: typeof item.color === "string" && /^#[0-9A-Fa-f]{3,8}$/.test(item.color) ? item.color : "#3B82F6",
    recurring,
    everyYear: Boolean(item.every_year ?? item.everyYear ?? recurring),
    applyToAll,
    holiday_name: typeof item.holiday_name === "string" ? item.holiday_name : undefined,
    holiday_date: typeof item.holiday_date === "string" ? item.holiday_date : undefined,
    holiday_type: typeof item.holiday_type === "string" ? item.holiday_type : undefined,
    branch: branch || undefined,
    is_recurring: recurring,
  };
}

function toBackendHolidayPayload(data: Partial<HolidayCreatePayload>): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  if (data.name !== undefined) payload.holiday_name = data.name.trim();
  if (data.date !== undefined) payload.holiday_date = data.date;
  if (data.type !== undefined) payload.holiday_type = data.type;
  if (data.description !== undefined) payload.description = data.description.trim();

  const rawBranch = data.branch ?? data.office;
  if (rawBranch !== undefined) {
    const clean = rawBranch.trim();
    payload.branch =
      !clean || clean.toLowerCase() === "all offices" || clean.toLowerCase() === "all"
        ? null
        : clean;
  }

  const recurringVal = data.recurring ?? data.everyYear;
  if (recurringVal !== undefined) payload.is_recurring = Boolean(recurringVal);
  if (data.color !== undefined) payload.color = data.color;
  if (data.notes !== undefined && data.notes.trim()) payload.notes = data.notes.trim();

  return payload;
}

/**
 * List holidays from backend.
 * Primary route: GET /api/v1/calendar/holidays.
 */
export async function getHolidays(params?: { branch?: string; year?: number }): Promise<HolidayRecord[]> {
  try {
    const query = new URLSearchParams();
    if (params?.branch && params.branch !== "all" && params.branch !== "All Offices") {
      query.set("branch", params.branch);
    }
    if (params?.year) query.set("year", params.year.toString());
    const qs = query.toString();

    const res = await api.get(`calendar/holidays${qs ? `?${qs}` : ""}`);
    const items = extractListPayload(res);
    return items.map(mapHolidayRecord);
  } catch (err) {
    rethrowHolidayError(err, "fetch holidays");
  }
}

/**
 * Create a holiday entry.
 * Primary route: POST /api/v1/calendar/holidays.
 */
export async function createHoliday(data: HolidayCreatePayload): Promise<HolidayRecord> {
  try {
    const payload = toBackendHolidayPayload(data);
    const res = await api.post("calendar/holidays", payload);
    const item = extractObjectPayload<Record<string, unknown>>(res);
    const mapped = mapHolidayRecord(item);
    return {
      ...mapped,
      name: mapped.name || data.name.trim(),
      date: mapped.date || data.date,
      type: mapped.type || data.type,
    };
  } catch (err) {
    rethrowHolidayError(err, "create holiday");
  }
}

/**
 * Update an existing holiday.
 * Primary route: PUT /api/v1/calendar/holidays/:id.
 */
export async function updateHoliday(
  id: string,
  data: HolidayUpdatePayload
): Promise<HolidayRecord> {
  try {
    const payload = toBackendHolidayPayload(data);
    const res = await api.put(`calendar/holidays/${id}`, payload);
    const item = extractObjectPayload<Record<string, unknown>>(res);
    const mapped = mapHolidayRecord(item);
    return {
      ...mapped,
      id: mapped.id || id,
    };
  } catch (err) {
    rethrowHolidayError(err, "update holiday");
  }
}

/**
 * Delete a holiday entry.
 * Primary route: DELETE /api/v1/calendar/holidays/:id.
 */
export async function deleteHoliday(id: string): Promise<{ success: boolean }> {
  try {
    await api.delete(`calendar/holidays/${id}`);
    return { success: true };
  } catch (err) {
    rethrowHolidayError(err, "delete holiday");
  }
}

/**
 * Archive a holiday (if supported by backend).
 * PATCH /api/v1/calendar/holidays/:id/archive
 */
export async function archiveHoliday(id: string): Promise<HolidayRecord> {
  try {
    const res = await api.patch(`calendar/holidays/${id}/archive`);
    const item = extractObjectPayload<Record<string, unknown>>(res);
    return mapHolidayRecord(item);
  } catch (err) {
    rethrowHolidayError(err, "archive");
  }
}

/**
 * Restore an archived holiday (if supported by backend).
 * PATCH /api/v1/calendar/holidays/:id/restore
 */
export async function restoreHoliday(id: string): Promise<HolidayRecord> {
  try {
    const res = await api.patch(`calendar/holidays/${id}/restore`);
    const item = extractObjectPayload<Record<string, unknown>>(res);
    return mapHolidayRecord(item);
  } catch (err) {
    rethrowHolidayError(err, "restore");
  }
}

/**
 * Bulk import holidays via multipart upload or validated row list.
 */
export async function importHolidays(
  fileOrList: File | HolidayCreatePayload[]
): Promise<HolidayImportResult> {
  if (fileOrList instanceof File) {
    const formData = new FormData();
    formData.append("file", fileOrList);
    try {
      const res = await api.post("calendar/holidays/import", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      const data = extractObjectPayload<Record<string, unknown>>(res);
      const rawCount =
        data.imported_count ??
        data.importedCount ??
        data.created_count ??
        (Array.isArray(data.items) ? data.items.length : undefined);
      const importedCount = Number.isFinite(Number(rawCount)) ? Number(rawCount) : 0;
      const skippedCount = Number(data.skipped_count ?? data.skippedCount ?? 0);
      const rejectedCount = Number(data.rejected_count ?? data.rejectedCount ?? 0);
      const errors = Array.isArray(data.errors) ? (data.errors as HolidayImportResult["errors"]) : [];
      return { importedCount, skippedCount, rejectedCount, errors };
    } catch (err) {
      rethrowHolidayError(err, "import-file");
    }
  } else {
    let importedCount = 0;
    let skippedCount = 0;
    let rejectedCount = 0;
    const errors: HolidayImportResult["errors"] = [];

    for (let idx = 0; idx < fileOrList.length; idx++) {
      const h = fileOrList[idx];
      try {
        await createHoliday(h);
        importedCount++;
      } catch (err: unknown) {
        const status = (err as { status?: number })?.status;
        const message = err instanceof Error ? err.message : "Failed to import row";
        if (status === 409) {
          skippedCount++;
        } else {
          rejectedCount++;
        }
        errors.push({ row: idx + 1, name: h.name, date: h.date, message });
      }
    }
    return { importedCount, skippedCount, rejectedCount, errors };
  }
}

/**
 * Export holidays CSV from backend.
 */
export async function exportHolidays(params?: { branch?: string; year?: number }): Promise<Blob> {
  try {
    const query = new URLSearchParams();
    if (params?.branch && params.branch !== "all" && params.branch !== "All Offices") {
      query.set("branch", params.branch);
    }
    if (params?.year) query.set("year", params.year.toString());
    const qs = query.toString();

    const res = await api.get(`calendar/holidays/export${qs ? `?${qs}` : ""}`, {
      responseType: "blob",
    });
    if (res instanceof Blob) return res;
    if (res && typeof res === "object" && (res as { data?: unknown }).data instanceof Blob) {
      return (res as { data: Blob }).data;
    }
    if (typeof res === "string") {
      return new Blob([res], { type: "text/csv;charset=utf-8" });
    }
    throw new Error("Unexpected export response format from server.");
  } catch (err) {
    rethrowHolidayError(err, "export");
  }
}

/**
 * Get holiday statistics from backend.
 */
export async function getHolidayStatistics(year?: number): Promise<{
  total: number;
  active: number;
  archived: number;
  public: number;
  company: number;
  regional: number;
  optional: number;
  upcoming: number;
}> {
  try {
    const query = new URLSearchParams();
    if (year) query.set("year", year.toString());
    const qs = query.toString();

    const res = await api.get(`calendar/holidays/statistics${qs ? `?${qs}` : ""}`);
    return extractObjectPayload<any>(res);
  } catch (err) {
    rethrowHolidayError(err, "statistics");
  }
}