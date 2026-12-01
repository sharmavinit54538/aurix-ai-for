/**
 * Super Admin Centralized API Service.
 *
 * All operations call the real OFC360 backend at `/api/v1/super-admin/*`.
 * The router is protected by `require_super_admin` in FastAPI (`app/api/super_admin.py`).
 *
 * Features:
 * - Uses central `apiInstance` with automatic bearer token attachment & 401 refresh handling
 * - Zero mock data, zero fake arrays, zero hardcoded business stats
 * - Typed request/response models matching backend schemas
 * - Normalized error handling throwing `ApiError`
 */
import axios from "axios";
import apiInstance, { API_BASE_URL } from "@/api/apiInstance";
import { ApiError } from "@/api/client";
import { logger } from "@/lib/logger";
import type {
  AnnouncementRecord,
  AiUsageData,
  AuditLogListParams,
  AuditLogRecord,
  BillingRecord,
  CancelAccessPayload,
  CollectedRecords,
  CreateAnnouncementPayload,
  CreateHrAdminPayload,
  CreateOrganizationPayload,
  CreatePlanPayload,
  CreateUserPayload,
  EntitlementsData,
  ExtendAccessPayload,
  GrantAccessPayload,
  HrAdminRecord,
  LlmProviderHealth,
  OnboardingDetail,
  OnboardingRecord,
  OrganizationDetail,
  OrganizationListParams,
  OrganizationRecord,
  PlanRecord,
  PlatformAnalyticsData,
  PlatformAuditEvent,
  PlatformHrAdminRef,
  PlatformOrganization,
  PlatformSession,
  PlatformSettings,
  PlatformStatistics,
  PlatformUser,
  PlatformUserDetail,
  PlatformUserRecord,
  PruneAuditLogsResponse,
  PublicHealth,
  ReadinessReport,
  ReactivateAccessPayload,
  SecurityEventRecord,
  SecurityOverview,
  SecuritySessionRecord,
  ServiceState,
  SubscriptionDetail,
  SubscriptionRecord,
  SuperAdminStatisticsResponse,
  SuspendAccessPayload,
  SystemHealthData,
  SystemHealthSnapshot,
  UpdateAnnouncementPayload,
  UpdateEntitlementsPayload,
  UpdateHrAdminPayload,
  UpdateOrganizationPayload,
  UpdatePlanPayload,
  UpdateSubscriptionPayload,
  UpdateUserPayload,
  UserListParams,
} from "./types";

export const SUPER_ADMIN_API_BASE = "/api/v1/super-admin";
export const SUPER_ADMIN_MAX_PAGE_SIZE = 200;

type HttpMethod = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
type QueryParams = Record<string, string | number | boolean | undefined | null>;
type UnknownRecord = Record<string, unknown>;

// ─── Primitive Helpers ───────────────────────────────────────────────────────

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function toText(value: unknown): string | null {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed === "" ? null : trimmed;
  }
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
}

function toBool(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

function toIsoTimestamp(value: unknown): string | null {
  const text = toText(value);
  if (!text) return null;
  return Number.isNaN(Date.parse(text)) ? null : text;
}

function parseMilliseconds(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const text = toText(value);
  if (!text) return null;
  const match = /^(\d+(?:\.\d+)?)\s*ms$/i.exec(text);
  return match ? Number(match[1]) : null;
}

function extractMessage(data: unknown): string | null {
  if (!isRecord(data)) return null;
  const message = toText(data.message);
  if (message) return message;
  const detail = toText(data.detail);
  if (detail) return detail;
  return null;
}

function cleanParams(params?: QueryParams): Record<string, string | number | boolean> | undefined {
  if (!params) return undefined;
  const cleaned: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (trimmed !== "") cleaned[key] = trimmed;
    } else {
      cleaned[key] = value;
    }
  }
  return cleaned;
}

// ─── Error Handling ──────────────────────────────────────────────────────────

const SESSION_EXPIRED_MESSAGE = "Your session has expired. Please sign in again.";

export function toSuperAdminApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;

  if (axios.isAxiosError(error)) {
    const status = error.response?.status ?? 0;
    const data: unknown = error.response?.data ?? null;
    const message =
      extractMessage(data) ??
      (status === 0 ? "Unable to reach the OFC360 Super Admin API." : `Request failed with status ${status}.`);
    return new ApiError(message, status, data);
  }

  if (error instanceof Error) {
    if (/refresh/i.test(error.message)) {
      return new ApiError(SESSION_EXPIRED_MESSAGE, 401, null);
    }
    return new ApiError(error.message, 0, null);
  }

  return new ApiError("Unexpected error while contacting the OFC360 API.", 0, null);
}

function logFailure(operation: string, error: ApiError): void {
  logger.error(
    `[super-admin] ${operation} failed (${error.status === 0 ? "network" : `HTTP ${error.status}`}): ${error.message}`,
    error.data ?? "",
  );
}

function unwrapEnvelope(body: unknown, httpStatus: number): unknown {
  if (isRecord(body) && typeof body.success === "boolean" && "data" in body) {
    if (body.success === false) {
      throw new ApiError(extractMessage(body) ?? "The API reported a failure.", httpStatus, body);
    }
    return body.data;
  }
  return body;
}

async function request<T = unknown>(
  method: HttpMethod,
  path: string,
  options: { params?: QueryParams; data?: unknown } = {},
): Promise<T> {
  const url = `${SUPER_ADMIN_API_BASE}${path}`;
  try {
    const response = await apiInstance.request<T>({
      method,
      url,
      params: cleanParams(options.params),
      data: options.data,
      skipCache: true,
    });
    return unwrapEnvelope(response.data, response.status) as T;
  } catch (error) {
    const apiError = toSuperAdminApiError(error);
    logFailure(`${method} ${url}`, apiError);
    throw apiError;
  }
}

function unexpectedShape(endpoint: string, body: unknown): ApiError {
  const error = new ApiError(`Unexpected response format from ${endpoint}.`, 200, body);
  logFailure(endpoint, error);
  return error;
}

function toList(body: unknown, endpoint: string): unknown[] {
  if (Array.isArray(body)) return body;
  if (isRecord(body)) {
    for (const key of ["items", "results", "data"]) {
      const candidate = body[key];
      if (Array.isArray(candidate)) return candidate;
    }
  }
  throw unexpectedShape(endpoint, body);
}

function compact<T>(values: (T | null)[]): T[] {
  return values.filter((value): value is T => value !== null);
}

// ─── Normalizers ─────────────────────────────────────────────────────────────

export function normalizeStatistics(body: unknown): PlatformStatistics {
  if (!isRecord(body) || !isRecord(body.kpis)) {
    throw unexpectedShape("GET /super-admin/statistics", body);
  }
  const k = body.kpis;
  return {
    users: {
      total: toNumber(k.total_users),
      active: toNumber(k.active_users),
      inactive: toNumber(k.inactive_users),
      hrAdmins: toNumber(k.total_hr_admins),
      managers: toNumber(k.total_managers),
      employees: toNumber(k.total_employees),
      executives: toNumber(k.total_executives),
      itAdmins: toNumber(k.total_it_admins),
      superAdmins: toNumber(k.total_super_admins),
    },
    organizations: {
      total: toNumber(k.total_organizations),
      onboarded: toNumber(k.active_organizations),
      trial: toNumber(k.trial_organizations),
      suspended: toNumber(k.suspended_organizations),
      paid: toNumber(k.paid_organizations),
      complimentary: toNumber(k.complimentary_organizations),
      withoutSubscription: toNumber(k.free_organizations),
    },
    activeWorkforce: toNumber(k.total_workforce_managed ?? k.total_employees_count),
  };
}

export function normalizeUser(raw: unknown): PlatformUser | null {
  if (!isRecord(raw)) return null;
  const id = toText(raw.id);
  if (!id) return null;

  const organizationId = toText(raw.organization_id ?? raw.company_id ?? raw.companyId);
  const statusText = toText(raw.status)?.toLowerCase();
  const isActive =
    toBool(raw.is_active) ?? (statusText === "active" ? true : statusText === "inactive" ? false : null);

  const rawOrgName = toText(raw.company_name ?? raw.companyName ?? raw.organization);
  const orgName = organizationId ? (rawOrgName === "Global Platform" ? null : rawOrgName) : null;

  const lastLoginAt = toIsoTimestamp(raw.last_login ?? raw.lastLoginAt);
  const lastLogin = lastLoginAt ? lastLoginAt.split("T")[0] : null;

  const createdAt = toIsoTimestamp(raw.created_at ?? raw.createdAt);

  return {
    id,
    name: toText(raw.name) ?? "Platform User",
    email: toText(raw.email) ?? "",
    phone: toText(raw.phone),
    role: toText(raw.role) ?? "employee",
    organization_id: organizationId,
    organizationId,
    companyId: organizationId ?? "",
    company_id: organizationId,
    company_name: orgName,
    companyName: orgName,
    organization: orgName,
    organizationName: orgName,
    status: isActive ? "Active" : "Inactive",
    is_active: Boolean(isActive),
    isActive: Boolean(isActive),
    is_verified: toBool(raw.is_verified) ?? true,
    isVerified: toBool(raw.is_verified) ?? true,
    created_at: createdAt,
    createdAt,
    last_login: lastLoginAt,
    lastLoginAt,
    lastLogin,
  };
}

export function normalizeOrganization(raw: unknown): OrganizationRecord | null {
  if (!isRecord(raw)) return null;
  const id = toText(raw.id);
  if (!id) return null;

  const hrAdmin = isRecord(raw.hr_admin) ? raw.hr_admin : null;
  let primaryHr: PlatformHrAdminRef | null = null;
  if (hrAdmin) {
    const name = toText(hrAdmin.name);
    const email = toText(hrAdmin.email);
    const phone = toText(hrAdmin.phone);
    primaryHr = {
      name,
      email,
      ...(phone !== null ? { phone } : {}),
    };
  }

  const createdAt = toIsoTimestamp(raw.created_at ?? raw.createdAt);

  return {
    id,
    name: toText(raw.name),
    domain: toText(raw.domain),
    plan: toText(raw.plan),
    status: toText(raw.status),
    userCount: toNumber(raw.userCount ?? raw.user_count),
    employeeCount: toNumber(raw.employeeCount ?? raw.employee_count),
    primaryHrAdmin: primaryHr,
    createdAt,
  };
}

export function normalizeAuditEvent(raw: unknown): PlatformAuditEvent | null {
  if (!isRecord(raw)) return null;
  const id = toText(raw.id);
  if (!id) return null;

  const timestamp = toIsoTimestamp(raw.timestamp);
  const action = toText(raw.action);

  const rawActorEmail = toText(raw.actorEmail ?? raw.actor_email);
  const rawActor = toText(raw.actor);
  const candidateEmail = rawActorEmail ?? (rawActor && rawActor.includes("@") ? rawActor : null);
  const actorEmail = candidateEmail && candidateEmail.toLowerCase() !== "superadmin@ofc360.com" ? candidateEmail : null;

  const organizationId = toText(raw.organizationId ?? raw.organization_id ?? raw.targetCompany ?? raw.target_company);
  const detailsText = toText(raw.details);
  const details = detailsText && detailsText !== action ? detailsText : null;

  return {
    id,
    timestamp,
    actorEmail,
    action,
    organizationId,
    details,
  };
}

export function normalizeSession(raw: unknown): SecuritySessionRecord | null {
  if (!isRecord(raw)) return null;
  const id = toText(raw.id ?? raw.session_id ?? raw.sessionId);
  if (!id) return null;

  const rawName = toText(raw.userName ?? raw.user_name ?? raw.adminName ?? raw.admin_name);
  const userName = rawName && rawName !== "Administrator" ? rawName : null;

  const rawEmail = toText(raw.userEmail ?? raw.user_email ?? raw.adminEmail ?? raw.admin_email);
  const userEmail = rawEmail && rawEmail.toLowerCase() !== "admin@ofc360.com" ? rawEmail : null;

  const startedAt = toIsoTimestamp(raw.startedAt ?? raw.started_at ?? raw.loginTime ?? raw.login_time ?? raw.created_at ?? raw.createdAt);

  const result: SecuritySessionRecord = {
    id,
    userName,
    userEmail,
    startedAt,
  };

  // Preserve real backend session metadata while stripping known synthesized backend constants
  const role = toText(raw.role ?? raw.userRole ?? raw.user_role);
  if (role) result.role = role;

  const ipAddress = toText(raw.ipAddress ?? raw.ip_address);
  if (ipAddress && ipAddress !== "127.0.0.1") result.ipAddress = ipAddress;

  const location = toText(raw.location);
  if (location && location !== "Production Gateway") result.location = location;

  const browser = toText(raw.browser);
  if (browser && browser !== "Chrome / Desktop") result.browser = browser;

  const os = toText(raw.os);
  if (os && os !== "Windows / Linux") result.os = os;

  const device = toText(raw.device);
  if (device && device !== "Desktop") result.device = device;

  const lastActivity = toText(raw.lastActivity ?? raw.last_activity ?? raw.lastActivityAt ?? raw.last_activity_at);
  if (lastActivity && lastActivity !== "Active") result.lastActivity = lastActivity;

  const status = toText(raw.status);
  if (status && status !== "Active") result.status = status;

  const isCurrent = toBool(raw.isCurrentSession ?? raw.is_current_session ?? raw.isCurrent ?? raw.current);
  if (isCurrent !== null) result.isCurrentSession = isCurrent;

  return result;
}

export function normalizeSettings(body: unknown, endpoint = "GET /super-admin/settings"): PlatformSettings {
  if (!isRecord(body)) throw unexpectedShape(endpoint, body);
  const settings: PlatformSettings = {};
  for (const [key, value] of Object.entries(body)) {
    if (typeof value === "string" || typeof value === "boolean") {
      settings[key] = value;
    } else if (typeof value === "number" && Number.isFinite(value)) {
      settings[key] = value;
    }
  }
  return settings;
}

export function extractSystemHealthSnapshot(
  body: unknown,
  apiRoundTripMs: number,
  endpoint = "GET /super-admin/system-health",
): SystemHealthSnapshot {
  if (!isRecord(body)) throw unexpectedShape(endpoint, body);

  const services = Array.isArray(body.services) ? body.services : [];
  const database = services.find(
    (service) =>
      isRecord(service) && typeof (service as any).name === "string" && /postgres/i.test((service as any).name),
  ) as unknown as UnknownRecord | undefined;
  const dbStatusText = database ? toText(database.status)?.toUpperCase() : null;
  const dbStatus: ServiceState | null = dbStatusText
    ? dbStatusText === "ONLINE"
      ? "online"
      : "degraded"
    : null;

  return {
    database: {
      status: dbStatus,
      pingMs: database ? parseMilliseconds(database.latency ?? database.response_time) : null,
    },
    apiRoundTripMs,
    checkedAt: new Date().toISOString(),
  };
}

export function normalizeOrganizationDetail(raw: unknown, endpoint = "GET /super-admin/organizations/{id}"): OrganizationDetail {
  if (!isRecord(raw)) throw unexpectedShape(endpoint, raw);
  const id = toText(raw.id);
  if (!id) throw unexpectedShape(endpoint, raw);

  const mapAdmin = (entry: unknown): PlatformHrAdminRef | null => {
    if (!isRecord(entry)) return null;
    const phone = toText(entry.phone);
    return {
      ...(toText(entry.id) ? { id: toText(entry.id) ?? undefined } : {}),
      name: toText(entry.name),
      email: toText(entry.email),
      ...(phone !== null ? { phone } : {}),
    };
  };

  const hrAdmins = Array.isArray(raw.hr_admins)
    ? compact(raw.hr_admins.map(mapAdmin))
    : [];
  const sub = isRecord(raw.subscription) ? raw.subscription : {};
  const stats = isRecord(raw.stats) ? raw.stats : {};

  return {
    id,
    name: toText(raw.name) ?? "Organization",
    domain: toText(raw.domain),
    hr_admin: mapAdmin(raw.hr_admin ?? raw.primaryHrAdmin),
    primaryHrAdmin: mapAdmin(raw.primaryHrAdmin ?? raw.hr_admin),
    hr_admins: hrAdmins,
    owner: mapAdmin(raw.owner),
    subscription: {
      plan: toText(sub.plan),
      access_status: toText(sub.access_status) ?? "Unknown",
      access_type: toText(sub.access_type) ?? "Unknown",
      payment_status: toText(sub.payment_status) ?? "Unknown",
      access_source: toText(sub.access_source) ?? "Unknown",
      access_granted_by: toText(sub.access_granted_by) ?? "Unknown",
      access_granted_at: toIsoTimestamp(sub.access_granted_at),
      access_expires_at: toIsoTimestamp(sub.access_expires_at),
      access_grant_reason: toText(sub.access_grant_reason),
      mrr: toNumber(sub.mrr) ?? 0,
    },
    stats: {
      user_count: toNumber(stats.user_count) ?? 0,
      employee_count: toNumber(stats.employee_count ?? stats.employeeCount) ?? 0,
      employeeCount: toNumber(stats.employeeCount ?? stats.employee_count) ?? 0,
      total_spent: toNumber(stats.total_spent) ?? 0,
    },
    users: Array.isArray(raw.users)
      ? raw.users
          .filter(isRecord)
          .map((u) => ({
            id: toText(u.id) ?? "",
            name: toText(u.name) ?? "User",
            email: toText(u.email) ?? "",
            role: toText(u.role) ?? "employee",
            is_active: Boolean(u.is_active),
            created_at: toIsoTimestamp(u.created_at),
          }))
      : [],
    audit_logs: Array.isArray(raw.audit_logs)
      ? raw.audit_logs
          .filter(isRecord)
          .map((a) => ({
            id: toText(a.id) ?? "",
            action: toText(a.action) ?? "",
            email: toText(a.email) ?? "",
            details: toText(a.details) ?? "",
            created_at: toIsoTimestamp(a.created_at),
          }))
      : [],
  };
}

// ─── Public Health Probes (Unauthenticated) ──────────────────────────────────

function publicUrl(path: string): string {
  const base = API_BASE_URL || (typeof window !== "undefined" ? window.location.origin : "");
  return `${base}${path}`;
}

async function fetchPublicJson(path: string): Promise<{ status: number; body: unknown }> {
  const res = await fetch(publicUrl(path), {
    method: "GET",
    headers: { Accept: "application/json" },
  });
  const body = await res.json().catch(() => null);
  return {
    status: res.status,
    body,
  };
}

// ─── Filter Helpers ──────────────────────────────────────────────────────────

export function isTestOrDummyUser(_user: PlatformUser): boolean {
  return false;
}

export function isTestOrDummyOrganization(_org: PlatformOrganization): boolean {
  return false;
}

// ─── Central Super Admin API Client ──────────────────────────────────────────

export const superAdminApi = {
  // ─── 1. Dashboard & Statistics ───
  /** GET /api/v1/super-admin/statistics (or /dashboard) */
  async getSuperAdminStatistics(): Promise<SuperAdminStatisticsResponse> {
    const raw = await request<SuperAdminStatisticsResponse>("GET", "/statistics");
    return raw;
  },

  /** GET /api/v1/super-admin/statistics normalized for legacy consumers */
  async getStatistics(): Promise<PlatformStatistics> {
    const raw = await request("GET", "/statistics");
    return normalizeStatistics(raw);
  },

  // ─── 2. Organizations ───
  /** GET /api/v1/super-admin/organizations */
  async listOrganizations(params?: OrganizationListParams): Promise<OrganizationRecord[]> {
    const queryParams: QueryParams = {
      page: params?.page,
      page_size: params?.pageSize ?? params?.page_size,
      search: params?.search,
      status:
        params?.status ??
        (params?.onboarding === "complete" ? "active" : params?.onboarding === "pending" ? "trial" : undefined),
      access_status: params?.access_status,
      plan: params?.plan,
    };
    const body = await request("GET", "/organizations", { params: queryParams });
    const list = toList(body, "GET /super-admin/organizations");
    return compact(list.map(normalizeOrganization));
  },

  /** GET /api/v1/super-admin/organizations/{org_id} */
  async getOrganization(orgId: string): Promise<OrganizationDetail> {
    const raw = await request<unknown>("GET", `/organizations/${encodeURIComponent(orgId)}`);
    return normalizeOrganizationDetail(raw, `GET /super-admin/organizations/${orgId}`);
  },

  /** POST /api/v1/super-admin/organizations */
  async createOrganization(payload: CreateOrganizationPayload): Promise<OrganizationRecord> {
    const raw = await request<unknown>("POST", "/organizations", { data: payload });
    const normalized = normalizeOrganization(raw);
    if (!normalized) throw new ApiError("Failed to normalize created organization response.", 500, raw);
    return normalized;
  },

  /** PATCH/PUT /api/v1/super-admin/organizations/{org_id} */
  async updateOrganization(
    orgId: string,
    payload: UpdateOrganizationPayload,
  ): Promise<{ success: boolean; message: string }> {
    return request<{ success: boolean; message: string }>(
      "PATCH",
      `/organizations/${encodeURIComponent(orgId)}`,
      { data: payload },
    );
  },

  /** DELETE /api/v1/super-admin/organizations/{org_id} */
  async deleteOrganization(orgId: string): Promise<{ success: boolean; message: string }> {
    return request<{ success: boolean; message: string }>(
      "DELETE",
      `/organizations/${encodeURIComponent(orgId)}`,
    );
  },

  /** POST /api/v1/super-admin/organizations/{org_id}/access/grant */
  async grantOrganizationAccess(
    orgId: string,
    payload?: GrantAccessPayload,
  ): Promise<{ success: boolean; message: string }> {
    return request<{ success: boolean; message: string }>(
      "POST",
      `/organizations/${encodeURIComponent(orgId)}/access/grant`,
      { data: payload ?? {} },
    );
  },

  /** POST /api/v1/super-admin/organizations/{org_id}/access/extend */
  async extendOrganizationAccess(
    orgId: string,
    payload?: ExtendAccessPayload,
  ): Promise<{ success: boolean; message: string }> {
    return request<{ success: boolean; message: string }>(
      "POST",
      `/organizations/${encodeURIComponent(orgId)}/access/extend`,
      { data: payload ?? {} },
    );
  },

  /** POST /api/v1/super-admin/organizations/{org_id}/access/suspend */
  async suspendOrganization(
    orgId: string,
    payload?: SuspendAccessPayload,
  ): Promise<{ success: boolean; message: string }> {
    return request<{ success: boolean; message: string }>(
      "POST",
      `/organizations/${encodeURIComponent(orgId)}/access/suspend`,
      { data: payload ?? {} },
    );
  },

  /** POST /api/v1/super-admin/organizations/{org_id}/access/cancel */
  async cancelOrganization(
    orgId: string,
    payload?: CancelAccessPayload,
  ): Promise<{ success: boolean; message: string }> {
    return request<{ success: boolean; message: string }>(
      "POST",
      `/organizations/${encodeURIComponent(orgId)}/access/cancel`,
      { data: payload ?? {} },
    );
  },

  /** POST /api/v1/super-admin/organizations/{org_id}/access/reactivate */
  async reactivateOrganization(
    orgId: string,
    payload?: ReactivateAccessPayload,
  ): Promise<{ success: boolean; message: string }> {
    return request<{ success: boolean; message: string }>(
      "POST",
      `/organizations/${encodeURIComponent(orgId)}/access/reactivate`,
      { data: payload ?? {} },
    );
  },

  // ─── 3. Platform Users ───
  /** GET /api/v1/super-admin/users */
  async listPlatformUsers(params?: UserListParams): Promise<PlatformUserRecord[]> {
    const queryParams: QueryParams = {
      page: params?.page,
      page_size: params?.pageSize ?? params?.page_size,
      search: params?.search,
      role: params?.role,
      status: params?.status,
      organization_id: params?.organizationId ?? params?.organization_id,
    };
    const body = await request("GET", "/users", { params: queryParams });
    const list = toList(body, "GET /super-admin/users");
    return compact(list.map(normalizeUser));
  },

  /** Backward-compatible alias */
  async listUsers(params?: UserListParams): Promise<PlatformUser[]> {
    return this.listPlatformUsers(params);
  },

  /** GET /api/v1/super-admin/users/{user_id} */
  async getPlatformUser(userId: string): Promise<PlatformUserDetail> {
    return request<PlatformUserDetail>("GET", `/users/${encodeURIComponent(userId)}`);
  },

  /** POST /api/v1/super-admin/users */
  async createPlatformUser(payload: CreateUserPayload): Promise<PlatformUserRecord> {
    const raw = await request<unknown>("POST", "/users", { data: payload });
    const normalized = normalizeUser(raw);
    if (!normalized) throw new ApiError("Failed to normalize created user response.", 500, raw);
    return normalized;
  },

  /** PATCH/PUT /api/v1/super-admin/users/{user_id} */
  async updatePlatformUser(
    userId: string,
    payload: UpdateUserPayload,
  ): Promise<{ success: boolean; message: string }> {
    return request<{ success: boolean; message: string }>(
      "PATCH",
      `/users/${encodeURIComponent(userId)}`,
      { data: payload },
    );
  },

  /** DELETE /api/v1/super-admin/users/{user_id} */
  async deletePlatformUser(userId: string): Promise<{ success: boolean; message: string }> {
    return request<{ success: boolean; message: string }>(
      "DELETE",
      `/users/${encodeURIComponent(userId)}`,
    );
  },

  /** POST /api/v1/super-admin/users/{user_id}/activate */
  async activatePlatformUser(userId: string): Promise<{ success: boolean; message: string }> {
    return request<{ success: boolean; message: string }>(
      "POST",
      `/users/${encodeURIComponent(userId)}/activate`,
    );
  },

  /** POST /api/v1/super-admin/users/{user_id}/deactivate */
  async deactivatePlatformUser(userId: string): Promise<{ success: boolean; message: string }> {
    return request<{ success: boolean; message: string }>(
      "POST",
      `/users/${encodeURIComponent(userId)}/deactivate`,
    );
  },

  /** POST /api/v1/super-admin/users/{user_id}/toggle-status */
  async togglePlatformUserStatus(
    userId: string,
  ): Promise<{ success: boolean; is_active: boolean; message: string }> {
    return request<{ success: boolean; is_active: boolean; message: string }>(
      "POST",
      `/users/${encodeURIComponent(userId)}/toggle-status`,
    );
  },

  /** POST /api/v1/super-admin/users/{user_id}/reset-password */
  async resetPlatformUserPassword(userId: string): Promise<{ success: boolean; message: string }> {
    return request<{ success: boolean; message: string }>(
      "POST",
      `/users/${encodeURIComponent(userId)}/reset-password`,
    );
  },

  /** Helper forwarding to activate/deactivate */
  async setUserActive(userId: string, active: boolean): Promise<string | null> {
    const res = active
      ? await this.activatePlatformUser(userId)
      : await this.deactivatePlatformUser(userId);
    return res.message ?? (active ? "User activated." : "User deactivated.");
  },

  // ─── 4. HR Admins ───
  /** GET /api/v1/super-admin/hr-admins */
  async listHrAdmins(params?: { search?: string; status?: string }): Promise<HrAdminRecord[]> {
    const body = await request("GET", "/hr-admins", { params });
    const list = toList(body, "GET /super-admin/hr-admins");
    return compact(list.map(normalizeUser));
  },

  /** POST /api/v1/super-admin/hr-admins */
  async createHrAdmin(payload: CreateHrAdminPayload): Promise<HrAdminRecord> {
    const raw = await request<unknown>("POST", "/hr-admins", { data: payload });
    const normalized = normalizeUser(raw);
    if (!normalized) throw new ApiError("Failed to normalize HR admin response.", 500, raw);
    return normalized;
  },

  /** PATCH /api/v1/super-admin/hr-admins/{admin_id} */
  async updateHrAdmin(
    adminId: string,
    payload: UpdateHrAdminPayload,
  ): Promise<{ success: boolean; message: string }> {
    return request<{ success: boolean; message: string }>(
      "PATCH",
      `/hr-admins/${encodeURIComponent(adminId)}`,
      { data: payload },
    );
  },

  /** DELETE /api/v1/super-admin/hr-admins/{admin_id} */
  async deleteHrAdmin(adminId: string): Promise<{ success: boolean; message: string }> {
    return request<{ success: boolean; message: string }>(
      "DELETE",
      `/hr-admins/${encodeURIComponent(adminId)}`,
    );
  },

  /** POST /api/v1/super-admin/hr-admins/{admin_id}/assign */
  async assignHrAdmin(
    adminId: string,
    payload: { companyId: string },
  ): Promise<{ success: boolean; message: string }> {
    return request<{ success: boolean; message: string }>(
      "POST",
      `/hr-admins/${encodeURIComponent(adminId)}/assign`,
      { data: payload },
    );
  },

  /** POST /api/v1/super-admin/hr-admins/{admin_id}/remove-org */
  async removeHrAdminOrganization(adminId: string): Promise<{ success: boolean; message: string }> {
    return request<{ success: boolean; message: string }>(
      "POST",
      `/hr-admins/${encodeURIComponent(adminId)}/remove-org`,
    );
  },

  // ─── 5. Subscriptions ───
  /** GET /api/v1/super-admin/subscriptions */
  async listSubscriptions(): Promise<SubscriptionRecord[]> {
    const body = await request("GET", "/subscriptions");
    return toList(body, "GET /super-admin/subscriptions") as SubscriptionRecord[];
  },

  /** GET /api/v1/super-admin/subscriptions/{sub_id} */
  async getSubscription(subId: string): Promise<SubscriptionDetail> {
    return request<SubscriptionDetail>("GET", `/subscriptions/${encodeURIComponent(subId)}`);
  },

  /** PATCH /api/v1/super-admin/subscriptions/{sub_or_org_id} */
  async updateSubscription(
    subOrOrgId: string,
    payload: UpdateSubscriptionPayload,
  ): Promise<{ success: boolean; message: string }> {
    return request<{ success: boolean; message: string }>(
      "PATCH",
      `/subscriptions/${encodeURIComponent(subOrOrgId)}`,
      { data: payload },
    );
  },

  // ─── 6. Plans ───
  /** GET /api/v1/super-admin/plans */
  async listPlans(): Promise<PlanRecord[]> {
    const body = await request("GET", "/plans");
    return toList(body, "GET /super-admin/plans") as PlanRecord[];
  },

  /** POST /api/v1/super-admin/plans */
  async createPlan(
    payload: CreatePlanPayload,
  ): Promise<{ success: boolean; plan: PlanRecord; message: string }> {
    return request<{ success: boolean; plan: PlanRecord; message: string }>("POST", "/plans", {
      data: payload,
    });
  },

  /** PATCH /api/v1/super-admin/plans/{plan_id} */
  async updatePlan(
    planId: string,
    payload: UpdatePlanPayload,
  ): Promise<{ success: boolean; message: string }> {
    return request<{ success: boolean; message: string }>(
      "PATCH",
      `/plans/${encodeURIComponent(planId)}`,
      { data: payload },
    );
  },

  /** DELETE /api/v1/super-admin/plans/{plan_id} */
  async deletePlan(planId: string): Promise<{ success: boolean; message: string }> {
    return request<{ success: boolean; message: string }>(
      "DELETE",
      `/plans/${encodeURIComponent(planId)}`,
    );
  },

  // ─── 7. Entitlements ───
  /** GET /api/v1/super-admin/entitlements */
  async getEntitlements(): Promise<EntitlementsData> {
    return request<EntitlementsData>("GET", "/entitlements");
  },

  /** PUT/PATCH /api/v1/super-admin/entitlements */
  async updateEntitlements(
    payload: UpdateEntitlementsPayload,
  ): Promise<{ success: boolean; message: string }> {
    return request<{ success: boolean; message: string }>("PUT", "/entitlements", { data: payload });
  },

  // ─── 8. Billing & Payments ───
  /** GET /api/v1/super-admin/billing */
  async listBilling(): Promise<BillingRecord[]> {
    const body = await request("GET", "/billing");
    return toList(body, "GET /super-admin/billing") as BillingRecord[];
  },

  /** GET /api/v1/super-admin/payments */
  async listPayments(): Promise<BillingRecord[]> {
    const body = await request("GET", "/payments");
    return toList(body, "GET /super-admin/payments") as BillingRecord[];
  },

  // ─── 9. Security ───
  /** GET /api/v1/super-admin/security */
  async getSecurityOverview(): Promise<SecurityOverview> {
    return request<SecurityOverview>("GET", "/security");
  },

  /** GET /api/v1/super-admin/security/events */
  async listSecurityEvents(): Promise<SecurityEventRecord[]> {
    const body = await request("GET", "/security/events");
    return toList(body, "GET /super-admin/security/events") as SecurityEventRecord[];
  },

  /** GET /api/v1/super-admin/security/alerts */
  async listSecurityAlerts(): Promise<SecurityEventRecord[]> {
    const body = await request("GET", "/security/alerts");
    return toList(body, "GET /super-admin/security/alerts") as SecurityEventRecord[];
  },

  /** POST /api/v1/super-admin/security/events/{event_id}/resolve */
  async resolveSecurityEvent(eventId: string): Promise<{ success: boolean; message: string }> {
    return request<{ success: boolean; message: string }>(
      "POST",
      `/security/events/${encodeURIComponent(eventId)}/resolve`,
    );
  },

  /** POST /api/v1/super-admin/security/block-ip */
  async blockIp(ip: string): Promise<{ success: boolean; message: string }> {
    return request<{ success: boolean; message: string }>("POST", "/security/block-ip", {
      data: { ip },
    });
  },

  /** POST /api/v1/super-admin/security/unblock-ip */
  async unblockIp(ip: string): Promise<{ success: boolean; message: string }> {
    return request<{ success: boolean; message: string }>("POST", "/security/unblock-ip", {
      data: { ip },
    });
  },

  /** GET /api/v1/super-admin/security/sessions */
  async listActiveSessions(): Promise<SecuritySessionRecord[]> {
    const body = await request("GET", "/security/sessions");
    const list = toList(body, "GET /super-admin/security/sessions");
    return compact(list.map(normalizeSession));
  },

  /** POST /api/v1/super-admin/security/sessions/{session_id}/terminate */
  async terminateSession(sessionId: string): Promise<{ success: boolean; message: string }> {
    return request<{ success: boolean; message: string }>(
      "POST",
      `/security/sessions/${encodeURIComponent(sessionId)}/terminate`,
    );
  },

  /** POST /api/v1/super-admin/security/sessions/terminate-all */
  async terminateAllSessions(): Promise<{ success: boolean; message: string }> {
    return request<{ success: boolean; message: string }>("POST", "/security/sessions/terminate-all");
  },

  // ─── 10. Audit Logs ───
  /** GET /api/v1/super-admin/audit-logs */
  async listAuditLogs(params?: AuditLogListParams): Promise<AuditLogRecord[]> {
    const queryParams: QueryParams = {
      page: params?.page,
      page_size: params?.pageSize ?? params?.page_size,
      search: params?.search,
      action: params?.action,
    };
    const body = await request("GET", "/audit-logs", { params: queryParams });
    const list = toList(body, "GET /super-admin/audit-logs");
    return compact(list.map(normalizeAuditEvent));
  },

  /** Alias for existing audit logs call */
  async listAuditEvents(params?: AuditLogListParams): Promise<PlatformAuditEvent[]> {
    return this.listAuditLogs(params);
  },

  /** DELETE /api/v1/super-admin/audit-logs */
  async pruneAuditLogs(): Promise<PruneAuditLogsResponse> {
    return request<PruneAuditLogsResponse>("DELETE", "/audit-logs");
  },

  // ─── 11. System Health ───
  /** GET /api/v1/super-admin/system-health */
  async getRawSystemHealth(): Promise<SystemHealthData> {
    return request<SystemHealthData>("GET", "/system-health");
  },

  /** GET /api/v1/super-admin/system-health with browser latency snapshot */
  async getSystemHealth(): Promise<SystemHealthSnapshot> {
    const startedAt = performance.now();
    const body = await request<SystemHealthData>("GET", "/system-health");
    const apiRoundTripMs = Math.max(0, Math.round(performance.now() - startedAt));
    return extractSystemHealthSnapshot(body, apiRoundTripMs);
  },

  /** GET /health (public) */
  async getPublicHealth(): Promise<PublicHealth> {
    const { status, body } = await fetchPublicJson("/health");
    if (status < 200 || status >= 300 || !isRecord(body)) {
      const error = new ApiError(extractMessage(body) ?? `Health check failed with status ${status}.`, status, body);
      logFailure("GET /health", error);
      throw error;
    }
    return {
      status: toText(body.status),
      database: toText(body.database),
      appName: toText(body.app),
      version: toText(body.version),
      environment: toText(body.environment),
    };
  },

  /** GET /health/ready (public) */
  async getReadiness(): Promise<ReadinessReport> {
    const { status, body } = await fetchPublicJson("/health/ready");
    if ((status !== 200 && status !== 503) || !isRecord(body)) {
      const error = new ApiError(
        extractMessage(body) ?? `Readiness check failed with status ${status}.`,
        status,
        body,
      );
      logFailure("GET /health/ready", error);
      throw error;
    }

    const llm = isRecord(body.llm) ? body.llm : null;
    const providers: LlmProviderHealth[] =
      llm && isRecord(llm.providers)
        ? Object.entries(llm.providers)
            .filter((entry): entry is [string, boolean] => typeof entry[1] === "boolean")
            .map(([name, healthy]) => ({ name, healthy }))
        : [];

    return {
      ready: toBool(body.ready),
      database: toText(body.database),
      llm: llm
        ? {
            healthy: toBool(llm.healthy),
            providers,
            healthyCount: toNumber(llm.healthy_count),
            totalCount: toNumber(llm.total_count),
          }
        : null,
      httpStatus: status,
    };
  },

  // ─── 12. Settings ───
  /** GET /api/v1/super-admin/settings */
  async getPlatformSettings(): Promise<PlatformSettings> {
    return normalizeSettings(await request("GET", "/settings"));
  },

  /** Alias */
  async getSettings(): Promise<PlatformSettings> {
    return this.getPlatformSettings();
  },

  /** PATCH/PUT /api/v1/super-admin/settings */
  async updatePlatformSettings(changes: PlatformSettings): Promise<PlatformSettings> {
    const body = await request("PATCH", "/settings", { data: changes });
    if (isRecord(body) && isRecord(body.settings)) {
      return normalizeSettings(body.settings, "PATCH /super-admin/settings");
    }
    throw unexpectedShape("PATCH /super-admin/settings", body);
  },

  /** Alias */
  async updateSettings(changes: PlatformSettings): Promise<PlatformSettings> {
    return this.updatePlatformSettings(changes);
  },

  // ─── 13. Onboarding ───
  /** GET /api/v1/super-admin/onboarding */
  async listOnboarding(): Promise<OnboardingRecord[]> {
    const body = await request("GET", "/onboarding");
    return toList(body, "GET /super-admin/onboarding") as OnboardingRecord[];
  },

  /** GET /api/v1/super-admin/onboarding/{org_id} */
  async getOrganizationOnboarding(orgId: string): Promise<OnboardingDetail> {
    return request<OnboardingDetail>("GET", `/onboarding/${encodeURIComponent(orgId)}`);
  },

  /** POST /api/v1/super-admin/onboarding/{org_id}/fast-track */
  async fastTrackOnboarding(orgId: string): Promise<{ success: boolean; message: string }> {
    return request<{ success: boolean; message: string }>(
      "POST",
      `/onboarding/${encodeURIComponent(orgId)}/fast-track`,
    );
  },

  // ─── 14. Analytics ───
  /** GET /api/v1/super-admin/analytics */
  async getPlatformAnalytics(): Promise<PlatformAnalyticsData> {
    return request<PlatformAnalyticsData>("GET", "/analytics");
  },

  /** GET /api/v1/super-admin/analytics/ai-usage */
  async getAiUsage(): Promise<AiUsageData> {
    return request<AiUsageData>("GET", "/analytics/ai-usage");
  },

  // ─── 15. Announcements ───
  /** GET /api/v1/super-admin/announcements */
  async listAnnouncements(): Promise<AnnouncementRecord[]> {
    const body = await request("GET", "/announcements");
    return toList(body, "GET /super-admin/announcements") as AnnouncementRecord[];
  },

  /** POST /api/v1/super-admin/announcements */
  async createAnnouncement(
    payload: CreateAnnouncementPayload,
  ): Promise<{ success: boolean; announcement: AnnouncementRecord; message: string }> {
    return request<{ success: boolean; announcement: AnnouncementRecord; message: string }>(
      "POST",
      "/announcements",
      { data: payload },
    );
  },

  /** PATCH /api/v1/super-admin/announcements/{ann_id} */
  async updateAnnouncement(
    annId: string,
    payload: UpdateAnnouncementPayload,
  ): Promise<{ success: boolean; announcement: AnnouncementRecord }> {
    return request<{ success: boolean; announcement: AnnouncementRecord }>(
      "PATCH",
      `/announcements/${encodeURIComponent(annId)}`,
      { data: payload },
    );
  },

  /** DELETE /api/v1/super-admin/announcements/{ann_id} */
  async deleteAnnouncement(annId: string): Promise<{ success: boolean; message: string }> {
    return request<{ success: boolean; message: string }>(
      "DELETE",
      `/announcements/${encodeURIComponent(annId)}`,
    );
  },
};

/**
 * Walks a paginated list endpoint until it is exhausted or `maxRecords` is reached.
 */
export async function collectAllPages<T>(
  fetchPage: (page: number, pageSize: number) => Promise<T[]>,
  maxRecords: number,
  pageSize: number = SUPER_ADMIN_MAX_PAGE_SIZE,
): Promise<CollectedRecords<T>> {
  const items: T[] = [];
  const maxPages = Math.max(1, Math.ceil(maxRecords / pageSize));

  for (let page = 1; page <= maxPages; page += 1) {
    const batch = await fetchPage(page, pageSize);
    items.push(...batch);
    if (batch.length < pageSize) {
      return { items, truncated: false };
    }
  }

  const probe = await fetchPage(maxPages * pageSize + 1, 1);
  return { items, truncated: probe.length > 0 };
}

export type SuperAdminApi = typeof superAdminApi;
export default superAdminApi;
