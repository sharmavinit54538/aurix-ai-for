import { isValid } from "date-fns";

export const WEEK_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

export type WeekDay = (typeof WEEK_DAYS)[number];

export function resolveTimezone(timeZone?: string | null): string {
  const fallback = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  if (!timeZone || typeof timeZone !== "string" || !timeZone.trim()) {
    return fallback;
  }
  const trimmed = timeZone.trim();
  try {
    Intl.DateTimeFormat("en-CA", { timeZone: trimmed }).format(new Date());
    return trimmed;
  } catch {
    return fallback;
  }
}

export function toLocalISODate(date = new Date(), timeZone?: string): string {
  const tz = resolveTimezone(timeZone);
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(date);
}

export function todayInTz(timeZone?: string): string {
  return toLocalISODate(new Date(), timeZone);
}

export function getCurrentYearMonthDayInTz(timeZone?: string): {
  iso: string;
  year: number;
  month: number; // 1-12
  monthIndex: number; // 0-11
  day: number;
} {
  const iso = todayInTz(timeZone);
  const [year, month, day] = iso.split("-").map(Number);
  return {
    iso,
    year,
    month,
    monthIndex: month - 1,
    day,
  };
}

export function isValidISODate(dateISO: string): boolean {
  if (!dateISO || typeof dateISO !== "string") return false;
  const match = dateISO.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

export function addDaysISO(dateISO: string, days: number): string {
  const parsed = parseDateISO(dateISO);
  if (!parsed) {
    throw new Error(`Invalid ISO date: ${dateISO}`);
  }
  const shifted = new Date(
    Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate() + days)
  );
  return shifted.toISOString().slice(0, 10);
}

export function parseHHmm(str: string): { h: number; m: number } | null {
  if (!str || typeof str !== "string") return null;
  const match = str.trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (!match) return null;
  const h = parseInt(match[1], 10);
  const m = parseInt(match[2], 10);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return { h, m };
}

export function minutesBetween(startHHmm: string, endHHmm: string): number {
  const start = parseHHmm(startHHmm);
  const end = parseHHmm(endHHmm);
  if (!start || !end) return 0;
  let minutes = (end.h - start.h) * 60 + (end.m - start.m);
  if (minutes <= 0) {
    minutes += 24 * 60;
  }
  return minutes;
}

export function isOvernight(startHHmm: string, endHHmm: string): boolean {
  const start = parseHHmm(startHHmm);
  const end = parseHHmm(endHHmm);
  if (!start || !end) return false;
  const startMin = start.h * 60 + start.m;
  const endMin = end.h * 60 + end.m;
  return endMin <= startMin;
}

export function formatHHmmTo12h(hhmm: string): string {
  const parsed = parseHHmm(hhmm);
  if (!parsed) return hhmm;
  let { h, m } = parsed;
  const ampm = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")} ${ampm}`;
}

export function formatInstant(
  iso: string,
  timeZone?: string,
  options: Intl.DateTimeFormatOptions = {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }
): string {
  const tz = resolveTimezone(timeZone);
  try {
    const date = new Date(iso);
    if (!isValid(date)) return "—";
    return new Intl.DateTimeFormat("en-US", { ...options, timeZone: tz }).format(date);
  } catch {
    return "—";
  }
}

export function weekdayShort(dateISO: string): string {
  const parsed = parseDateISO(dateISO);
  if (!parsed) return "—";
  // getUTCDay(): 0 = Sun, 1 = Mon ... 6 = Sat. WEEK_DAYS starts on Mon.
  const idx = (parsed.getUTCDay() + 6) % 7;
  return WEEK_DAYS[idx] ?? "—";
}

export function parseDateISO(dateISO: string): Date | null {
  if (!isValidISODate(dateISO)) return null;
  const [year, month, day] = dateISO.trim().split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

export function formatDateLocal(dateISO: string, _timeZone?: string): string {
  const parsed = parseDateISO(dateISO);
  if (!parsed) return "—";
  // Date-only ISO strings (YYYY-MM-DD) represent calendar dates and must not shift across timezones.
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(parsed);
}

export function formatDateOnly(
  dateISO: string,
  options: Intl.DateTimeFormatOptions = {
    month: "short",
    day: "numeric",
    year: "numeric",
  }
): string {
  const parsed = parseDateISO(dateISO);
  if (!parsed) return dateISO || "—";
  return new Intl.DateTimeFormat("en-US", {
    ...options,
    timeZone: "UTC",
  }).format(parsed);
}

export function getWeekStartISO(dateISO: string): string {
  const parsed = parseDateISO(dateISO);
  if (!parsed) {
    throw new Error(`Invalid ISO date: ${dateISO}`);
  }
  const mondayOffset = (parsed.getUTCDay() + 6) % 7;
  return addDaysISO(dateISO.trim(), -mondayOffset);
}

export function getWeekDaysFromISO(anchorDateISO: string): Array<{
  iso: string;
  dayShort: WeekDay;
  dayNum: number;
  label: string;
}> {
  const startISO = getWeekStartISO(anchorDateISO);
  return WEEK_DAYS.map((dayShort, idx) => {
    const iso = addDaysISO(startISO, idx);
    const parsed = parseDateISO(iso)!;
    return {
      iso,
      dayShort,
      dayNum: parsed.getUTCDate(),
      label: formatDateOnly(iso, { month: "short", day: "numeric" }),
    };
  });
}

export function getMonthRangeISO(year: number, monthIndex0: number): {
  startISO: string;
  endISO: string;
  daysInMonth: number;
  firstWeekdayIndex0Mon: number;
} {
  const firstDay = new Date(Date.UTC(year, monthIndex0, 1));
  const lastDay = new Date(Date.UTC(year, monthIndex0 + 1, 0));
  const startISO = firstDay.toISOString().slice(0, 10);
  const endISO = lastDay.toISOString().slice(0, 10);
  const firstWeekdayIndex0Mon = (firstDay.getUTCDay() + 6) % 7;
  return {
    startISO,
    endISO,
    daysInMonth: lastDay.getUTCDate(),
    firstWeekdayIndex0Mon,
  };
}

export function parseTimeToMinutes(time: string): number {
  const parsed = parseHHmm(time);
  if (!parsed) return 0;
  return parsed.h * 60 + parsed.m;
}

export function formatMinutesDuration(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return "0m";
  const hrs = Math.floor(minutes / 60);
  const mins = Math.round(minutes % 60);
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${String(mins).padStart(2, "0")}m`;
}