import apiInstance from "@/api/apiInstance";
import { triggerAuthenticatedFileAction, fetchAuthenticatedFileBlob } from "@/api/authenticatedFile";
import type {
  Announcement,
  AnnouncementAttachment,
  AnnouncementAuditLogEntry,
  AnnouncementCategory,
  AnnouncementCreateInput,
  AnnouncementDashboardView,
  AnnouncementEngagementReport,
  AnnouncementListParams,
  AnnouncementPermissionsInfo,
  AnnouncementStats,
  AnnouncementUpdateInput,
  AudiencePreviewRequest,
  AudiencePreviewResponse,
  PaginatedAnnouncementsResponse,
} from "@/features/announcements/types";

function unwrap<T>(res: { data?: any }): T {
  const payload = res?.data;
  if (payload && typeof payload === "object" && "success" in payload) {
    if (payload.success === false) {
      throw Object.assign(new Error(payload.message || "Request failed"), {
        response: { data: payload },
      });
    }
    return payload.data as T;
  }
  if (payload && typeof payload === "object" && "data" in payload) {
    return payload.data as T;
  }
  return payload as T;
}

export interface ParsedApiValidationError {
  message: string;
  fieldErrors: Record<string, string>;
}

export function parseAnnouncementApiError(
  error: unknown,
  fallbackMessage = "Operation failed. Please check your input and try again.",
): ParsedApiValidationError {
  const fieldErrors: Record<string, string> = {};
  const errObj = error as {
    message?: string;
    response?: {
      data?: {
        message?: string;
        detail?: string | Array<{ loc?: unknown[]; msg?: string }>;
        errors?: Array<{ field?: string | null; message?: string }> | Record<string, string>;
      };
    };
  };

  const data = errObj?.response?.data;
  if (Array.isArray(data?.errors)) {
    for (const entry of data.errors) {
      if (entry?.field && entry?.message) {
        fieldErrors[entry.field] = entry.message;
      }
    }
  } else if (data?.errors && typeof data.errors === "object") {
    for (const [k, v] of Object.entries(data.errors)) {
      if (typeof v === "string" && v.trim()) {
        fieldErrors[k] = v;
      }
    }
  }

  if (Array.isArray(data?.detail)) {
    for (const item of data.detail) {
      const loc = Array.isArray(item?.loc) ? item.loc : [];
      const key = String(loc[loc.length - 1] ?? "");
      if (key && key !== "body" && item?.msg) {
        fieldErrors[key] = item.msg;
      }
    }
  }

  const firstFieldMsg = Object.values(fieldErrors)[0];
  const detailStr = typeof data?.detail === "string" ? data.detail : undefined;
  const message =
    (data?.message && data.message !== "Validation failed." ? data.message : undefined) ||
    detailStr ||
    firstFieldMsg ||
    data?.message ||
    errObj?.message ||
    fallbackMessage;

  return { message, fieldErrors };
}

function normalizePaginatedResponse(
  raw: unknown,
  params?: AnnouncementListParams,
): PaginatedAnnouncementsResponse {
  if (Array.isArray(raw)) {
    const page = params?.page ?? 1;
    const limit = params?.limit ?? 20;
    return {
      items: raw as Announcement[],
      pagination: {
        page,
        limit,
        total: raw.length,
        total_pages: 1,
        has_next: false,
        has_prev: page > 1,
      },
      unread_count: (raw as Announcement[]).filter((a) => a.is_read === false).length,
      pending_acknowledgment_count: (raw as Announcement[]).filter((a) => a.pending_acknowledgment).length,
      organization_timezone: (raw[0] as Announcement | undefined)?.organization_timezone || "Asia/Kolkata",
    };
  }
  const obj = (raw ?? {}) as Partial<PaginatedAnnouncementsResponse>;
  const items = Array.isArray(obj.items) ? obj.items : [];
  const page = obj.pagination?.page ?? params?.page ?? 1;
  const limit = obj.pagination?.limit ?? params?.limit ?? 20;
  const total = obj.pagination?.total ?? items.length;
  const totalPages = obj.pagination?.total_pages ?? Math.max(1, Math.ceil(total / limit));
  return {
    items,
    pagination: {
      page,
      limit,
      total,
      total_pages: totalPages,
      has_next: obj.pagination?.has_next ?? page < totalPages,
      has_prev: obj.pagination?.has_prev ?? page > 1,
    },
    unread_count: Number(obj.unread_count ?? 0),
    pending_acknowledgment_count: Number(obj.pending_acknowledgment_count ?? 0),
    organization_timezone: obj.organization_timezone || "Asia/Kolkata",
  };
}

export const announcementsApi = {
  getPermissions: async (config?: { signal?: AbortSignal }): Promise<AnnouncementPermissionsInfo> => {
    const res = await apiInstance.get("/announcements/permissions", { signal: config?.signal });
    return unwrap<AnnouncementPermissionsInfo>(res);
  },

  getStats: async (manageMode = false, config?: { signal?: AbortSignal }): Promise<AnnouncementStats> => {
    const res = await apiInstance.get("/announcements/stats", {
      params: { manage_mode: manageMode },
      signal: config?.signal,
    });
    return unwrap<AnnouncementStats>(res);
  },

  getUnreadCount: async (config?: { signal?: AbortSignal }): Promise<{ unread_count: number; pending_acknowledgments_count: number }> => {
    const res = await apiInstance.get("/announcements/unread-count", { signal: config?.signal });
    return unwrap<{ unread_count: number; pending_acknowledgments_count: number }>(res);
  },

  markAllRead: async (): Promise<{ marked_read_count: number; unread_count: number }> => {
    const res = await apiInstance.post("/announcements/read-all");
    return unwrap<{ marked_read_count: number; unread_count: number }>(res);
  },

  previewAudience: async (payload: AudiencePreviewRequest): Promise<AudiencePreviewResponse> => {
    const res = await apiInstance.post("/announcements/preview-audience", payload);
    return unwrap<AudiencePreviewResponse>(res);
  },

  getDashboard: async (config?: { signal?: AbortSignal }): Promise<AnnouncementDashboardView> => {
    const res = await apiInstance.get("/announcements/dashboard", { signal: config?.signal });
    return unwrap<AnnouncementDashboardView>(res);
  },

  getCategories: async (includeInactive = false, config?: { signal?: AbortSignal }): Promise<AnnouncementCategory[]> => {
    const res = await apiInstance.get("/announcements/categories", {
      params: { include_inactive: includeInactive },
      signal: config?.signal,
    });
    const list = unwrap<AnnouncementCategory[]>(res);
    return Array.isArray(list) ? list : [];
  },

  createCategory: async (payload: { name: string; description?: string | null; color?: string | null; sort_order?: number }): Promise<AnnouncementCategory> => {
    const res = await apiInstance.post("/announcements/categories", payload);
    return unwrap<AnnouncementCategory>(res);
  },

  updateCategory: async (
    id: string,
    payload: { name?: string; description?: string | null; color?: string | null; is_active?: boolean; sort_order?: number },
  ): Promise<AnnouncementCategory> => {
    const res = await apiInstance.patch(`/announcements/categories/${id}`, payload);
    return unwrap<AnnouncementCategory>(res);
  },

  deleteCategory: async (id: string): Promise<void> => {
    await apiInstance.delete(`/announcements/categories/${id}`);
  },

  getAnnouncements: async (
    params?: AnnouncementListParams,
    config?: { signal?: AbortSignal },
  ): Promise<PaginatedAnnouncementsResponse> => {
    const res = await apiInstance.get("/announcements", {
      params,
      signal: config?.signal,
    });
    return normalizePaginatedResponse(unwrap<unknown>(res), params);
  },

  getAnnouncement: async (
    id: string,
    markRead = false,
    config?: { signal?: AbortSignal },
  ): Promise<Announcement> => {
    const res = await apiInstance.get(`/announcements/${id}`, {
      params: markRead ? { mark_read: true } : undefined,
      signal: config?.signal,
    });
    return unwrap<Announcement>(res);
  },

  createAnnouncement: async (payload: AnnouncementCreateInput): Promise<Announcement> => {
    const res = await apiInstance.post("/announcements", payload);
    return unwrap<Announcement>(res);
  },

  updateAnnouncement: async (id: string, payload: AnnouncementUpdateInput): Promise<Announcement> => {
    const res = await apiInstance.patch(`/announcements/${id}`, payload);
    return unwrap<Announcement>(res);
  },

  deleteAnnouncement: async (id: string): Promise<void> => {
    await apiInstance.delete(`/announcements/${id}`);
  },

  publishAnnouncement: async (id: string): Promise<Announcement> => {
    const res = await apiInstance.patch(`/announcements/${id}/publish`);
    return unwrap<Announcement>(res);
  },

  scheduleAnnouncement: async (
    id: string,
    payload: { publish_at: string; expires_at?: string | null; send_in_app_notification?: boolean },
  ): Promise<Announcement> => {
    const res = await apiInstance.patch(`/announcements/${id}/schedule`, payload);
    return unwrap<Announcement>(res);
  },

  cancelSchedule: async (id: string): Promise<Announcement> => {
    const res = await apiInstance.patch(`/announcements/${id}/cancel-schedule`);
    return unwrap<Announcement>(res);
  },

  unpublishAnnouncement: async (id: string): Promise<Announcement> => {
    const res = await apiInstance.patch(`/announcements/${id}/unpublish`);
    return unwrap<Announcement>(res);
  },

  archiveAnnouncement: async (id: string): Promise<Announcement> => {
    const res = await apiInstance.patch(`/announcements/${id}/archive`);
    return unwrap<Announcement>(res);
  },

  restoreAnnouncement: async (id: string): Promise<Announcement> => {
    const res = await apiInstance.patch(`/announcements/${id}/restore`);
    return unwrap<Announcement>(res);
  },

  pinAnnouncement: async (id: string, isPinned = true): Promise<Announcement> => {
    const res = await apiInstance.patch(`/announcements/${id}/pin`, { is_pinned: isPinned });
    return unwrap<Announcement>(res);
  },

  markAsRead: async (id: string): Promise<Announcement> => {
    const res = await apiInstance.patch(`/announcements/${id}/read`);
    return unwrap<Announcement>(res);
  },

  markAsUnread: async (id: string): Promise<Announcement> => {
    const res = await apiInstance.patch(`/announcements/${id}/unread`);
    return unwrap<Announcement>(res);
  },

  acknowledgeAnnouncement: async (id: string, note?: string | null): Promise<Announcement> => {
    const res = await apiInstance.post(`/announcements/${id}/acknowledge`, note ? { note } : {});
    return unwrap<Announcement>(res);
  },

  uploadAttachment: async (annId: string, file: File): Promise<AnnouncementAttachment> => {
    const formData = new FormData();
    formData.append("file", file);
    const res = await apiInstance.post(`/announcements/${annId}/attachments`, formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return unwrap<AnnouncementAttachment>(res);
  },

  deleteAttachment: async (annId: string, attachmentId: string): Promise<void> => {
    await apiInstance.delete(`/announcements/${annId}/attachments/${attachmentId}`);
  },

  downloadAttachment: async (
    annId: string,
    attachmentId: string,
    filename: string,
    inline = false,
  ): Promise<void> => {
    const url = `/announcements/${annId}/attachments/${attachmentId}/download${inline ? "?inline=true" : ""}`;
    await triggerAuthenticatedFileAction({
      url,
      mode: inline ? "preview" : "download",
      fileName: filename,
    });
  },

  fetchAttachmentBlob: async (annId: string, attachmentId: string, inline = true) => {
    const url = `/announcements/${annId}/attachments/${attachmentId}/download${inline ? "?inline=true" : ""}`;
    return fetchAuthenticatedFileBlob(url);
  },

  getEngagementReport: async (id: string, config?: { signal?: AbortSignal }): Promise<AnnouncementEngagementReport> => {
    const res = await apiInstance.get(`/announcements/${id}/engagement`, { signal: config?.signal });
    return unwrap<AnnouncementEngagementReport>(res);
  },

  getAuditLogs: async (id: string, config?: { signal?: AbortSignal }): Promise<AnnouncementAuditLogEntry[]> => {
    const res = await apiInstance.get(`/announcements/${id}/audit-logs`, { signal: config?.signal });
    const list = unwrap<AnnouncementAuditLogEntry[]>(res);
    return Array.isArray(list) ? list : [];
  },
};

export default announcementsApi;
