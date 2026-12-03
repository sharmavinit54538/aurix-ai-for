import axios from "axios";
import apiInstance from "./apiInstance";
import { normalizeApiPath } from "./normalizeApiPath";

export { normalizeApiPath };

export class ApiError extends Error {
  status: number;
  data: unknown;

  constructor(message: string, status: number, data: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
  }
}

export interface RequestOptions {
  headers?: Record<string, string>;
  data?: unknown;
  timeout?: number;
  params?: Record<string, unknown>;
  signal?: AbortSignal;
  responseType?: "json" | "blob" | "text" | "arraybuffer";
}

function responseErrorMessage(data: unknown): string | undefined {
  if (!data || typeof data !== "object") return undefined;
  const body = data as Record<string, unknown>;
  if (Array.isArray(body.detail)) {
    const issues = body.detail.flatMap((issue: unknown) => {
      if (!issue || typeof issue !== "object") return [];
      const entry = issue as { loc?: unknown; msg?: unknown };
      if (typeof entry.msg !== "string") return [];
      const field = Array.isArray(entry.loc) ? entry.loc.slice(1).join(".") : "";
      return [`${field ? `${field}: ` : ""}${entry.msg}`];
    });
    if (issues.length) return issues.join("; ");
  }
  for (const key of ["detail", "message", "error"] as const) {
    if (typeof body[key] === "string" && body[key]) return body[key];
  }
  return undefined;
}

export async function apiRequest<T = unknown>(
  path: string,
  options: RequestOptions & { method?: string } = {},
): Promise<T> {
  const normalized = normalizeApiPath(path);
  const method = (options.method || "GET").toUpperCase();

  try {
    const response = await apiInstance.request<T>({
      url: normalized,
      method,
      data: options.data,
      headers: options.headers,
      timeout: options.timeout,
      params: options.params,
      signal: options.signal,
      responseType: options.responseType,
    });
    return response.data;
  } catch (err: unknown) {
    // Preserve Axios cancellation so superseded searches do not become visible
    // server errors or trigger query retries.
    if (axios.isCancel(err)) throw err;
    if (axios.isAxiosError(err)) {
      const status = err.response?.status ?? 0;
      const resData = err.response?.data;
      const message = responseErrorMessage(resData) || err.message || `Request failed with status ${status}`;
      throw new ApiError(message, status, resData);
    }
    if (err instanceof ApiError) {
      throw err;
    }
    throw new ApiError(
      err instanceof Error ? err.message : "Network request failed",
      500,
      null,
    );
  }
}

export const api = {
  get: <T = unknown>(path: string, options?: RequestOptions) =>
    apiRequest<T>(path, { ...options, method: "GET" }),
  post: <T = unknown>(path: string, data?: unknown, options?: RequestOptions) =>
    apiRequest<T>(path, { ...options, method: "POST", data }),
  put: <T = unknown>(path: string, data?: unknown, options?: RequestOptions) =>
    apiRequest<T>(path, { ...options, method: "PUT", data }),
  patch: <T = unknown>(path: string, data?: unknown, options?: RequestOptions) =>
    apiRequest<T>(path, { ...options, method: "PATCH", data }),
  delete: <T = unknown>(path: string, options?: RequestOptions) =>
    apiRequest<T>(path, { ...options, method: "DELETE" }),
};
