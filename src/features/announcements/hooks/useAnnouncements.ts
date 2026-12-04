import { useEffect } from "react";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { API_BASE_URL, getAccessToken } from "@/api";
import { normalizeApiPath } from "@/api/normalizeApiPath";
import { useAurix } from "@/lib/aurix-store";
import { useAuthReady } from "@/lib/auth-bootstrap";
import { isSuperAdmin } from "@/lib/roles";
import announcementsApi from "@/services/announcementsApi";
import type {
  AnnouncementCreateInput,
  AnnouncementListParams,
  AnnouncementUpdateInput,
  AudiencePreviewRequest,
} from "@/features/announcements/types";

export const announcementKeys = {
  all: ["announcements"] as const,
  permissions: () => ["announcements", "permissions"] as const,
  lists: () => ["announcements", "list"] as const,
  list: (params: AnnouncementListParams = {}) => ["announcements", "list", params] as const,
  detail: (id: string) => ["announcements", "detail", id] as const,
  dashboard: () => ["announcements", "dashboard"] as const,
  stats: (manageMode = false) => ["announcements", "stats", { manageMode }] as const,
  unreadCount: () => ["announcements", "unread-count"] as const,
  categories: (includeInactive = false) =>
    ["announcements", "categories", { includeInactive }] as const,
  engagement: (id: string) => ["announcements", "engagement", id] as const,
  auditLogs: (id: string) => ["announcements", "audit-logs", id] as const,
};

export function invalidateAnnouncementAndNotificationCaches(
  queryClient: QueryClient,
  announcementId?: string,
) {
  queryClient.invalidateQueries({ queryKey: announcementKeys.all });
  queryClient.invalidateQueries({ queryKey: ["notifications"] });
  if (announcementId) {
    queryClient.invalidateQueries({ queryKey: announcementKeys.detail(announcementId) });
    queryClient.invalidateQueries({ queryKey: announcementKeys.engagement(announcementId) });
    queryClient.invalidateQueries({ queryKey: announcementKeys.auditLogs(announcementId) });
  }
}

export function useAuthSession() {
  const authReady = useAuthReady();
  const { user } = useAurix();
  return { authReady, user };
}

function useTenantAnnouncementAuthState() {
  const { authReady, user } = useAuthSession();
  const isPlatformAdmin = isSuperAdmin(user?.role);
  return {
    enabled: authReady && Boolean(user) && !isPlatformAdmin,
    user,
    isPlatformAdmin,
  };
}

export function useAnnouncementPermissions(options?: { enabled?: boolean }) {
  const { enabled } = useTenantAnnouncementAuthState();
  return useQuery({
    queryKey: announcementKeys.permissions(),
    queryFn: ({ signal }) => announcementsApi.getPermissions({ signal }),
    enabled: enabled && (options?.enabled ?? true),
    staleTime: 60_000,
    refetchOnWindowFocus: true,
  });
}

export function useAnnouncements(
  params: AnnouncementListParams = {},
  options?: { enabled?: boolean },
) {
  const { enabled } = useTenantAnnouncementAuthState();
  return useQuery({
    queryKey: announcementKeys.list(params),
    queryFn: ({ signal }) => announcementsApi.getAnnouncements(params, { signal }),
    enabled: enabled && (options?.enabled ?? true),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
    refetchOnWindowFocus: true,
  });
}

export function useAnnouncementDetail(
  id: string,
  options?: { markRead?: boolean; enabled?: boolean },
) {
  const { enabled } = useTenantAnnouncementAuthState();
  const markRead = options?.markRead ?? false;
  return useQuery({
    queryKey: [...announcementKeys.detail(id), { markRead }] as const,
    queryFn: ({ signal }) => announcementsApi.getAnnouncement(id, markRead, { signal }),
    enabled: enabled && Boolean(id) && (options?.enabled ?? true),
    staleTime: 15_000,
  });
}

export function useAnnouncementDashboard(options?: { enabled?: boolean }) {
  const { enabled } = useTenantAnnouncementAuthState();
  return useQuery({
    queryKey: announcementKeys.dashboard(),
    queryFn: ({ signal }) => announcementsApi.getDashboard({ signal }),
    enabled: enabled && (options?.enabled ?? true),
    staleTime: 20_000,
    refetchInterval: () =>
      typeof document !== "undefined" && document.visibilityState === "visible" ? 60_000 : false,
    refetchOnWindowFocus: true,
  });
}

export function useAnnouncementStats(manageMode = false, options?: { enabled?: boolean }) {
  const { enabled } = useTenantAnnouncementAuthState();
  return useQuery({
    queryKey: announcementKeys.stats(manageMode),
    queryFn: ({ signal }) => announcementsApi.getStats(manageMode, { signal }),
    enabled: enabled && (options?.enabled ?? true),
    staleTime: 15_000,
    refetchOnWindowFocus: true,
  });
}

export function useUnreadAnnouncementsCount(options?: { enabled?: boolean }) {
  const { enabled } = useTenantAnnouncementAuthState();
  return useQuery({
    queryKey: announcementKeys.unreadCount(),
    queryFn: ({ signal }) => announcementsApi.getUnreadCount({ signal }),
    enabled: enabled && (options?.enabled ?? true),
    staleTime: 20_000,
    refetchInterval: () =>
      typeof document !== "undefined" && document.visibilityState === "visible" ? 60_000 : false,
    refetchOnWindowFocus: true,
  });
}

export function useAnnouncementCategories(
  includeInactive = false,
  options?: { enabled?: boolean },
) {
  const { enabled } = useTenantAnnouncementAuthState();
  return useQuery({
    queryKey: announcementKeys.categories(includeInactive),
    queryFn: ({ signal }) => announcementsApi.getCategories(includeInactive, { signal }),
    enabled: enabled && (options?.enabled ?? true),
    staleTime: 60_000,
  });
}

export function useAnnouncementEngagement(id: string, options?: { enabled?: boolean }) {
  const { enabled } = useTenantAnnouncementAuthState();
  return useQuery({
    queryKey: announcementKeys.engagement(id),
    queryFn: ({ signal }) => announcementsApi.getEngagementReport(id, { signal }),
    enabled: enabled && Boolean(id) && (options?.enabled ?? true),
    staleTime: 15_000,
  });
}

export function useAnnouncementAuditLogs(id: string, options?: { enabled?: boolean }) {
  const { enabled } = useTenantAnnouncementAuthState();
  return useQuery({
    queryKey: announcementKeys.auditLogs(id),
    queryFn: ({ signal }) => announcementsApi.getAuditLogs(id, { signal }),
    enabled: enabled && Boolean(id) && (options?.enabled ?? true),
    staleTime: 15_000,
  });
}

export function useCreateAnnouncement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: AnnouncementCreateInput) => announcementsApi.createAnnouncement(payload),
    onSuccess: (created) => {
      invalidateAnnouncementAndNotificationCaches(queryClient, created?.id);
    },
  });
}

export function useUpdateAnnouncement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: AnnouncementUpdateInput }) =>
      announcementsApi.updateAnnouncement(id, data),
    onSuccess: (_res, vars) => {
      invalidateAnnouncementAndNotificationCaches(queryClient, vars.id);
    },
  });
}

export function useDeleteAnnouncement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => announcementsApi.deleteAnnouncement(id),
    onSuccess: (_res, id) => {
      invalidateAnnouncementAndNotificationCaches(queryClient, id);
    },
  });
}

export function usePublishAnnouncement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => announcementsApi.publishAnnouncement(id),
    onSuccess: (_res, id) => {
      invalidateAnnouncementAndNotificationCaches(queryClient, id);
    },
  });
}

export function useScheduleAnnouncement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      publish_at,
      expires_at,
      send_in_app_notification,
    }: {
      id: string;
      publish_at: string;
      expires_at?: string | null;
      send_in_app_notification?: boolean;
    }) =>
      announcementsApi.scheduleAnnouncement(id, {
        publish_at,
        expires_at,
        send_in_app_notification,
      }),
    onSuccess: (_res, vars) => {
      invalidateAnnouncementAndNotificationCaches(queryClient, vars.id);
    },
  });
}

export function useCancelAnnouncementSchedule() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => announcementsApi.cancelSchedule(id),
    onSuccess: (_res, id) => {
      invalidateAnnouncementAndNotificationCaches(queryClient, id);
    },
  });
}

export function useUnpublishAnnouncement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => announcementsApi.unpublishAnnouncement(id),
    onSuccess: (_res, id) => {
      invalidateAnnouncementAndNotificationCaches(queryClient, id);
    },
  });
}

export function useArchiveAnnouncement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => announcementsApi.archiveAnnouncement(id),
    onSuccess: (_res, id) => {
      invalidateAnnouncementAndNotificationCaches(queryClient, id);
    },
  });
}

export function useRestoreAnnouncement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => announcementsApi.restoreAnnouncement(id),
    onSuccess: (_res, id) => {
      invalidateAnnouncementAndNotificationCaches(queryClient, id);
    },
  });
}

export function usePinAnnouncement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, isPinned }: { id: string; isPinned: boolean }) =>
      announcementsApi.pinAnnouncement(id, isPinned),
    onSuccess: (_res, vars) => {
      invalidateAnnouncementAndNotificationCaches(queryClient, vars.id);
    },
  });
}

export function useMarkAnnouncementRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => announcementsApi.markAsRead(id),
    onSuccess: (_res, id) => {
      invalidateAnnouncementAndNotificationCaches(queryClient, id);
    },
  });
}

export function useMarkAnnouncementUnread() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => announcementsApi.markAsUnread(id),
    onSuccess: (_res, id) => {
      invalidateAnnouncementAndNotificationCaches(queryClient, id);
    },
  });
}

export function useMarkAllAnnouncementsRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => announcementsApi.markAllRead(),
    onSuccess: () => {
      invalidateAnnouncementAndNotificationCaches(queryClient);
    },
  });
}

export function useAcknowledgeAnnouncement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, note }: { id: string; note?: string | null }) =>
      announcementsApi.acknowledgeAnnouncement(id, note),
    onSuccess: (_res, vars) => {
      invalidateAnnouncementAndNotificationCaches(queryClient, vars.id);
    },
  });
}

export function usePreviewAudience() {
  return useMutation({
    mutationFn: (payload: AudiencePreviewRequest) => announcementsApi.previewAudience(payload),
  });
}

export function useUploadAnnouncementAttachment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ annId, file }: { annId: string; file: File }) =>
      announcementsApi.uploadAttachment(annId, file),
    onSuccess: (_res, vars) => {
      invalidateAnnouncementAndNotificationCaches(queryClient, vars.annId);
    },
  });
}

export function useDeleteAnnouncementAttachment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ annId, attachmentId }: { annId: string; attachmentId: string }) =>
      announcementsApi.deleteAttachment(annId, attachmentId),
    onSuccess: (_res, vars) => {
      invalidateAnnouncementAndNotificationCaches(queryClient, vars.annId);
    },
  });
}

export function useCreateAnnouncementCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: { name: string; description?: string | null; color?: string | null; sort_order?: number }) =>
      announcementsApi.createCategory(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["announcements", "categories"] });
    },
  });
}

export function useUpdateAnnouncementCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      data,
    }: {
      id: string;
      data: { name?: string; description?: string | null; color?: string | null; is_active?: boolean; sort_order?: number };
    }) => announcementsApi.updateCategory(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["announcements", "categories"] });
    },
  });
}

export function useDeleteAnnouncementCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => announcementsApi.deleteCategory(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["announcements", "categories"] });
    },
  });
}

/**
 * Real-time SSE listener using Bearer Authorization header against /notifications/stream.
 * Automatically invalidates dashboard widgets, announcement feeds, and notification bell caches
 * when new announcement events arrive, eliminating need for re-login or manual reload.
 */
export function useAnnouncementRealtimeSync() {
  const queryClient = useQueryClient();
  const { enabled } = useTenantAnnouncementAuthState();

  useEffect(() => {
    if (!enabled || typeof window === "undefined" || typeof fetch === "undefined") {
      return;
    }

    let cancelled = false;
    let controller: AbortController | null = null;
    let reconnectTimer: number | null = null;
    let backoffMs = 2_000;

    const connect = async () => {
      if (cancelled) return;
      const token = getAccessToken();
      if (!token) return;

      controller = new AbortController();
      const base = (API_BASE_URL || "").replace(/\/+$/, "");
      const streamUrl = `${base}${normalizeApiPath("/notifications/stream")}`;

      try {
        const res = await fetch(streamUrl, {
          method: "GET",
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: "text/event-stream",
          },
          signal: controller.signal,
        });

        if (!res.ok || !res.body) {
          if (res.status === 401 || res.status === 403) {
            return;
          }
          throw new Error(`SSE status ${res.status}`);
        }

        backoffMs = 2_000;
        const reader = res.body.getReader();
        const decoder = new TextDecoder("utf-8");
        let buffer = "";

        while (!cancelled) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split("\n\n");
          buffer = frames.pop() ?? "";

          for (const frame of frames) {
            const dataLines = frame
              .split("\n")
              .filter((line) => line.startsWith("data:"))
              .map((line) => line.slice(5).trim());
            if (dataLines.length === 0) continue;

            try {
              const payload = JSON.parse(dataLines.join("\n")) as Record<string, unknown>;
              const data = (payload.data ?? payload) as Record<string, unknown>;
              const cat = String(data.category ?? "").toLowerCase();
              const mod = String(data.module ?? "").toLowerCase();
              const typ = String(data.type ?? "").toUpperCase();
              const entityType = String(data.entityType ?? data.entity_type ?? "").toLowerCase();

              if (
                cat === "announcements" ||
                mod === "announcements" ||
                entityType === "announcement" ||
                typ.includes("ANNOUNCEMENT")
              ) {
                invalidateAnnouncementAndNotificationCaches(queryClient);
              } else {
                queryClient.invalidateQueries({ queryKey: ["notifications"] });
              }
            } catch {
              // Ignore heartbeat/comment frames
            }
          }
        }
      } catch (err: unknown) {
        if (cancelled) return;
        const name = (err as { name?: string })?.name;
        if (name === "AbortError") return;
      }

      if (!cancelled) {
        reconnectTimer = window.setTimeout(() => {
          backoffMs = Math.min(backoffMs * 2, 30_000);
          void connect();
        }, backoffMs);
      }
    };

    void connect();

    return () => {
      cancelled = true;
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      if (controller) {
        controller.abort();
      }
    };
  }, [enabled, queryClient]);
}
