import type { QueryClient } from "@tanstack/react-query";
import { connectQueryKeys } from "../connectQueryKeys";
import { isTempMessageId, reconcileMessages } from "../connectApi";
import type { Channel, DirectConversation, Message } from "../types";

export interface CachedMessagesData {
  items: Message[];
  hasMore: boolean;
}

const processedUnreadMessageIds = new Set<string>();
const MAX_UNREAD_DEDUPE_SIZE = 500;

export function resetUnreadDedupeCacheForTests(): void {
  processedUnreadMessageIds.clear();
}

function recordUnreadHandled(messageId: string): boolean {
  if (!messageId || isTempMessageId(messageId)) return false;
  if (processedUnreadMessageIds.has(messageId)) return false;
  processedUnreadMessageIds.add(messageId);
  if (processedUnreadMessageIds.size > MAX_UNREAD_DEDUPE_SIZE) {
    const oldest = processedUnreadMessageIds.values().next().value;
    if (oldest) processedUnreadMessageIds.delete(oldest);
  }
  return true;
}

export function getMessagePreviewText(msg: Pick<Message, "content" | "attachments">): string {
  const trimmed = msg.content.trim();
  if (trimmed.length > 0) return trimmed.slice(0, 200);
  if (msg.attachments && msg.attachments.length > 0) {
    return "[Attachment]";
  }
  return "[Message]";
}

export function upsertMessageInCache(
  queryClient: QueryClient,
  targetType: "dm" | "channel",
  targetId: string,
  incoming: Message
): void {
  const key =
    targetType === "dm"
      ? connectQueryKeys.dmMessages(targetId)
      : connectQueryKeys.channelMessages(targetId);

  queryClient.setQueryData<CachedMessagesData>(key, (prev) => {
    if (!prev) {
      return {
        items: reconcileMessages([], [incoming]),
        hasMore: false,
      };
    }
    return {
      items: reconcileMessages(prev.items, [incoming]),
      hasMore: prev.hasMore,
    };
  });
}

export function markOptimisticMessageFailedInCache(
  queryClient: QueryClient,
  targetType: "dm" | "channel",
  targetId: string,
  clientMessageId: string,
  errorMessage?: string
): void {
  const key =
    targetType === "dm"
      ? connectQueryKeys.dmMessages(targetId)
      : connectQueryKeys.channelMessages(targetId);

  queryClient.setQueryData<CachedMessagesData>(key, (prev) => {
    if (!prev) return prev;
    return {
      ...prev,
      items: prev.items.map((msg) => {
        const matches =
          msg.clientMessageId === clientMessageId || msg.id === `temp-${clientMessageId}`;
        if (!matches) return msg;
        // If server/WS already confirmed this message, never mark it failed
        if (!isTempMessageId(msg.id)) return msg;
        return {
          ...msg,
          status: "failed",
          errorMessage: errorMessage || "Message could not be sent.",
        };
      }),
    };
  });
}

export function markOptimisticMessageRetryingInCache(
  queryClient: QueryClient,
  targetType: "dm" | "channel",
  targetId: string,
  clientMessageId: string
): void {
  const key =
    targetType === "dm"
      ? connectQueryKeys.dmMessages(targetId)
      : connectQueryKeys.channelMessages(targetId);

  queryClient.setQueryData<CachedMessagesData>(key, (prev) => {
    if (!prev) return prev;
    return {
      ...prev,
      items: prev.items.map((msg) => {
        const matches =
          msg.clientMessageId === clientMessageId || msg.id === `temp-${clientMessageId}`;
        if (!matches || !isTempMessageId(msg.id)) return msg;
        return {
          ...msg,
          status: "sending",
          errorMessage: null,
        };
      }),
    };
  });
}

export function updateConversationSidebarOnMessage(
  queryClient: QueryClient,
  conversationId: string,
  message: Message,
  options: { isActive: boolean; isOwnMessage: boolean }
): boolean {
  let foundConversation = false;
  const shouldIncrementUnread =
    !options.isActive && !options.isOwnMessage && recordUnreadHandled(message.id);

  queryClient.setQueryData<DirectConversation[]>(connectQueryKeys.conversations(), (prev) => {
    if (!prev) return prev;
    const idx = prev.findIndex((c) => c.id === conversationId);
    if (idx === -1) return prev;
    foundConversation = true;
    const existing = prev[idx];
    const updated: DirectConversation = {
      ...existing,
      lastMessage: {
        content: getMessagePreviewText(message),
        createdAt: message.createdAt,
        senderId: message.senderId,
      },
      unreadCount: options.isActive
        ? 0
        : shouldIncrementUnread
        ? (existing.unreadCount || 0) + 1
        : existing.unreadCount || 0,
      updatedAt: message.createdAt,
    };
    const next = [updated, ...prev.slice(0, idx), ...prev.slice(idx + 1)];
    return next;
  });

  return foundConversation;
}

export function updateChannelSidebarOnMessage(
  queryClient: QueryClient,
  channelId: string,
  message: Message,
  options: { isActive: boolean; isOwnMessage: boolean }
): boolean {
  let foundChannel = false;
  const shouldIncrementUnread =
    !options.isActive && !options.isOwnMessage && recordUnreadHandled(message.id);

  queryClient.setQueryData<Channel[]>(connectQueryKeys.channels(), (prev) => {
    if (!prev) return prev;
    const idx = prev.findIndex((c) => c.id === channelId);
    if (idx === -1) return prev;
    foundChannel = true;
    const existing = prev[idx];
    const updated: Channel = {
      ...existing,
      unreadCount: options.isActive
        ? 0
        : shouldIncrementUnread
        ? (existing.unreadCount || 0) + 1
        : existing.unreadCount || 0,
      updatedAt: message.createdAt,
    };
    return [...prev.slice(0, idx), updated, ...prev.slice(idx + 1)];
  });

  return foundChannel;
}

export function clearConversationUnreadInCache(
  queryClient: QueryClient,
  conversationId: string
): void {
  queryClient.setQueryData<DirectConversation[]>(connectQueryKeys.conversations(), (prev) => {
    if (!prev) return prev;
    let changed = false;
    const next = prev.map((c) => {
      if (c.id === conversationId && c.unreadCount !== 0) {
        changed = true;
        return { ...c, unreadCount: 0 };
      }
      return c;
    });
    return changed ? next : prev;
  });
}

export function clearChannelUnreadInCache(
  queryClient: QueryClient,
  channelId: string
): void {
  queryClient.setQueryData<Channel[]>(connectQueryKeys.channels(), (prev) => {
    if (!prev) return prev;
    let changed = false;
    const next = prev.map((c) => {
      if (c.id === channelId && c.unreadCount !== 0) {
        changed = true;
        return { ...c, unreadCount: 0 };
      }
      return c;
    });
    return changed ? next : prev;
  });
}

export function applyIncomingMessageToCache(
  queryClient: QueryClient,
  message: Message,
  options: {
    currentUserId?: string;
    activeType?: "dm" | "channel" | null;
    activeId?: string | null;
  } = {}
): { needsConversationRefetch: boolean; needsChannelRefetch: boolean } {
  const isOwnMessage = Boolean(
    options.currentUserId && String(message.senderId) === String(options.currentUserId)
  );

  // Thread reply: update thread cache & parent message replyCount rather than root message list
  if (message.parentMessageId) {
    queryClient.setQueryData<Message[]>(
      connectQueryKeys.threadMessages(message.parentMessageId),
      (prev) => (prev ? reconcileMessages(prev, [message]) : [message])
    );

    const targetKey = message.conversationId
      ? connectQueryKeys.dmMessages(message.conversationId)
      : message.channelId
      ? connectQueryKeys.channelMessages(message.channelId)
      : null;

    if (targetKey) {
      queryClient.setQueryData<CachedMessagesData>(targetKey, (prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          items: prev.items.map((m) =>
            m.id === message.parentMessageId ? { ...m, replyCount: (m.replyCount || 0) + 1 } : m
          ),
        };
      });
    }
    return { needsConversationRefetch: false, needsChannelRefetch: false };
  }

  if (message.conversationId) {
    const key = connectQueryKeys.dmMessages(message.conversationId);
    const existingCache = queryClient.getQueryData<CachedMessagesData>(key);
    const isActive =
      options.activeType === "dm" && options.activeId === message.conversationId;
    if (existingCache || isActive) {
      upsertMessageInCache(queryClient, "dm", message.conversationId, message);
    }
    const found = updateConversationSidebarOnMessage(
      queryClient,
      message.conversationId,
      message,
      { isActive, isOwnMessage }
    );
    return { needsConversationRefetch: !found, needsChannelRefetch: false };
  }

  if (message.channelId) {
    const key = connectQueryKeys.channelMessages(message.channelId);
    const existingCache = queryClient.getQueryData<CachedMessagesData>(key);
    const isActive =
      options.activeType === "channel" && options.activeId === message.channelId;
    if (existingCache || isActive) {
      upsertMessageInCache(queryClient, "channel", message.channelId, message);
    }
    const found = updateChannelSidebarOnMessage(queryClient, message.channelId, message, {
      isActive,
      isOwnMessage,
    });
    return { needsConversationRefetch: false, needsChannelRefetch: !found };
  }

  return { needsConversationRefetch: false, needsChannelRefetch: false };
}

export function applyReactionToCache(
  queryClient: QueryClient,
  payload: Record<string, unknown>
): void {
  const messageId = String(payload.message_id ?? payload.messageId ?? "");
  if (!messageId) return;
  const rawReactions = Array.isArray(payload.reactions) ? payload.reactions : [];
  const reactions = rawReactions
    .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === "object"))
    .map((r) => ({
      emoji: String(r.emoji || ""),
      count: Number(r.count || 1),
      userIds: Array.isArray(r.user_ids || r.userIds || r.users)
        ? ((r.user_ids || r.userIds || r.users) as unknown[]).map(String)
        : [],
    }));

  const convId = payload.conversation_id ?? payload.conversationId;
  const chanId = payload.channel_id ?? payload.channelId;
  const targetKey = convId
    ? connectQueryKeys.dmMessages(String(convId))
    : chanId
    ? connectQueryKeys.channelMessages(String(chanId))
    : null;

  if (!targetKey) return;
  queryClient.setQueryData<CachedMessagesData>(targetKey, (prev) => {
    if (!prev) return prev;
    return {
      ...prev,
      items: prev.items.map((m) => (m.id === messageId ? { ...m, reactions } : m)),
    };
  });
}

export function applyMessageDeletedToCache(
  queryClient: QueryClient,
  payload: Record<string, unknown>
): void {
  const messageId = String(payload.message_id ?? payload.messageId ?? "");
  if (!messageId) return;
  const convId = payload.conversation_id ?? payload.conversationId;
  const chanId = payload.channel_id ?? payload.channelId;
  const targetKey = convId
    ? connectQueryKeys.dmMessages(String(convId))
    : chanId
    ? connectQueryKeys.channelMessages(String(chanId))
    : null;

  if (!targetKey) return;
  queryClient.setQueryData<CachedMessagesData>(targetKey, (prev) => {
    if (!prev) return prev;
    return {
      ...prev,
      items: prev.items.filter((m) => m.id !== messageId),
    };
  });
}
