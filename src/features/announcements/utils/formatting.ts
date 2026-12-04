import type { Announcement } from "@/features/announcements/types";

export const DEFAULT_ORG_TIMEZONE = "Asia/Kolkata";

export function resolveSafeTimeZone(tz?: string | null): string {
  const raw = (tz || "").trim();
  if (!raw) return DEFAULT_ORG_TIMEZONE;
  const upper = raw.toUpperCase();
  if (upper.includes("IST") || upper.includes("+05:30") || upper === "ASIA/CALCUTTA") {
    return "Asia/Kolkata";
  }
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: raw }).format(new Date());
    return raw;
  } catch {
    return DEFAULT_ORG_TIMEZONE;
  }
}

export function formatAnnouncementDateTime(
  value?: string | null,
  orgTimeZone?: string | null,
): string {
  if (!value) return "—";
  const tz = resolveSafeTimeZone(orgTimeZone);
  const dateOnlyMatch = /^\d{4}-\d{2}-\d{2}$/.test(value.trim());
  const d = dateOnlyMatch ? new Date(`${value.trim()}T00:00:00Z`) : new Date(value);
  if (Number.isNaN(d.getTime())) return value;

  if (dateOnlyMatch) {
    return new Intl.DateTimeFormat("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    }).format(d);
  }

  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: tz,
  }).format(d);
}

/**
 * Convert a UTC ISO timestamp string to local YYYY-MM-DD and HH:mm strings in the organization timezone.
 */
export function utcIsoToOrgDateAndTime(
  isoString?: string | null,
  orgTimeZone?: string | null,
): { date: string; time: string } {
  if (!isoString) return { date: "", time: "" };
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return { date: "", time: "" };
  const tz = resolveSafeTimeZone(orgTimeZone);
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: tz,
  }).formatToParts(d);
  const lookup: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== "literal") lookup[p.type] = p.value;
  }
  return {
    date: `${lookup.year}-${lookup.month}-${lookup.day}`,
    time: `${lookup.hour}:${lookup.minute}`,
  };
}

/**
 * Convert organization-local date (`YYYY-MM-DD`) and time (`HH:mm`) into an exact UTC ISO string.
 */
export function orgDateTimeToUtcIso(
  dateStr: string,
  timeStr: string,
  orgTimeZone?: string | null,
): string | null {
  if (!dateStr) return null;
  const cleanTime = timeStr && /^\d{2}:\d{2}$/.test(timeStr) ? timeStr : "09:00";
  const tz = resolveSafeTimeZone(orgTimeZone);
  const [y, m, d] = dateStr.split("-").map(Number);
  const [hh, mm] = cleanTime.split(":").map(Number);
  if ([y, m, d, hh, mm].some((n) => Number.isNaN(n))) return null;

  // Iterative UTC offset solver using Intl.DateTimeFormat in the target IANA timezone
  const guessUtcMs = Date.UTC(y, m - 1, d, hh, mm, 0);
  const fmt = new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
    timeZone: tz,
  });
  const getPartsMs = (ms: number) => {
    const parts = fmt.formatToParts(new Date(ms));
    const map: Record<string, number> = {};
    for (const p of parts) {
      if (p.type !== "literal") map[p.type] = Number(p.value);
    }
    return Date.UTC(map.year, map.month - 1, map.day, map.hour, map.minute, map.second);
  };
  const offset1 = getPartsMs(guessUtcMs) - guessUtcMs;
  const approxUtc = guessUtcMs - offset1;
  const offset2 = getPartsMs(approxUtc) - approxUtc;
  return new Date(guessUtcMs - offset2).toISOString();
}

export function getPublisherDisplayName(ann: Partial<Announcement> | null | undefined): string {
  const pubName = ann?.publisher?.name?.trim();
  if (pubName) return pubName;
  const authorName = ann?.author_name?.trim();
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (authorName && !uuidPattern.test(authorName)) return authorName;
  return "HR & Communications";
}

export function formatFileSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
