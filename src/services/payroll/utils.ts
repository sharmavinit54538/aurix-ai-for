/**
 * Shared payroll API utilities: response envelope unwrapping, error normalization,
 * date constants, and download filename / content-type parsing helpers.
 */

import axios from "axios";

export const MONTH_NAMES: readonly string[] = [
  "",
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/**
 * Unwrap common FastAPI response envelopes (`{ data: ... }`, `{ success, data }` or plain body).
 */
export function extractData<T = unknown>(res: unknown): T {
  if (res === null || res === undefined) return res as T;
  if (typeof res === "object") {
    const r = res as Record<string, unknown>;
    if ("data" in r && r.data !== undefined) {
      const inner = r.data;
      if (
        inner &&
        typeof inner === "object" &&
        !Array.isArray(inner) &&
        "data" in (inner as Record<string, unknown>) &&
        "success" in (inner as Record<string, unknown>) &&
        (inner as Record<string, unknown>).data !== undefined
      ) {
        return (inner as Record<string, unknown>).data as T;
      }
      return inner as T;
    }
  }
  return res as T;
}

/**
 * Sequential primary -> secondary adapter helper reserved for declared fallback pairs.
 * Never swallows non-404 errors (auth, validation, conflict, 5xx propagate immediately).
 */
export async function requestWithFallback<T>(
  primaryFn: () => Promise<T>,
  fallbackFn: () => Promise<T>
): Promise<T> {
  try {
    return await primaryFn();
  } catch (err: unknown) {
    if (axios.isAxiosError(err) && err.response?.status === 404) {
      return await fallbackFn();
    }
    throw err;
  }
}

export interface DashboardHttpErrorInfo {
  status?: number;
  code:
    | "BAD_REQUEST"
    | "UNAUTHORIZED"
    | "FORBIDDEN"
    | "NOT_FOUND"
    | "CONFLICT"
    | "VALIDATION_ERROR"
    | "RATE_LIMITED"
    | "SERVER_ERROR"
    | "SERVICE_UNAVAILABLE"
    | "TIMEOUT"
    | "NETWORK_ERROR"
    | "CANCELED"
    | "UNKNOWN";
  message: string;
  retryAfterSeconds?: number;
}

export function isRequestCanceled(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const rec = err as { name?: string; code?: string };
  return (
    rec.name === "AbortError" ||
    rec.name === "CanceledError" ||
    rec.code === "ERR_CANCELED"
  );
}

/**
 * Normalize Axios/HTTP/network failures into safe user-facing messages without leaking stack traces.
 */
export function resolveDashboardHttpError(
  err: unknown,
  fallbackMessage = "Unable to load payroll dashboard data."
): DashboardHttpErrorInfo {
  if (isRequestCanceled(err)) {
    return { code: "CANCELED", message: "Request cancelled." };
  }

  const axiosErr = axios.isAxiosError(err)
    ? err
    : (err as {
        code?: string;
        message?: string;
        response?: { status?: number; data?: Record<string, unknown>; headers?: Record<string, string> };
      });

  const status = axiosErr?.response?.status;
  const data = axiosErr?.response?.data as Record<string, unknown> | undefined;
  const serverMsg =
    (typeof data?.message === "string" && data.message.trim()) ||
    (typeof data?.detail === "string" && data.detail.trim()) ||
    undefined;

  let detailMsg: string | undefined;
  if (Array.isArray(data?.detail) && data.detail.length > 0) {
    detailMsg = data.detail
      .slice(0, 3)
      .map((item) => {
        if (item && typeof item === "object" && "msg" in item) {
          return String((item as { msg: unknown }).msg);
        }
        return String(item);
      })
      .join("; ");
  }

  if (axiosErr?.code === "ECONNABORTED" || axiosErr?.message?.toLowerCase().includes("timeout")) {
    return {
      status,
      code: "TIMEOUT",
      message: "Request timed out while loading payroll data. Please try again.",
    };
  }

  if (!status) {
    return {
      code: "NETWORK_ERROR",
      message: "Network connection failed. Verify your connection and backend availability.",
    };
  }

  switch (status) {
    case 400:
      return {
        status,
        code: "BAD_REQUEST",
        message: serverMsg || "Invalid payroll dashboard query parameters.",
      };
    case 401:
      return {
        status,
        code: "UNAUTHORIZED",
        message: serverMsg || "Session expired or authentication required. Please sign in again.",
      };
    case 403:
      return {
        status,
        code: "FORBIDDEN",
        message: serverMsg || "You do not have permission to access this payroll resource.",
      };
    case 404:
      return {
        status,
        code: "NOT_FOUND",
        message: serverMsg || "Requested payroll resource or endpoint was not found (404).",
      };
    case 409:
      return {
        status,
        code: "CONFLICT",
        message: serverMsg || "Payroll state conflict detected. Refresh to get the latest status.",
      };
    case 422:
      return {
        status,
        code: "VALIDATION_ERROR",
        message: detailMsg || serverMsg || "Backend validation failed for the submitted request.",
      };
    case 429: {
      const retryRaw = axiosErr.response?.headers?.["retry-after"];
      const retryAfterSeconds = retryRaw ? Number(retryRaw) : undefined;
      return {
        status,
        code: "RATE_LIMITED",
        retryAfterSeconds: Number.isFinite(retryAfterSeconds) ? retryAfterSeconds : undefined,
        message:
          retryAfterSeconds && Number.isFinite(retryAfterSeconds)
            ? `Too many requests. Please wait ${retryAfterSeconds}s before retrying.`
            : "Rate limit exceeded. Please wait before retrying.",
      };
    }
    case 502:
    case 503:
      return {
        status,
        code: "SERVICE_UNAVAILABLE",
        message: serverMsg || "Payroll service is temporarily unavailable. Please retry shortly.",
      };
    default:
      if (status >= 500) {
        return {
          status,
          code: "SERVER_ERROR",
          message: serverMsg || "Server error while processing payroll request. Please retry.",
        };
      }
      return {
        status,
        code: "UNKNOWN",
        message: serverMsg || fallbackMessage,
      };
  }
}

const MIME_TO_EXT: Record<string, string> = {
  "application/pdf": "pdf",
  "text/csv": "csv",
  "application/csv": "csv",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.ms-excel": "xls",
  "application/json": "json",
  "text/plain": "txt",
  "application/zip": "zip",
};

function sanitizeFilename(raw: string, fallback: string): string {
  // Strip control chars (< 32), path segments, and quotes
  const withoutControl = Array.from(raw)
    .filter((ch) => ch.charCodeAt(0) >= 32)
    .join("");
  const cleaned = withoutControl
    .replace(/["']/g, "")
    .split(/[\\/]/)
    .pop()
    ?.trim();

  if (!cleaned || cleaned === "." || cleaned === "..") {
    return fallback;
  }
  return cleaned.replace(/\.\.+/g, ".");
}

function extractFilenameFromDisposition(contentDisposition?: string | null): string | null {
  if (!contentDisposition) return null;

  // Prefer RFC 5987 filename*=utf-8''...
  const rfc5987 = contentDisposition.match(/filename\*\s*=\s*(?:[^']*'[^']*')([^;\r\n]+)/i);
  if (rfc5987?.[1]) {
    try {
      return decodeURIComponent(rfc5987[1].trim());
    } catch {
      return rfc5987[1].trim();
    }
  }

  // Fallback to standard filename="..." or filename=...
  const quoted = contentDisposition.match(/filename\s*=\s*"([^"]+)"/i);
  if (quoted?.[1]) return quoted[1].trim();

  const unquoted = contentDisposition.match(/filename\s*=\s*([^;\r\n]+)/i);
  if (unquoted?.[1]) return unquoted[1].trim();

  return null;
}

function coerceHeaderString(val: unknown): string | undefined {
  if (typeof val === "string") return val;
  if (Array.isArray(val)) {
    const first = val.find((item) => typeof item === "string");
    return typeof first === "string" ? first : undefined;
  }
  return undefined;
}

export function parseContentType(
  input?: unknown
): { mimeType: string; charset?: string } {
  let raw = "";
  const directStr = coerceHeaderString(input);
  if (directStr !== undefined) {
    raw = directStr;
  } else if (input && typeof input === "object") {
    const record = input as Record<string, unknown>;
    raw = coerceHeaderString(record["content-type"] ?? record["Content-Type"]) || "";
  }

  const trimmed = raw.trim();
  if (!trimmed) {
    return { mimeType: "application/octet-stream" };
  }

  const parts = trimmed.split(";").map((p) => p.trim());
  const mimeType = (parts[0] || "application/octet-stream").toLowerCase();
  const charsetPart = parts.find((p) => p.toLowerCase().startsWith("charset="));
  const charset = charsetPart ? charsetPart.split("=")[1]?.replace(/["']/g, "").trim() : undefined;

  return charset ? { mimeType, charset } : { mimeType };
}

export function getDownloadFilename(
  contentDispositionOrHeaders: unknown,
  contentTypeOrFallback?: unknown,
  explicitFallback?: string
): string {
  let contentDisposition: string | undefined;
  let contentType: unknown;
  let fallback = "download";

  if (explicitFallback !== undefined) {
    // 3-arg signature: (contentDisposition, contentType, fallback)
    const directDisp = coerceHeaderString(contentDispositionOrHeaders);
    if (directDisp !== undefined) {
      contentDisposition = directDisp;
    } else if (contentDispositionOrHeaders && typeof contentDispositionOrHeaders === "object") {
      const record = contentDispositionOrHeaders as Record<string, unknown>;
      contentDisposition = coerceHeaderString(
        record["content-disposition"] ?? record["Content-Disposition"]
      );
    }
    contentType = contentTypeOrFallback;
    fallback = explicitFallback;
  } else {
    // 2-arg signature: (headers | contentDisposition, fallback)
    const directDisp = coerceHeaderString(contentDispositionOrHeaders);
    if (directDisp !== undefined) {
      contentDisposition = directDisp;
    } else if (contentDispositionOrHeaders && typeof contentDispositionOrHeaders === "object") {
      const record = contentDispositionOrHeaders as Record<string, unknown>;
      contentDisposition = coerceHeaderString(
        record["content-disposition"] ?? record["Content-Disposition"]
      );
      contentType = coerceHeaderString(record["content-type"] ?? record["Content-Type"]);
    }
    fallback = coerceHeaderString(contentTypeOrFallback) || "download";
  }

  const extracted = extractFilenameFromDisposition(contentDisposition);
  if (extracted) {
    return sanitizeFilename(extracted, fallback);
  }

  const { mimeType } = parseContentType(contentType);
  const ext = MIME_TO_EXT[mimeType];
  if (ext && !fallback.includes(".")) {
    return `${fallback}.${ext}`;
  }
  return fallback;
}
