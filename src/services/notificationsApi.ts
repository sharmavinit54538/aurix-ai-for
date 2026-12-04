import axios from "axios";
import { z } from "zod";
import apiInstance from "@/api/apiInstance";

// ─────────────────────────────────────────────────────────────
// 1. Core Zod Schemas & Types
// ─────────────────────────────────────────────────────────────

export const NotificationPrioritySchema = z.enum(["low", "normal", "high", "critical"]);
export type NotificationPriority = z.infer<typeof NotificationPrioritySchema>;

export const NotificationCategorySchema = z.enum([
  "announcements",
  "attendance",
  "leave",
  "payroll",
  "documents",
  "assets",
  "recruitment",
  "onboarding_exit",
  "approvals",
  "security",
  "system",
  "ai_insights",
]);
export type NotificationCategory = z.infer<typeof NotificationCategorySchema> | (string & {});

export const NotificationModuleSchema = z.enum([
  "announcements",
  "core_hr",
  "workforce",
  "payroll",
  "recruitment",
  "security",
  "compliance",
  "system",
]);
export type NotificationModule = z.infer<typeof NotificationModuleSchema> | (string & {});

export const NotificationActorSchema = z.object({
  id: z.string(),
  name: z.string().optional(),
  avatarUrl: z.string().url().optional(),
  role: z.string().optional(),
});
export type NotificationActor = z.infer<typeof NotificationActorSchema>;

export const NotificationEntitySchema = z.object({
  type: z.string(),
  id: z.string(),
});
export type NotificationEntity = z.infer<typeof NotificationEntitySchema>;

export const NotificationSchema = z.object({
  id: z.string(),
  type: z.string(),
  category: z.string(),
  module: z.string(),
  priority: NotificationPrioritySchema,
  title: z.string().max(200),
  body: z.string().max(1000),
  link: z.string(),
  entity: NotificationEntitySchema.optional(),
  actor: NotificationActorSchema.optional(),
  metadata: z.record(z.unknown()).optional(),
  dedupeKey: z.string().optional(),
  createdAt: z.string(),
  readAt: z.string().nullable().optional(),
  archivedAt: z.string().nullable().optional(),
  expiresAt: z.string().nullable().optional(),
});

export interface NotificationItem extends z.infer<typeof NotificationSchema> {
  message?: string;
  is_read?: boolean;
  read?: boolean;
  created_at?: string;
  action_url?: string | null;
}

export const NotificationListResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    items: z.array(NotificationSchema),
    nextCursor: z.string().nullable(),
    hasMore: z.boolean(),
    totalUnread: z.number().int().nonnegative().optional(),
  }),
});

export const UnreadCountResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    total: z.number().int().nonnegative(),
    byCategory: z.record(z.string(), z.number().int().nonnegative()).optional(),
  }),
});

// ─────────────────────────────────────────────────────────────
// 2. Query Params & Response Interfaces
// ─────────────────────────────────────────────────────────────

export interface NotificationListParams {
  cursor?: string | null;
  page?: number;
  limit?: number;
  unread?: boolean;
  unread_only?: boolean;
  category?: string;
  priority?: string;
  module?: string;
  type?: string;
  includeArchived?: boolean;
}

export interface NotificationListData {
  items: NotificationItem[];
  nextCursor: string | null;
  hasMore: boolean;
  totalUnread?: number;
}

export interface UnreadCountData {
  total: number;
  byCategory?: Record<string, number>;
}

// ─────────────────────────────────────────────────────────────
// 3. Helper Functions
// ─────────────────────────────────────────────────────────────

function extractData<T>(res: unknown, fallback?: T): T {
  const r = res as { data?: unknown; status?: number; headers?: unknown } | undefined;
  const body =
    r?.data !== undefined && (r?.status !== undefined || r?.headers !== undefined) ? r.data : res;

  if (body == null) return fallback as T;

  if (typeof body === "object") {
    const b = body as Record<string, unknown>;
    if ("data" in b && b.data !== undefined) return b.data as T;
    if ("result" in b && b.result !== undefined) return b.result as T;
  }

  return (body ?? fallback) as T;
}

function normalizePriority(raw: unknown): NotificationPriority {
  const p = String(raw ?? "normal").toLowerCase();
  if (p === "low" || p === "normal" || p === "high" || p === "critical") return p;
  if (p === "medium") return "normal";
  return "normal";
}

function normalizeNotificationItem(raw: unknown, idx: number): NotificationItem {
  const n = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const createdAt = String(n.createdAt ?? n.created_at ?? new Date().toISOString());
  const rawReadAt =
    n.readAt !== undefined
      ? (n.readAt as string | null)
      : n.read_at !== undefined
        ? (n.read_at as string | null)
        : n.is_read === true || n.read === true
          ? createdAt
          : null;
  const archivedAt =
    n.archivedAt !== undefined
      ? (n.archivedAt as string | null)
      : n.archived_at !== undefined
        ? (n.archived_at as string | null)
        : null;
  const bodyText = String(n.body ?? n.message ?? "");
  const linkText = String(n.link ?? n.action_url ?? "");

  return {
    id: String(n.id ?? `notif-${idx}`),
    type: String(n.type ?? "info"),
    category: String(n.category ?? "system").toLowerCase(),
    module: String(n.module ?? "system").toLowerCase(),
    priority: normalizePriority(n.priority),
    title: String(n.title ?? "Notification"),
    body: bodyText,
    message: bodyText,
    link: linkText,
    action_url: linkText || null,
    entity: n.entity as NotificationEntity | undefined,
    actor: n.actor as NotificationActor | undefined,
    metadata: n.metadata as Record<string, unknown> | undefined,
    dedupeKey: typeof n.dedupeKey === "string" ? n.dedupeKey : undefined,
    createdAt,
    created_at: createdAt,
    readAt: rawReadAt,
    is_read: Boolean(rawReadAt),
    read: Boolean(rawReadAt),
    archivedAt,
    expiresAt: (n.expiresAt as string | null | undefined) ?? null,
  };
}

// ─────────────────────────────────────────────────────────────
// 4. Notifications API Client & Circuit Breaker
// ─────────────────────────────────────────────────────────────

// Session-level circuit breaker for /notifications/unread-count 404/5xx
let unreadCount404Breaker = false;
let hasLogged404Once = false;

export function isUnreadCountCircuitBroken(): boolean {
  return unreadCount404Breaker;
}

export function resetUnreadCountCircuitBreaker(): void {
  unreadCount404Breaker = false;
  hasLogged404Once = false;
}

export const getNotifications = async (
  params?: NotificationListParams,
): Promise<NotificationListData> => {
  const normalizedParams = params
    ? {
        ...params,
        unread: params.unread ?? params.unread_only,
      }
    : undefined;

  const res = await apiInstance.get("/notifications", { params: normalizedParams });
  const raw = extractData<unknown>(res, {
    items: [],
    nextCursor: null,
    hasMore: false,
    totalUnread: 0,
  });

  if (Array.isArray(raw)) {
    const items = raw.map((item, idx) => normalizeNotificationItem(item, idx));
    return {
      items,
      nextCursor: null,
      hasMore: false,
      totalUnread: items.filter((item) => !item.readAt && !item.archivedAt).length,
    };
  }

  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const rawItems = Array.isArray(obj.items)
    ? obj.items
    : Array.isArray(obj.notifications)
      ? obj.notifications
      : [];
  const items = rawItems.map((item, idx) => normalizeNotificationItem(item, idx));

  const rawUnread = obj.totalUnread ?? obj.unread_count ?? obj.total_unread;
  const totalUnread =
    typeof rawUnread === "number"
      ? rawUnread
      : items.filter((item) => !item.readAt && !item.archivedAt).length;

  return {
    items,
    nextCursor: (obj.nextCursor ?? obj.next_cursor ?? null) as string | null,
    hasMore: Boolean(obj.hasMore ?? obj.has_more ?? false),
    totalUnread,
  };
};

export const getUnreadCount = async (): Promise<UnreadCountData> => {
  if (unreadCount404Breaker) {
    const err = new Error("Unread count endpoint unavailable (circuit broken)");
    (err as Error & { status?: number }).status = 404;
    throw err;
  }

  try {
    const res = await apiInstance.get("/notifications/unread-count");
    const data = extractData<Record<string, unknown>>(res, { total: 0, byCategory: {} });
    const rawTotal = data?.total ?? data?.unread_count ?? data?.totalUnread ?? data?.count ?? 0;
    const total = Number.isFinite(Number(rawTotal)) ? Number(rawTotal) : 0;
    const byCategory = (data?.byCategory ?? data?.by_category ?? {}) as Record<string, number>;
    return {
      total,
      byCategory,
    };
  } catch (err: unknown) {
    const errWithStatus = err as { response?: { status?: number }; status?: number };
    const status = axios.isAxiosError(err) ? err.response?.status : errWithStatus?.response?.status ?? errWithStatus?.status;
    if (status === 404 || status === 501 || (status !== undefined && status >= 500)) {
      unreadCount404Breaker = true;
      if (!hasLogged404Once) {
        hasLogged404Once = true;
        console.warn(
          `[Notifications] GET /notifications/unread-count returned ${status}. Circuit breaker tripped: polling disabled for this session. Deriving unread count from list.`,
        );
      }
      const breakerErr = new Error(`Unread count endpoint unavailable (${status})`);
      (breakerErr as Error & { status?: number }).status = status;
      throw breakerErr;
    }
    throw err;
  }
};

export const markRead = async (id: string): Promise<{ id: string; readAt: string | null }> => {
  const res = await apiInstance.post(`/notifications/${id}/read`, {});
  return extractData<{ id: string; readAt: string | null }>(res, {
    id,
    readAt: new Date().toISOString(),
  });
};

export const markUnread = async (id: string): Promise<{ id: string; readAt: null }> => {
  const res = await apiInstance.post(`/notifications/${id}/unread`, {});
  return extractData<{ id: string; readAt: null }>(res, { id, readAt: null });
};

export const archive = async (id: string): Promise<{ id: string; archivedAt: string | null }> => {
  const res = await apiInstance.post(`/notifications/${id}/archive`, {});
  return extractData<{ id: string; archivedAt: string | null }>(res, {
    id,
    archivedAt: new Date().toISOString(),
  });
};

export const bulkMarkRead = async (
  ids: string[],
): Promise<{ updatedCount: number; readAt: string | null }> => {
  const res = await apiInstance.post("/notifications/read", { ids });
  return extractData<{ updatedCount: number; readAt: string | null }>(res, {
    updatedCount: ids.length,
    readAt: new Date().toISOString(),
  });
};

export const markAllRead = async (
  category?: string,
): Promise<{ updatedCount: number; readAt: string | null }> => {
  const res = await apiInstance.post("/notifications/read-all", category ? { category } : {});
  return extractData<{ updatedCount: number; readAt: string | null }>(res, {
    updatedCount: 0,
    readAt: new Date().toISOString(),
  });
};

export const deleteNotification = async (id: string) => {
  const res = await apiInstance.delete(`/notifications/${id}`);
  return res.data?.data ?? res.data ?? { success: true };
};

export const notificationsApi = {
  getNotifications,
  list: getNotifications,
  getUnreadCount,
  markRead,
  markAsRead: markRead,
  markUnread,
  archive,
  bulkMarkRead,
  markAllRead,
  markAllAsRead: markAllRead,
  deleteNotification,
  resetUnreadCountCircuitBreaker,
};

export default notificationsApi;
