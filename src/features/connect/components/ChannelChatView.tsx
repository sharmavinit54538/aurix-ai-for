import { useEffect, useState, useRef, useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { connectApi } from "../connectApi";
import { connectQueryKeys } from "../connectQueryKeys";
import { useChatMessages, useConnectSidebarData } from "../hooks/useConnectChat";
import { realtimeClient } from "../services/realtimeClient";
import { soundService } from "../services/soundService";
import type { Channel, Message, MessageSendInput } from "../types";
import type { CachedMessagesData } from "../utils/connectCacheSync";
import { MessageItem } from "./MessageItem";
import { MessageComposer } from "./MessageComposer";
import { ThreadSidebar } from "./ThreadSidebar";
import {
  formatDateSeparator,
  isSameCalendarDay,
  shouldGroupWithPrevious,
} from "../utils/messageFeed";
import {
  ArrowLeft,
  Hash,
  Lock,
  Users,
  Archive,
  LogOut,
  Loader2,
  ChevronDown,
  MoreVertical,
  Info,
  X,
  AlertCircle,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import { useNavigate } from "@tanstack/react-router";
import { useAurix } from "@/lib/aurix-store";

interface ChannelChatViewProps {
  channelId: string;
}

export function ChannelChatView({ channelId }: ChannelChatViewProps) {
  const queryClient = useQueryClient();
  const { channels } = useConnectSidebarData();
  const sidebarChannel = channels.find((c) => c.id === channelId) ?? null;

  const channelQuery = useQuery<Channel>({
    queryKey: connectQueryKeys.channelDetail(channelId),
    queryFn: () => connectApi.getChannel(channelId),
    enabled: Boolean(channelId),
    staleTime: 30_000,
  });
  const channel = channelQuery.data ?? sidebarChannel;

  const {
    messages,
    hasMore,
    isLoading,
    isError,
    loadingOlder,
    sendMessage,
    retryMessage,
    loadOlder,
    refetch,
  } = useChatMessages({ targetType: "channel", targetId: channelId });

  const [activeThreadMessage, setActiveThreadMessage] = useState<Message | null>(null);
  const [typingUsers, setTypingUsers] = useState<string[]>([]);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [hasNewMessagesBadge, setHasNewMessagesBadge] = useState(false);
  const [showChannelInfo, setShowChannelInfo] = useState(false);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const initialScrollDoneRef = useRef(false);
  const isNearBottomRef = useRef(true);
  const scrollRestoreRef = useRef<{ prevScrollHeight: number; prevScrollTop: number } | null>(null);
  const prevLastMsgIdRef = useRef<string | null>(null);
  const prevLastClientIdRef = useRef<string | null>(null);
  const prevMsgCountRef = useRef(0);
  const lastChimeMsgIdRef = useRef<string | null>(null);
  const typingTimeoutsRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const { user: currentUser } = useAurix();
  const navigate = useNavigate();

  const scrollFeedToBottom = useCallback((behavior: ScrollBehavior = "auto") => {
    const el = scrollRef.current;
    if (!el) return;
    if (behavior === "smooth" && typeof el.scrollTo === "function") {
      el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    } else {
      el.scrollTop = el.scrollHeight;
    }
    setHasNewMessagesBadge(false);
    setShowScrollBottom(false);
  }, []);

  const handleLoadOlder = useCallback(async () => {
    if (!hasMore || loadingOlder) return;
    const el = scrollRef.current;
    if (el) {
      scrollRestoreRef.current = {
        prevScrollHeight: el.scrollHeight,
        prevScrollTop: el.scrollTop,
      };
    }
    await loadOlder();
  }, [hasMore, loadingOlder, loadOlder]);

  useEffect(() => {
    initialScrollDoneRef.current = false;
    isNearBottomRef.current = true;
    scrollRestoreRef.current = null;
    prevLastMsgIdRef.current = null;
    prevLastClientIdRef.current = null;
    prevMsgCountRef.current = 0;
    setActiveThreadMessage(null);
    setShowChannelInfo(false);
    setHasNewMessagesBadge(false);
    setTypingUsers([]);
  }, [channelId]);

  // Typing indicator listener
  useEffect(() => {
    const unbindTyping = realtimeClient.on("typing.indicator", (data: any) => {
      if (!data) return;
      const targetChanId = String(data.channel_id || data.channelId || "");
      const senderId = String(data.user_id || data.userId || "");
      if (targetChanId !== channelId) return;
      if (currentUser?.id && senderId === String(currentUser.id)) return;

      const name = String(data.user_name || data.userName || "Someone");
      const activeTyping = Boolean(data.is_typing ?? data.isTyping);
      const existingTimer = typingTimeoutsRef.current.get(name);
      if (existingTimer) {
        clearTimeout(existingTimer);
        typingTimeoutsRef.current.delete(name);
      }

      if (activeTyping) {
        setTypingUsers((prev) => (prev.includes(name) ? prev : [...prev, name]));
        const timer = setTimeout(() => {
          setTypingUsers((prev) => prev.filter((n) => n !== name));
          typingTimeoutsRef.current.delete(name);
        }, 4000);
        typingTimeoutsRef.current.set(name, timer);
      } else {
        setTypingUsers((prev) => prev.filter((n) => n !== name));
      }
    });

    return () => {
      unbindTyping();
      typingTimeoutsRef.current.forEach((t) => clearTimeout(t));
      typingTimeoutsRef.current.clear();
    };
  }, [channelId, currentUser?.id]);

  // Smart scroll: initial bottom, prepend position preservation, auto-scroll/badge on incoming
  useEffect(() => {
    if (isLoading && messages.length === 0) return;
    const el = scrollRef.current;

    if (!initialScrollDoneRef.current) {
      scrollFeedToBottom("auto");
      initialScrollDoneRef.current = true;
      const tail = messages[messages.length - 1];
      prevLastMsgIdRef.current = tail?.id ?? null;
      prevLastClientIdRef.current = tail?.clientMessageId ?? null;
      prevMsgCountRef.current = messages.length;
      return;
    }

    if (scrollRestoreRef.current && messages.length > prevMsgCountRef.current && el) {
      const delta = el.scrollHeight - scrollRestoreRef.current.prevScrollHeight;
      el.scrollTop = scrollRestoreRef.current.prevScrollTop + Math.max(0, delta);
      scrollRestoreRef.current = null;
      prevMsgCountRef.current = messages.length;
      return;
    }

    const tail = messages[messages.length - 1];
    const tailChanged = Boolean(
      tail &&
        tail.id !== prevLastMsgIdRef.current &&
        !(tail.clientMessageId && tail.clientMessageId === prevLastClientIdRef.current)
    );

    if (tailChanged && tail) {
      const isOwn = Boolean(
        (currentUser?.id && tail.senderId === String(currentUser.id)) ||
          tail.id.startsWith("temp-")
      );
      if (isOwn) {
        isNearBottomRef.current = true;
        scrollFeedToBottom("auto");
      } else {
        if (lastChimeMsgIdRef.current !== tail.id && !tail.id.startsWith("temp-")) {
          lastChimeMsgIdRef.current = tail.id;
          soundService.playMessageChime();
        }
        if (isNearBottomRef.current) {
          scrollFeedToBottom("auto");
        } else {
          setHasNewMessagesBadge(true);
          setShowScrollBottom(true);
        }
      }
    } else if (isNearBottomRef.current) {
      scrollFeedToBottom("auto");
    }

    prevLastMsgIdRef.current = tail?.id ?? null;
    prevLastClientIdRef.current = tail?.clientMessageId ?? null;
    prevMsgCountRef.current = messages.length;
  }, [messages, isLoading, typingUsers, currentUser?.id, scrollFeedToBottom]);

  // Keep recent messages visible when container height shrinks (e.g. mobile keyboard open)
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (isNearBottomRef.current) {
        scrollFeedToBottom("auto");
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [scrollFeedToBottom]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    isNearBottomRef.current = distanceFromBottom < 160;
    const scrolledAway = distanceFromBottom > 200;
    setShowScrollBottom(scrolledAway);
    if (!scrolledAway) {
      setHasNewMessagesBadge(false);
    }
    if (el.scrollTop < 48 && hasMore && !loadingOlder) {
      void handleLoadOlder();
    }
  };

  const handleSendMessage = async (input: MessageSendInput) => {
    isNearBottomRef.current = true;
    await sendMessage(input);
    scrollFeedToBottom("auto");
  };

  const channelMsgKey = connectQueryKeys.channelMessages(channelId);
  const loadError = isError ? "Unable to load channel messages." : null;

  const handleLeaveChannel = async () => {
    try {
      await connectApi.leaveChannel(channelId);
      toast.success("Left channel");
      navigate({ to: "/dashboard/connect" });
    } catch {
      toast.error("Failed to leave channel");
    }
  };

  const handleArchiveChannel = async () => {
    try {
      await connectApi.archiveChannel(channelId);
      toast.success("Channel archived");
      navigate({ to: "/dashboard/connect" });
    } catch {
      toast.error("Failed to archive channel");
    }
  };

  if (channelQuery.isLoading && !channel && isLoading && messages.length === 0) {
    return (
      <div className="flex h-full min-h-0 flex-1 items-center justify-center p-8 gap-2 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin text-primary" />
        <span className="text-sm">Loading #{channelId}...</span>
      </div>
    );
  }

  return (
    <div className="relative flex h-full min-h-0 w-full flex-1 min-w-0 overflow-hidden bg-background">
      {/* Main Channel Area */}
      <div className="flex h-full min-h-0 flex-1 flex-col min-w-0">
        {/* Channel Top Header */}
        <header
          data-testid="channel-chat-header"
          className="flex h-14 sm:h-16 shrink-0 items-center justify-between gap-2 border-b border-border bg-card/90 px-2.5 sm:px-4 backdrop-blur-sm"
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => navigate({ to: "/dashboard/connect" })}
              aria-label="Back to conversations"
              data-testid="mobile-channel-back-btn"
              className="md:hidden h-10 w-10 min-h-[40px] min-w-[40px] p-0 -ml-1 shrink-0 rounded-xl text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
            </Button>

            {channel?.isPrivate ? (
              <Lock className="h-4 w-4 text-primary shrink-0" />
            ) : (
              <Hash className="h-4 w-4 text-primary shrink-0" />
            )}
            <div className="min-w-0 flex-1">
              <h2 className="font-semibold text-sm sm:text-base tracking-tight text-foreground truncate">
                {channel?.name || "Channel"}
              </h2>
              {channel?.topic ? (
                <p className="text-[11px] text-muted-foreground truncate hidden sm:block">
                  {channel.topic}
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <div className="flex items-center gap-1 text-xs text-muted-foreground px-1.5 shrink-0">
              <Users className="h-3.5 w-3.5" />
              <span>{channel?.memberCount || 1}</span>
            </div>

            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="hidden sm:inline-flex h-9 w-auto px-2.5 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
              title="Leave Channel"
              aria-label="Leave Channel"
              onClick={handleLeaveChannel}
            >
              <LogOut className="h-4 w-4 mr-1" />
              <span>Leave</span>
            </Button>

            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="hidden sm:inline-flex h-9 w-9 p-0 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
              title="Archive Channel"
              aria-label="Archive Channel"
              onClick={handleArchiveChannel}
            >
              <Archive className="h-4 w-4" />
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="sm:hidden h-9 w-9 min-h-[36px] min-w-[36px] p-0 text-muted-foreground hover:text-foreground cursor-pointer"
                  aria-label="Channel options"
                  title="Channel options"
                >
                  <MoreVertical className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44 max-w-[calc(100vw-2rem)]">
                <DropdownMenuItem
                  onClick={() => setShowChannelInfo((v) => !v)}
                  className="text-xs cursor-pointer"
                >
                  <Info className="h-3.5 w-3.5 mr-2" />
                  {showChannelInfo ? "Hide channel info" : "Channel details"}
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={handleLeaveChannel}
                  className="text-xs cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5 mr-2" />
                  Leave channel
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={handleArchiveChannel}
                  className="text-xs text-destructive focus:text-destructive cursor-pointer"
                >
                  <Archive className="h-3.5 w-3.5 mr-2" />
                  Archive channel
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        {showChannelInfo && channel ? (
          <div className="shrink-0 flex items-center justify-between gap-3 border-b border-border bg-muted/35 px-4 py-2.5 text-xs">
            <div className="min-w-0 space-y-0.5">
              <p className="font-medium text-foreground truncate">#{channel.name}</p>
              <p className="text-muted-foreground break-words">
                {channel.topic || channel.description || `${channel.memberCount || 1} member(s)`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowChannelInfo(false)}
              aria-label="Close channel info"
              className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer shrink-0"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : null}

        {/* Message Feed Container */}
        <div
          ref={scrollRef}
          onScroll={handleScroll}
          data-testid="channel-message-feed"
          className="relative flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain px-2 py-3 sm:px-4 sm:py-4"
        >
          {loadError && messages.length === 0 ? (
            <div
              data-testid="channel-feed-error"
              className="flex h-full flex-col items-center justify-center p-6 text-center gap-3"
            >
              <div className="h-11 w-11 rounded-full bg-destructive/10 text-destructive flex items-center justify-center">
                <AlertCircle className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <h3 className="font-semibold text-foreground text-sm">
                  Failed to load channel
                </h3>
                <p className="text-xs text-muted-foreground max-w-xs">{loadError}</p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void refetch()}
                className="gap-1.5 h-9 text-xs cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Retry</span>
              </Button>
            </div>
          ) : isLoading && messages.length === 0 ? (
            <div className="flex h-full items-center justify-center p-8 gap-2 text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
              <span className="text-xs">Loading messages...</span>
            </div>
          ) : messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center p-8 text-center text-muted-foreground">
              <div className="h-12 w-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mb-3">
                <Hash className="h-6 w-6" />
              </div>
              <h3 className="font-semibold text-foreground text-sm">
                Welcome to #{channel?.name}!
              </h3>
              <p className="mt-1 text-xs max-w-sm">
                This is the start of the #{channel?.name} channel. Be the first to share an announcement, question, or note.
              </p>
            </div>
          ) : (
            <div className="space-y-0.5 min-w-0">
              {hasMore ? (
                <div className="flex justify-center pb-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={loadingOlder}
                    onClick={() => void handleLoadOlder()}
                    className="h-7 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    {loadingOlder ? (
                      <>
                        <Loader2 className="h-3 w-3 animate-spin mr-1.5" />
                        <span>Loading earlier...</span>
                      </>
                    ) : (
                      <span>Load earlier messages</span>
                    )}
                  </Button>
                </div>
              ) : null}
              {messages.map((msg, index) => {
                const prev = index > 0 ? messages[index - 1] : undefined;
                const showDateSeparator =
                  !prev || !isSameCalendarDay(prev.createdAt, msg.createdAt);
                const dateLabel = showDateSeparator
                  ? formatDateSeparator(msg.createdAt)
                  : "";
                const isGrouped = shouldGroupWithPrevious(prev, msg);

                return (
                  <div key={msg.clientMessageId || msg.id} className="min-w-0">
                    {showDateSeparator && dateLabel ? (
                      <div className="my-3.5 flex items-center gap-3 px-2">
                        <div className="h-px flex-1 bg-border/60" />
                        <span className="shrink-0 rounded-full border border-border/60 bg-muted/40 px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                          {dateLabel}
                        </span>
                        <div className="h-px flex-1 bg-border/60" />
                      </div>
                    ) : null}

                    <MessageItem
                      message={msg}
                      currentUserId={currentUser?.id}
                      grouped={isGrouped}
                      variant="channel"
                      onRetry={(failedMsg) => void retryMessage(failedMsg)}
                      onOpenThread={(parent) => setActiveThreadMessage(parent)}
                      onDeleted={(deletedId) =>
                        queryClient.setQueryData<CachedMessagesData>(channelMsgKey, (prevCache) =>
                          prevCache
                            ? {
                                ...prevCache,
                                items: prevCache.items.filter((m) => m.id !== deletedId),
                              }
                            : prevCache
                        )
                      }
                      onUpdated={(updated) =>
                        queryClient.setQueryData<CachedMessagesData>(channelMsgKey, (prevCache) =>
                          prevCache
                            ? {
                                ...prevCache,
                                items: prevCache.items.map((m) =>
                                  m.id === updated.id ? updated : m
                                ),
                              }
                            : prevCache
                        )
                      }
                    />
                  </div>
                );
              })}
            </div>
          )}

          {/* Typing Indicator */}
          {typingUsers.length > 0 ? (
            <div className="flex items-center gap-1.5 px-4 py-1 text-xs text-muted-foreground italic">
              <span className="h-1.5 w-1.5 rounded-full bg-primary animate-pulse" />
              <span>
                {typingUsers.join(", ")} {typingUsers.length === 1 ? "is" : "are"} typing...
              </span>
            </div>
          ) : null}

          {/* Floating Scroll to Bottom Button */}
          {showScrollBottom || hasNewMessagesBadge ? (
            <div className="sticky bottom-2 z-20 flex justify-center pointer-events-none">
              <button
                type="button"
                data-testid="channel-scroll-to-recent"
                onClick={() => scrollFeedToBottom("smooth")}
                className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-border bg-card/95 px-3 py-1.5 text-xs font-semibold text-foreground shadow-lg backdrop-blur-sm hover:bg-accent cursor-pointer transition-all"
              >
                <span>{hasNewMessagesBadge ? "New messages" : "Scroll to recent"}</span>
                <ChevronDown className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : null}
        </div>

        {/* Message Composer Area */}
        <div className="shrink-0 border-t border-border bg-background/95 px-2.5 py-2 sm:px-4 sm:py-3 pb-[calc(0.5rem+env(safe-area-inset-bottom))] md:pb-3">
          <MessageComposer
            channelId={channelId}
            placeholder={`Message #${channel?.name || "channel"}...`}
            onSend={handleSendMessage}
          />
        </div>
      </div>

      {/* Slide-over Thread Sidebar */}
      {activeThreadMessage ? (
        <ThreadSidebar
          parentMessage={activeThreadMessage}
          currentUserId={currentUser?.id}
          onClose={() => setActiveThreadMessage(null)}
          onReplyCountUpdated={(id, count) => {
            queryClient.setQueryData<CachedMessagesData>(channelMsgKey, (prevCache) =>
              prevCache
                ? {
                    ...prevCache,
                    items: prevCache.items.map((m) =>
                      m.id === id ? { ...m, replyCount: count } : m
                    ),
                  }
                : prevCache
            );
          }}
        />
      ) : null}
    </div>
  );
}
