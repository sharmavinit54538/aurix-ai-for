import { z } from "zod";
import type {
  Shift,
  ShiftOption,
  ShiftAssignResult,
  ShiftChangeRequest,
  MyScheduleData,
  MyShiftInfo,
  MyTodayShift,
  MyUpcomingShift,
  MyShiftHistory,
  ShiftListResponse,
  ShiftEmployeesResponse,
  WeekDay,
  ShiftApiErrorCode,
} from "./types";
import { ApiContractError } from "./types";

const weekDaySchema = z.enum(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);

function normalizeHHmm(val: unknown): unknown {
  if (typeof val !== "string") return val;
  const trimmed = val.trim();
  const match = trimmed.match(/^(\d{2}:\d{2})(?::\d{2})?$/);
  return match ? match[1] : trimmed;
}

function normalizeShiftRaw(data: unknown): unknown {
  if (!data || typeof data !== "object") return data;
  const raw = { ...(data as Record<string, unknown>) };
  if (typeof raw.night_shift !== "boolean" && typeof raw.is_night_shift === "boolean") {
    raw.night_shift = raw.is_night_shift;
  }
  if ("start_time" in raw) raw.start_time = normalizeHHmm(raw.start_time);
  if ("end_time" in raw) raw.end_time = normalizeHHmm(raw.end_time);
  if (raw.description === null) raw.description = "";
  if (raw.color === null) raw.color = "#6366F1";
  return raw;
}

const shiftSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1),
  code: z.string().min(1),
  start_time: z.string().regex(/^\d{2}:\d{2}$/),
  end_time: z.string().regex(/^\d{2}:\d{2}$/),
  is_overnight: z.boolean(),
  duration_minutes: z.number().int().nonnegative(),
  work_hours: z.number().nonnegative(),
  grace_period_minutes: z.number().int().nonnegative(),
  break_duration_minutes: z.number().int().nonnegative(),
  night_shift: z.boolean(),
  night_premium_percent: z.number().int().min(0).max(100),
  working_days: z.array(weekDaySchema).min(1),
  is_active: z.boolean(),
  is_default: z.boolean(),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  description: z.string(),
  assigned_employees_count: z.number().int().nonnegative(),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
});

const shiftOptionSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1),
  code: z.string().min(1),
  start_time: z.string().regex(/^\d{2}:\d{2}$/),
  end_time: z.string().regex(/^\d{2}:\d{2}$/),
  is_overnight: z.boolean(),
});

const shiftAssignResultSchema = z.object({
  assigned_count: z.number().int().nonnegative(),
  skipped: z.array(
    z.object({
      employee_id: z.string().uuid(),
      reason: z.string(),
    })
  ),
  effective_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

const shiftChangeRequestSchema = z.object({
  id: z.string().uuid(),
  employee_id: z.string().uuid().optional(),
  employee_name: z.string().optional(),
  current_shift_name: z.string().optional(),
  requested_shift_id: z.string().uuid(),
  requested_shift_name: z.string().min(1),
  effective_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reason: z.string().min(1),
  status: z.enum(["pending", "approved", "rejected", "cancelled"]),
  review_note: z.string().nullable().optional(),
  created_at: z.string().datetime(),
});

const myShiftInfoSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1),
  code: z.string().min(1),
  start_time: z.string().regex(/^\d{2}:\d{2}$/),
  end_time: z.string().regex(/^\d{2}:\d{2}$/),
  is_overnight: z.boolean(),
  is_off: z.boolean(),
  is_holiday: z.boolean(),
  holiday_name: z.string().nullable().optional(),
  source: z.enum(["roster", "assignment", "company_default", "fallback"]),
  grace_period_mins: z.number().int().nonnegative(),
  break_duration_mins: z.number().int().nonnegative(),
  night_shift: z.boolean(),
  night_premium_percent: z.number().int().min(0).max(100),
  working_days: z.array(weekDaySchema).min(1),
});

const myTodayShiftSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  day: z.string().min(1),
  shift_name: z.string().min(1),
  start_time: z.string().regex(/^\d{2}:\d{2}$/),
  end_time: z.string().regex(/^\d{2}:\d{2}$/),
  is_overnight: z.boolean(),
  is_off: z.boolean(),
  is_holiday: z.boolean(),
  holiday_name: z.string().nullable().optional(),
  source: z.enum(["roster", "assignment", "company_default", "fallback"]),
  checked_in: z.boolean(),
  checked_out: z.boolean(),
  check_in_time: z.string().datetime().nullable(),
  check_out_time: z.string().datetime().nullable(),
  working_hours: z.number().nullable(),
  is_late: z.boolean(),
  late_minutes: z.number().int().nonnegative(),
});

const myUpcomingShiftSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  day: z.string().min(1),
  shift_name: z.string().min(1),
  start_time: z.string().regex(/^\d{2}:\d{2}$/),
  end_time: z.string().regex(/^\d{2}:\d{2}$/),
  is_overnight: z.boolean(),
  is_off: z.boolean(),
  is_holiday: z.boolean(),
  holiday_name: z.string().nullable().optional(),
  source: z.enum(["roster", "assignment", "company_default", "fallback"]),
  working_hours: z.number().nullable(),
});

const myShiftHistorySchema = z.object({
  attendance_id: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  day: z.string().min(1),
  shift_name: z.string().min(1),
  scheduled_start: z.string().regex(/^\d{2}:\d{2}$/),
  scheduled_end: z.string().regex(/^\d{2}:\d{2}$/),
  check_in_time: z.string().datetime().nullable(),
  check_out_time: z.string().datetime().nullable(),
  working_hours: z.number().nullable(),
  overtime_hours: z.number().nullable(),
  status: z.enum(["Present", "Late", "Half Day", "Absent", "On Leave", "Off", "Holiday", "Auto Closed"]),
  is_late: z.boolean(),
  late_minutes: z.number().int().nonnegative(),
  is_early_checkout: z.boolean(),
  early_minutes: z.number().int().nonnegative(),
  auto_closed: z.boolean(),
});

const myScheduleDataSchema = z.object({
  has_assigned_shift: z.boolean(),
  timezone: z.string().min(1),
  employee: z.object({
    id: z.string().uuid(),
    employee_id: z.string().min(1),
    full_name: z.string().min(1),
    department: z.string().min(1),
    designation: z.string().min(1),
    branch: z.string().min(1),
  }),
  current_shift: myShiftInfoSchema.nullable(),
  today: myTodayShiftSchema.nullable(),
  upcoming: z.array(myUpcomingShiftSchema),
  history: z.array(myShiftHistorySchema),
});

const shiftListResponseSchema = z.object({
  items: z.array(shiftSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  limit: z.number().int().positive(),
});

const shiftEmployeesResponseSchema = z.object({
  items: z.array(
    z.object({
      id: z.string().uuid(),
      employee_id: z.string().uuid(),
      full_name: z.string().min(1),
      department: z.string().min(1),
      designation: z.string().min(1),
      effective_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    })
  ),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  limit: z.number().int().positive(),
});

function logParseError(context: string, payload: unknown, error: z.ZodError): never {
  if (process.env.NODE_ENV !== "production") {
    console.error(`[shiftsMappers] ${context} - Contract validation failed:`, {
      payload,
      errors: error.flatten(),
    });
  }
  throw new ApiContractError(
    `API contract violation in ${context}: ${error.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join("; ")}`,
    payload,
    error.errors.map((e) => e.path.join("."))
  );
}

export function mapShift(data: unknown): Shift {
  const normalized = normalizeShiftRaw(data);
  const result = shiftSchema.safeParse(normalized);
  if (!result.success) {
    logParseError("mapShift", data, result.error);
  }
  return result.data;
}

export function mapShiftOption(data: unknown): ShiftOption {
  if (data && typeof data === "object") {
    const raw = { ...(data as Record<string, unknown>) };
    if ("start_time" in raw) raw.start_time = normalizeHHmm(raw.start_time);
    if ("end_time" in raw) raw.end_time = normalizeHHmm(raw.end_time);
    const result = shiftOptionSchema.safeParse(raw);
    if (result.success) {
      return result.data;
    }
    const id = typeof raw.id === "string" && raw.id.trim() ? raw.id.trim() : null;
    const name = typeof raw.name === "string" && raw.name.trim() ? raw.name.trim() : null;
    if (id && name) {
      return {
        id,
        name,
        code: String(raw.code || name.slice(0, 3).toUpperCase()),
        start_time: String(raw.start_time || "").slice(0, 5),
        end_time: String(raw.end_time || "").slice(0, 5),
        is_overnight: Boolean(raw.is_overnight || raw.night_shift || raw.is_night_shift),
      };
    }
    logParseError("mapShiftOption", data, result.error);
  }
  const err = shiftOptionSchema.safeParse(data);
  if (!err.success) {
    logParseError("mapShiftOption", data, err.error);
  }
  return err.data;
}

export function mapShiftList(data: unknown): ShiftListResponse {
  const raw =
    data && typeof data === "object"
      ? {
          ...(data as Record<string, unknown>),
          items: Array.isArray((data as { items?: unknown[] }).items)
            ? (data as { items: unknown[] }).items.map(normalizeShiftRaw)
            : (data as { items?: unknown }).items,
        }
      : data;
  const result = shiftListResponseSchema.safeParse(raw);
  if (!result.success) {
    logParseError("mapShiftList", data, result.error);
  }
  const { items, total, page, limit } = result.data;
  const pages = limit > 0 ? Math.max(1, Math.ceil(total / limit)) : 1;
  return {
    items,
    total,
    page,
    limit,
    pages,
    has_next: page < pages,
    has_previous: page > 1,
  };
}

export function mapShiftAssignResult(data: unknown): ShiftAssignResult {
  const result = shiftAssignResultSchema.safeParse(data);
  if (!result.success) {
    logParseError("mapShiftAssignResult", data, result.error);
  }
  return result.data;
}

export function mapShiftChangeRequest(data: unknown): ShiftChangeRequest {
  const result = shiftChangeRequestSchema.safeParse(data);
  if (!result.success) {
    logParseError("mapShiftChangeRequest", data, result.error);
  }
  return result.data;
}

export function mapMySchedule(data: unknown): MyScheduleData {
  const result = myScheduleDataSchema.safeParse(data);
  if (!result.success) {
    logParseError("mapMySchedule", data, result.error);
  }
  return result.data;
}

export function mapShiftEmployees(data: unknown): ShiftEmployeesResponse {
  const result = shiftEmployeesResponseSchema.safeParse(data);
  if (!result.success) {
    logParseError("mapShiftEmployees", data, result.error);
  }
  return result.data;
}

export function mapMyShiftInfo(data: unknown): MyShiftInfo {
  const result = myShiftInfoSchema.safeParse(data);
  if (!result.success) {
    logParseError("mapMyShiftInfo", data, result.error);
  }
  return result.data;
}

export function mapMyTodayShift(data: unknown): MyTodayShift {
  const result = myTodayShiftSchema.safeParse(data);
  if (!result.success) {
    logParseError("mapMyTodayShift", data, result.error);
  }
  return result.data;
}

export function mapMyUpcomingShift(data: unknown): MyUpcomingShift {
  const result = myUpcomingShiftSchema.safeParse(data);
  if (!result.success) {
    logParseError("mapMyUpcomingShift", data, result.error);
  }
  return result.data;
}

export function mapMyShiftHistory(data: unknown): MyShiftHistory {
  const result = myShiftHistorySchema.safeParse(data);
  if (!result.success) {
    logParseError("mapMyShiftHistory", data, result.error);
  }
  return result.data;
}

function hhmmToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

export const shiftCreatePayloadSchema = z
  .object({
    name: z.string().min(2).max(50).trim(),
    code: z.string().min(2).max(20).trim().regex(/^[A-Z0-9_-]+$/),
    start_time: z.string().regex(/^\d{2}:\d{2}$/),
    end_time: z.string().regex(/^\d{2}:\d{2}$/),
    grace_period_minutes: z.number().int().min(0).max(120),
    break_duration_minutes: z.number().int().min(0).max(180),
    night_shift: z.boolean(),
    night_premium_percent: z.number().int().min(0).max(100),
    working_days: z.array(weekDaySchema).min(1),
    color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
    description: z.string().max(300).optional(),
    is_active: z.boolean().optional(),
  })
  .refine((data) => data.start_time !== data.end_time, {
    message: "Start time and end time cannot be the same",
    path: ["end_time"],
  })
  .refine(
    (data) => data.night_shift || data.night_premium_percent === 0,
    {
      message: "Night premium can only be set when Night Shift is enabled",
      path: ["night_premium_percent"],
    }
  )
  .refine(
    (data) => {
      const start = hhmmToMinutes(data.start_time);
      const end = hhmmToMinutes(data.end_time);
      const duration = end > start ? end - start : end + 1440 - start;
      return data.break_duration_minutes < duration;
    },
    {
      message: "Break duration must be less than shift duration",
      path: ["break_duration_minutes"],
    }
  );

export const shiftUpdatePayloadSchema = z
  .object({
    name: z.string().min(2).max(50).trim(),
    code: z.string().min(2).max(20).trim().regex(/^[A-Z0-9_-]+$/),
    start_time: z.string().regex(/^\d{2}:\d{2}$/),
    end_time: z.string().regex(/^\d{2}:\d{2}$/),
    grace_period_minutes: z.number().int().min(0).max(120),
    break_duration_minutes: z.number().int().min(0).max(180),
    night_shift: z.boolean(),
    night_premium_percent: z.number().int().min(0).max(100),
    working_days: z.array(weekDaySchema).min(1),
    color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
    description: z.string().max(300).optional(),
    is_active: z.boolean().optional(),
  })
  .partial();

export type ShiftCreatePayloadInput = z.infer<typeof shiftCreatePayloadSchema>;
export type ShiftUpdatePayloadInput = z.infer<typeof shiftUpdatePayloadSchema>;