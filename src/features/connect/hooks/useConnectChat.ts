import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { aurix } from "@/lib/aurix-store";
import {
  connectApi,
  generateClientMessageId,
  isTempMessageId,
  mapMessage,
  reconcileMessages,
} from "../connectApi";
import { connectQueryKeys } from "../connectQueryKeys";
import { realtimeClient, useRealtimeStatus } from "../services/realtimeClient";
import {
  applyIncomingMessageToCache,
  applyMessageDeletedToCache,
  applyReactionToCache,
  clearChannelUnreadInCache,
  clearConversationUnreadInCache,
  markOptimisticMessageFailedInCache,
  markOptimisticMessageRetryingInCache,
  updateChannelSidebarOnMessage,
  updateConversationSidebarOnMessage,
  upsertMessageInCache,
  type CachedMessagesData,
} from "../utils/connectCacheSync";
import type { Channel, DirectConversation, Message, MessageSendInput } from "../types";

const POLL_FALLBACK_INTERVAL_MS = 4000;

function extractApiErrorMessage(err: unknown): string {
  const axiosErr = err as {
    response?: { data?: { message?: string; detail?: string } };
    message?: string;
  };
  return (
    axiosErr?.response?.data?.message ||
    axiosErr?.response?.data?.detail ||
    axiosErr?.message ||
    "Failed to send message."
  );
}

export function useConnectSidebarData() {
  const realtimeStatus = useRealtimeStatus();
  const pollInterval = realtimeStatus === "open" ? false : POLL_FALLBACK_INTERVAL_MS;

  const channelsQuery = useQuery<Channel[]>({
    queryKey: connectQueryKeys.channels(),
    queryFn: () => connectApi.listChannels(),
    staleTime: 30_000,
    refetchInterval: pollInterval,
  });

  const conversationsQuery = useQuery<DirectConversation[]>({
    queryKey: connectQueryKeys.conversations(),
    queryFn: () => connectApi.listConversations(),
    staleTime: 30_000,
    refetchInterval: pollInterval,
  });

  return {
    channels: channelsQuery.data ?? [],
    conversations: conversationsQuery.data ?? [],
    isLoading: channelsQuery.isLoading || conversationsQuery.isLoading,
    isError: Boolean(channelsQuery.isError || conversationsQuery.isError),
    refetchAll: async () => {
      await Promise.all([channelsQuery.refetch(), conversationsQuery.refetch()]);
    },
  };
}

export function useConnectGlobalRealtimeSync(activeTarget: {
  type: "dm" | "channel" | null;
  id: string | null;
}) {
  const queryClient = useQueryClient();
  const activeTargetRef = useRef(activeTarget);
  activeTargetRef.current = activeTarget;

  useEffect(() => {
    realtimeClient.connect();

    const unbindMessage = realtimeClient.on<Record<string, unknown>>(
      "message.created",
      (rawPayload) => {
        if (!rawPayload || typeof rawPayload !== "object") return;
        const msg = mapMessage(rawPayload);
        if (!msg.id) return;

        const currentUserId = aurix.get().user?.id ? String(aurix.get().user.id) : undefined;
        const currentTarget = activeTargetRef.current;

        const { needsConversationRefetch, needsChannelRefetch } = applyIncomingMessageToCache(
          queryClient,
          msg,
          {
            currentUserId,
            activeType: currentTarget.type,
            activeId: currentTarget.id,
          }
        );

        if (needsConversationRefetch && msg.conversationId) {
          void queryClient.invalidateQueries({ queryKey: connectQueryKeys.conversations() });
        }
        if (needsChannelRefetch && msg.channelId) {
          void queryClient.invalidateQueries({ queryKey: connectQueryKeys.channels() });
        }

        // Keep backend read cursor in sync when user is actively reading this chat
        const isOwnMessage = Boolean(currentUserId && String(msg.senderId) === currentUserId);
        if (!isOwnMessage && !msg.parentMessageId) {
          if (
            currentTarget.type === "dm" &&
            msg.conversationId &&
            msg.conversationId === currentTarget.id
          ) {
            connectApi.markConversationRead?.(msg.conversationId).catch(() => {});
          } else if (
            currentTarget.type === "channel" &&
            msg.channelId &&
            msg.channelId === currentTarget.id
          ) {
            connectApi.markChannelRead?.(msg.channelId).catch(() => {});
          }
        }
      }
    );

    const unbindReaction = realtimeClient.on<Record<string, unknown>>(
      "message.reaction",
      (payload) => {
        if (payload && typeof payload === "object") {
          applyReactionToCache(queryClient, payload);
        }
      }
    );

    const unbindDeleted = realtimeClient.on<Record<string, unknown>>(
      "message.deleted",
      (payload) => {
        if (payload && typeof payload === "object") {
          applyMessageDeletedToCache(queryClient, payload);
        }
      }
    );

    const unbindThreadReply = realtimeClient.on<Record<string, unknown>>(
      "thread.reply_created",
      (payload) => {
        if (!payload || typeof payload !== "object") return;
        const parentId = String(payload.parent_message_id ?? payload.parentMessageId ?? "");
        const replyRaw =
          payload.reply && typeof payload.reply === "object"
            ? (payload.reply as Record<string, unknown>)
            : null;
        if (replyRaw) {
          const replyMsg = mapMessage(replyRaw);
          if (parentId) {
            queryClient.setQueryData<Message[]>(
              connectQueryKeys.threadMessages(parentId),
              (prev) => (prev ? reconcileMessages(prev, [replyMsg]) : [replyMsg])
            );
          }
        }
        const convId = payload.conversation_id ?? payload.conversationId;
        const chanId = payload.channel_id ?? payload.channelId;
        const threadCount = payload.thread_count ?? payload.threadCount;
        const targetKey = convId
          ? connectQueryKeys.dmMessages(String(convId))
          : chanId
          ? connectQueryKeys.channelMessages(String(chanId))
          : null;
        if (targetKey && parentId && typeof threadCount === "number") {
          queryClient.setQueryData<CachedMessagesData>(targetKey, (prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              items: prev.items.map((m) =>
                m.id === parentId ? { ...m, replyCount: threadCount } : m
              ),
            };
          });
        }
      }
    );

    const unbindConvRead = realtimeClient.on<Record<string, unknown>>(
      "conversation.read",
      (payload) => {
        const cid = payload?.conversation_id ?? payload?.conversationId;
        if (cid) {
          clearConversationUnreadInCache(queryClient, String(cid));
        }
      }
    );

    const unbindChanRead = realtimeClient.on<Record<string, unknown>>(
      "channel.read",
      (payload) => {
        const chId = payload?.channel_id ?? payload?.channelId;
        if (chId) {
          clearChannelUnreadInCache(queryClient, String(chId));
        }
      }
    );

    const unbindPresence = realtimeClient.on("user.presence", () => {
      void queryClient.invalidateQueries({ queryKey: connectQueryKeys.conversations() });
    });

    const unbindReconnect = realtimeClient.onReconnect(() => {
      void queryClient.invalidateQueries({ queryKey: connectQueryKeys.conversations() });
      void queryClient.invalidateQueries({ queryKey: connectQueryKeys.channels() });
    });

    return () => {
      unbindMessage();
      unbindReaction();
      unbindDeleted();
      unbindThreadReply();
      unbindConvRead();
      unbindChanRead();
      unbindPresence();
      unbindReconnect();
    };
  }, [queryClient]);
}

export function useChatMessages(options: {
  targetType: "dm" | "channel";
  targetId: string;
}) {
  const { targetType, targetId } = options;
  const queryClient = useQueryClient();
  const realtimeStatus = useRealtimeStatus();
  const [loadingOlder, setLoadingOlder] = useState(false);

  const queryKey =
    targetType === "dm"
      ? connectQueryKeys.dmMessages(targetId)
      : connectQueryKeys.channelMessages(targetId);

  const messagesQuery = useQuery<CachedMessagesData>({
    queryKey,
    enabled: Boolean(targetId),
    staleTime: 15_000,
    queryFn: async () => {
      const existing = queryClient.getQueryData<CachedMessagesData>(queryKey);
      const res =
        targetType === "dm"
          ? await connectApi.getConversationMessages(targetId, { limit: 50 })
          : await connectApi.getChannelMessages(targetId, { limit: 50 });

      const merged = reconcileMessages(existing?.items || [], res.items);
      const preservedHasMore =
        existing?.items && existing.items.length > res.items.length
          ? existing.hasMore
          : res.hasMore;

      return {
        items: merged,
        hasMore: preservedHasMore,
      };
    },
  });

  // Mark conversation / channel as read when opened or when messages finish loading
  useEffect(() => {
    if (!targetId) return;
    if (targetType === "dm") {
      clearConversationUnreadInCache(queryClient, targetId);
      connectApi.markConversationRead?.(targetId).catch(() => {});
    } else {
      clearChannelUnreadInCache(queryClient, targetId);
      connectApi.markChannelRead?.(targetId).catch(() => {});
    }
  }, [targetType, targetId, queryClient]);

  // Join room subscription for channels so private & room-scoped updates always arrive
  useEffect(() => {
    if (!targetId || targetType !== "channel") return;
    const roomId = `channel:${targetId}`;
    realtimeClient.joinRoom?.(roomId);
    return () => {
      realtimeClient.leaveRoom?.(roomId);
    };
  }, [targetType, targetId]);

  // Incremental delta sync (after latest confirmed server message)
  const syncLatestMessages = useCallback(async () => {
    if (!targetId) return;
    const current = queryClient.getQueryData<CachedMessagesData>(queryKey);
    const items = current?.items || [];
    let latestServerId: string | undefined;
    for (let i = items.length - 1; i >= 0; i--) {
      if (!isTempMessageId(items[i].id) && items[i].id) {
        latestServerId = items[i].id;
        break;
      }
    }

    if (!latestServerId) {
      await queryClient.invalidateQueries({ queryKey, exact: true });
      return;
    }

    try {
      const res =
        targetType === "dm"
          ? await connectApi.getConversationMessages(targetId, {
              limit: 50,
              after: latestServerId,
            })
          : await connectApi.getChannelMessages(targetId, {
              limit: 50,
              after: latestServerId,
            });
      if (res.items.length > 0) {
        queryClient.setQueryData<CachedMessagesData>(queryKey, (prev) => {
          if (!prev) return { items: res.items, hasMore: false };
          return {
            items: reconcileMessages(prev.items, res.items),
            hasMore: prev.hasMore,
          };
        });
        const currentUserId = aurix.get().user?.id ? String(aurix.get().user.id) : undefined;
        const latestMsg = res.items[res.items.length - 1];
        const isOwn = Boolean(currentUserId && String(latestMsg.senderId) === currentUserId);
        if (targetType === "dm") {
          updateConversationSidebarOnMessage(queryClient, targetId, latestMsg, {
            isActive: true,
            isOwnMessage: isOwn,
          });
          if (!isOwn) connectApi.markConversationRead?.(targetId).catch(() => {});
        } else {
          updateChannelSidebarOnMessage(queryClient, targetId, latestMsg, {
            isActive: true,
            isOwnMessage: isOwn,
          });
          if (!isOwn) connectApi.markChannelRead?.(targetId).catch(() => {});
        }
      }
    } catch {
      // Best-effort delta sync; next tick or manual retry recovers
    }
  }, [targetId, targetType, queryClient, queryKey]);

  // Standalone WS listener (safe & idempotent alongside global sync) + Reconnect sync
  useEffect(() => {
    if (!targetId) return;
    realtimeClient.connect();

    const unbindMessage = realtimeClient.on<Record<string, unknown>>(
      "message.created",
      (rawPayload) => {
        if (!rawPayload || typeof rawPayload !== "object") return;
        const msg = mapMessage(rawPayload);
        if (!msg.id || msg.parentMessageId) return;

        const matchesTarget =
          (targetType === "dm" && msg.conversationId === targetId) ||
          (targetType === "channel" && msg.channelId === targetId);
        if (!matchesTarget) return;

        upsertMessageInCache(queryClient, targetType, targetId, msg);
      }
    );

    const unbindReaction = realtimeClient.on<Record<string, unknown>>(
      "message.reaction",
      (payload) => {
        if (!payload || typeof payload !== "object") return;
        const matches =
          (targetType === "dm" && String(payload.conversation_id ?? payload.conversationId ?? "") === targetId) ||
          (targetType === "channel" && String(payload.channel_id ?? payload.channelId ?? "") === targetId);
        if (matches) {
          applyReactionToCache(queryClient, payload);
        }
      }
    );

    const unbindDeleted = realtimeClient.on<Record<string, unknown>>(
      "message.deleted",
      (payload) => {
        if (!payload || typeof payload !== "object") return;
        const matches =
          (targetType === "dm" && String(payload.conversation_id ?? payload.conversationId ?? "") === targetId) ||
          (targetType === "channel" && String(payload.channel_id ?? payload.channelId ?? "") === targetId);
        if (matches) {
          applyMessageDeletedToCache(queryClient, payload);
        }
      }
    );

    const unbindReconnect = realtimeClient.onReconnect(() => {
      void syncLatestMessages();
    });

    return () => {
      unbindMessage();
      unbindReaction();
      unbindDeleted();
      unbindReconnect();
    };
  }, [targetType, targetId, queryClient, syncLatestMessages]);

  // Fallback polling while WebSocket is disconnected
  useEffect(() => {
    if (!targetId || realtimeStatus === "open") return;
    const timer = setInterval(() => {
      void syncLatestMessages();
    }, POLL_FALLBACK_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [targetId, realtimeStatus, syncLatestMessages]);

  const loadOlder = useCallback(async () => {
    if (!targetId || loadingOlder) return;
    const current = queryClient.getQueryData<CachedMessagesData>(queryKey);
    const items = current?.items || [];
    const oldestServerMsg = items.find((m) => !isTempMessageId(m.id) && m.id);
    if (!oldestServerMsg) return;

    setLoadingOlder(true);
    try {
      const res =
        targetType === "dm"
          ? await connectApi.getConversationMessages(targetId, {
              limit: 50,
              before: oldestServerMsg.id,
            })
          : await connectApi.getChannelMessages(targetId, {
              limit: 50,
              before: oldestServerMsg.id,
            });
      queryClient.setQueryData<CachedMessagesData>(queryKey, (prev) => {
        if (!prev) return { items: res.items, hasMore: res.hasMore };
        return {
          items: reconcileMessages(res.items, prev.items),
          hasMore: res.hasMore,
        };
      });
    } catch {
      toast.error("Failed to load earlier messages.");
    } finally {
      setLoadingOlder(false);
    }
  }, [targetId, targetType, loadingOlder, queryClient, queryKey]);

  const sendMutation = useMutation({
    mutationFn: async (vars: { input: MessageSendInput; clientMessageId: string }) => {
      const payload: MessageSendInput = {
        ...vars.input,
        clientMessageId: vars.clientMessageId,
      };
      return targetType === "dm"
        ? await connectApi.sendConversationMessage(targetId, payload)
        : await connectApi.sendChannelMessage(targetId, payload);
    },
    onSuccess: (savedMsg, vars) => {
      const normalizedSaved: Message = {
        ...savedMsg,
        clientMessageId: savedMsg.clientMessageId || vars.clientMessageId,
        conversationId: targetType === "dm" ? savedMsg.conversationId || targetId : savedMsg.conversationId,
        channelId: targetType === "channel" ? savedMsg.channelId || targetId : savedMsg.channelId,
        status: "sent",
        errorMessage: null,
      };
      upsertMessageInCache(queryClient, targetType, targetId, normalizedSaved);

      if (targetType === "dm") {
        updateConversationSidebarOnMessage(queryClient, targetId, normalizedSaved, {
          isActive: true,
          isOwnMessage: true,
        });
      } else {
        updateChannelSidebarOnMessage(queryClient, targetId, normalizedSaved, {
          isActive: true,
          isOwnMessage: true,
        });
      }
    },
    onError: (err, vars) => {
      const errMsg = extractApiErrorMessage(err);
      markOptimisticMessageFailedInCache(
        queryClient,
        targetType,
        targetId,
        vars.clientMessageId,
        errMsg
      );
      toast.error("Failed to send message. Tap Retry to send again.");
    },
  });

  const sendMessage = useCallback(
    async (input: MessageSendInput) => {
      if (!targetId) return;
      const clientMessageId = input.clientMessageId || generateClientMessageId();
      const user = aurix.get().user;
      const currentUserId = user?.id ? String(user.id) : "";
      const optimisticMsg: Message = {
        id: `temp-${clientMessageId}`,
        channelId: targetType === "channel" ? targetId : null,
        conversationId: targetType === "dm" ? targetId : null,
        conversationType: targetType,
        clientMessageId,
        parentMessageId: null,
        senderId: currentUserId,
        senderName: user?.fullName || "You",
        senderAvatar: user?.avatar ?? null,
        content: input.content,
        isPinned: false,
        isEdited: false,
        attachments: input.attachmentItems || [],
        reactions: [],
        replyCount: 0,
        createdAt: new Date().toISOString(),
        status: "sending",
        errorMessage: null,
      };

      await queryClient.cancelQueries({ queryKey, exact: true });
      upsertMessageInCache(queryClient, targetType, targetId, optimisticMsg);

      if (targetType === "dm") {
        updateConversationSidebarOnMessage(queryClient, targetId, optimisticMsg, {
          isActive: true,
          isOwnMessage: true,
        });
      } else {
        updateChannelSidebarOnMessage(queryClient, targetId, optimisticMsg, {
          isActive: true,
          isOwnMessage: true,
        });
      }

      try {
        await sendMutation.mutateAsync({ input, clientMessageId });
      } catch {
        // Handled cleanly in onError (optimistic bubble transitions to failed + toast shown)
      }
    },
    [targetId, targetType, queryClient, queryKey, sendMutation]
  );

  const retryMessage = useCallback(
    async (failedMsg: Message) => {
      if (!targetId) return;
      const clientMessageId =
        failedMsg.clientMessageId ||
        (failedMsg.id.startsWith("temp-") ? failedMsg.id.slice(5) : "") ||
        generateClientMessageId();

      markOptimisticMessageRetryingInCache(queryClient, targetType, targetId, clientMessageId);

      try {
        await sendMutation.mutateAsync({
          clientMessageId,
          input: {
            content: failedMsg.content,
            attachments: failedMsg.attachments.map((a) => a.fileId).filter(Boolean),
            attachmentItems: failedMsg.attachments,
            clientMessageId,
          },
        });
      } catch {
        // Handled cleanly in onError
      }
    },
    [targetId, targetType, queryClient, sendMutation]
  );

  const messages = messagesQuery.data?.items ?? [];
  const hasMore = messagesQuery.data?.hasMore ?? false;

  return {
    messages,
    hasMore,
    isLoading: messagesQuery.isLoading,
    isError: messagesQuery.isError,
    loadingOlder,
    realtimeStatus,
    sendMessage,
    retryMessage,
    loadOlder,
    refetch: async () => {
      await messagesQuery.refetch();
    },
  };
}
