import { useEffect, useState, useRef, useCallback } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { connectQueryKeys } from "../connectQueryKeys";
import { useChatMessages, useConnectSidebarData } from "../hooks/useConnectChat";
import { realtimeClient, useIsRealtimeOpen } from "../services/realtimeClient";
import { soundService } from "../services/soundService";
import { callManager } from "../stores/callStore";
import { usePresence } from "../stores/presenceStore";
import type { Message, MessageSendInput } from "../types";
import type { CachedMessagesData } from "../utils/connectCacheSync";
import { MessageItem } from "./MessageItem";
import { MessageComposer } from "./MessageComposer";
import { ThreadSidebar } from "./ThreadSidebar";
import {
  formatDateSeparator,
  getParticipantDisplayName,
  getParticipantRoleText,
  getPresenceDotClass,
  getPresenceLabel,
  isSameCalendarDay,
  shouldGroupWithPrevious,
} from "../utils/messageFeed";
import {
  ArrowLeft,
  Phone,
  Video,
  Info,
  User,
  Loader2,
  ChevronDown,
  X,
  AlertCircle,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { useAurix } from "@/lib/aurix-store";

interface DirectMessageViewProps {
  conversationId: string;
}

export function DirectMessageView({ conversationId }: DirectMessageViewProps) {
  const queryClient = useQueryClient();
  const { conversations, isLoading: conversationsLoading } = useConnectSidebarData();
  const conversation = conversations.find((c) => c.id === conversationId) ?? null;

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
  } = useChatMessages({ targetType: "dm", targetId: conversationId });

  const [activeThreadMessage, setActiveThreadMessage] = useState<Message | null>(null);
  const isRealtimeOpen = useIsRealtimeOpen();
  const [isPeerTyping, setIsPeerTyping] = useState(false);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [hasNewMessagesBadge, setHasNewMessagesBadge] = useState(false);
  const [showParticipantInfo, setShowParticipantInfo] = useState(false);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const initialScrollDoneRef = useRef(false);
  const isNearBottomRef = useRef(true);
  const scrollRestoreRef = useRef<{ prevScrollHeight: number; prevScrollTop: number } | null>(null);
  const prevLastMsgIdRef = useRef<string | null>(null);
  const prevLastClientIdRef = useRef<string | null>(null);
  const prevMsgCountRef = useRef(0);
  const lastChimeMsgIdRef = useRef<string | null>(null);
  const typingClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const navigate = useNavigate();
  const { user: currentUser } = useAurix();
  const livePresence = usePresence(conversation?.participant.id);
  const currentPresence = livePresence ?? conversation?.participant.presence;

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
    setShowParticipantInfo(false);
    setHasNewMessagesBadge(false);
    setIsPeerTyping(false);
  }, [conversationId]);

  // Typing indicator listener
  useEffect(() => {
    const unbindTyping = realtimeClient.on("typing.indicator", (data: any) => {
      if (!data) return;
      const targetConvId = String(data.conversation_id || data.conversationId || "");
      const senderId = String(data.user_id || data.userId || "");
      if (targetConvId !== conversationId) return;
      if (currentUser?.id && senderId === String(currentUser.id)) return;

      const activeTyping = Boolean(data.is_typing ?? data.isTyping);
      setIsPeerTyping(activeTyping);
      if (typingClearTimerRef.current) {
        clearTimeout(typingClearTimerRef.current);
        typingClearTimerRef.current = null;
      }
      if (activeTyping) {
        typingClearTimerRef.current = setTimeout(() => setIsPeerTyping(false), 4000);
      }
    });

    return () => {
      unbindTyping();
      if (typingClearTimerRef.current) {
        clearTimeout(typingClearTimerRef.current);
        typingClearTimerRef.current = null;
      }
    };
  }, [conversationId, currentUser?.id]);

  // Smart scroll behavior: initial load, preserve position on prepend, auto-scroll/badge on new bottom message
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
  }, [messages, isLoading, isPeerTyping, currentUser?.id, scrollFeedToBottom]);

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

  const dmKey = connectQueryKeys.dmMessages(conversationId);
  const loadError = isError ? "Unable to load direct message history." : null;

  const startCall = (type: "audio" | "video") => {
    if (!conversation || !isRealtimeOpen) return;
    callManager.startCall(conversation.participant, type).catch((err) => {
      toast.error(err?.message || `Could not initiate ${type} call.`);
    });
  };

  const participant = conversation?.participant;
  const displayName = getParticipantDisplayName(participant);
  const roleText = getParticipantRoleText(participant);
  const presenceLabel = getPresenceLabel(currentPresence);
  const presenceDotClass = getPresenceDotClass(currentPresence);
  const subtitleText = [roleText, presenceLabel].filter(Boolean).join(" · ");

  if (conversationsLoading && !conversation && isLoading && messages.length === 0) {
    return (
      <div className="flex h-full min-h-0 flex-1 items-center justify-center p-8 gap-2 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin text-primary" />
        <span className="text-sm">Loading direct conversation...</span>
      </div>
    );
  }

  return (
    <div
      data-testid="direct-message-view"
      className="relative flex h-full min-h-0 w-full flex-1 min-w-0 overflow-hidden bg-background"
    >
      {/* Main Conversation Feed */}
      <div className="flex h-full min-h-0 flex-1 flex-col min-w-0">
        {/* Clean Sticky Chat Header */}
        <header
          data-testid="dm-chat-header"
          className="flex h-14 sm:h-16 shrink-0 items-center justify-between gap-2 border-b border-border bg-card/90 px-2.5 sm:px-4 backdrop-blur-sm"
        >
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => navigate({ to: "/dashboard/connect" })}
              aria-label="Back to conversations"
              data-testid="mobile-dm-back-btn"
              className="md:hidden h-10 w-10 min-h-[40px] min-w-[40px] p-0 -ml-1 shrink-0 rounded-xl text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
            </Button>

            <div className="relative h-8 w-8 sm:h-9 sm:w-9 shrink-0 rounded-full bg-primary/10 flex items-center justify-center text-primary font-semibold text-xs">
              {participant?.avatar ? (
                <img
                  src={participant.avatar}
                  alt={displayName}
                  className="h-full w-full rounded-full object-cover"
                />
              ) : (
                <User className="h-4 w-4" />
              )}
              {presenceDotClass ? (
                <span
                  data-testid="dm-presence-indicator"
                  aria-label={presenceLabel}
                  className={`absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full ring-2 ring-card ${presenceDotClass}`}
                />
              ) : null}
            </div>

            <div className="min-w-0 flex-1">
              <h2 className="font-semibold text-sm text-foreground truncate leading-tight">
                {displayName}
              </h2>
              {subtitleText ? (
                <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                  {subtitleText}
                </p>
              ) : null}
            </div>
          </div>

          {/* Right Action Icons */}
          <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-9 w-9 min-h-[36px] min-w-[36px] p-0 sm:w-auto sm:px-2.5 gap-1.5 text-xs cursor-pointer text-muted-foreground hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
              disabled={!isRealtimeOpen}
              onClick={() => startCall("audio")}
              title={isRealtimeOpen ? "Start Audio Call" : "Realtime connection not available"}
              aria-label="Start Audio Call"
            >
              <Phone className="h-4 w-4 text-primary shrink-0" />
              <span className="hidden lg:inline">Audio</span>
            </Button>

            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-9 w-9 min-h-[36px] min-w-[36px] p-0 sm:w-auto sm:px-2.5 gap-1.5 text-xs cursor-pointer text-muted-foreground hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
              disabled={!isRealtimeOpen}
              onClick={() => startCall("video")}
              title={isRealtimeOpen ? "Start Video Call" : "Realtime connection not available"}
              aria-label="Start Video Call"
            >
              <Video className="h-4 w-4 text-primary shrink-0" />
              <span className="hidden lg:inline">Video</span>
            </Button>

            <Button
              type="button"
              size="sm"
              variant={showParticipantInfo ? "secondary" : "ghost"}
              className="h-9 w-9 min-h-[36px] min-w-[36px] p-0 cursor-pointer text-muted-foreground hover:text-foreground"
              onClick={() => setShowParticipantInfo((v) => !v)}
              title="Conversation details"
              aria-label="Conversation details"
              aria-expanded={showParticipantInfo}
            >
              <Info className="h-4 w-4 shrink-0" />
            </Button>
          </div>
        </header>

        {/* Collapsible Participant Info Bar */}
        {showParticipantInfo && participant ? (
          <div className="shrink-0 flex items-center justify-between gap-3 border-b border-border bg-muted/35 px-4 py-2.5 text-xs">
            <div className="min-w-0 space-y-0.5">
              <p className="font-medium text-foreground truncate">{displayName}</p>
              <p className="text-muted-foreground truncate">
                {[participant.designation, participant.department, participant.email]
                  .filter(Boolean)
                  .join(" · ") || "Direct conversation"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowParticipantInfo(false)}
              aria-label="Close details"
              className="rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer shrink-0"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : null}

        {/* Independent Scrolling Messages Feed */}
        <div
          ref={scrollRef}
          onScroll={handleScroll}
          data-testid="dm-message-feed"
          className="relative flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain px-2 py-3 sm:px-4 sm:py-4"
        >
          {loadError && messages.length === 0 ? (
            <div
              data-testid="dm-feed-error"
              className="flex h-full flex-col items-center justify-center p-6 text-center gap-3"
            >
              <div className="h-11 w-11 rounded-full bg-destructive/10 text-destructive flex items-center justify-center">
                <AlertCircle className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <h3 className="font-semibold text-foreground text-sm">
                  Failed to load conversation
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
              <div className="h-12 w-12 rounded-full bg-primary/10 text-primary flex items-center justify-center mb-3">
                <User className="h-6 w-6" />
              </div>
              <h3 className="font-semibold text-foreground text-sm">
                Chat with {displayName}
              </h3>
              <p className="mt-1 text-xs max-w-sm">
                This is the beginning of your direct conversation history.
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
                      <div
                        data-testid="message-date-separator"
                        className="my-3.5 flex items-center gap-3 px-2"
                      >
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
                      variant="bubble"
                      onRetry={(failedMsg) => void retryMessage(failedMsg)}
                      onOpenThread={(parent) => setActiveThreadMessage(parent)}
                      onDeleted={(deletedId) =>
                        queryClient.setQueryData<CachedMessagesData>(dmKey, (prevCache) =>
                          prevCache
                            ? {
                                ...prevCache,
                                items: prevCache.items.filter((m) => m.id !== deletedId),
                              }
                            : prevCache
                        )
                      }
                      onUpdated={(updated) =>
                        queryClient.setQueryData<CachedMessagesData>(dmKey, (prevCache) =>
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

          {/* Peer Typing Indicator */}
          {isPeerTyping ? (
            <div className="flex items-center gap-1.5 px-4 py-1.5 text-xs text-muted-foreground italic">
              <span className="h-1.5 w-1.5 rounded-full bg-primary animate-pulse" />
              <span>{displayName} is typing...</span>
            </div>
          ) : null}

          {showScrollBottom || hasNewMessagesBadge ? (
            <div className="sticky bottom-2 z-20 flex justify-center pointer-events-none">
              <button
                type="button"
                data-testid="dm-scroll-to-recent"
                onClick={() => scrollFeedToBottom("smooth")}
                className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-border bg-card/95 px-3 py-1.5 text-xs font-semibold text-foreground shadow-lg backdrop-blur-sm hover:bg-accent cursor-pointer transition-all"
              >
                <span>{hasNewMessagesBadge ? "New messages" : "Scroll to recent"}</span>
                <ChevronDown className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : null}
        </div>

        {/* Sticky Bottom Message Composer */}
        <div className="shrink-0 border-t border-border bg-background/95 px-2.5 py-2 sm:px-4 sm:py-3 pb-[calc(0.5rem+env(safe-area-inset-bottom))] md:pb-3">
          <MessageComposer
            conversationId={conversationId}
            placeholder={`Message ${displayName}...`}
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
            queryClient.setQueryData<CachedMessagesData>(dmKey, (prevCache) =>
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
