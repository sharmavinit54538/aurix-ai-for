import { useEffect, useState, useRef, useCallback } from "react";
import { connectApi, mapMessage, mergeMessages } from "../connectApi";
import { realtimeClient } from "../services/realtimeClient";
import { soundService } from "../services/soundService";
import type { Channel, Message, MessageSendInput } from "../types";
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
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { useNavigate } from "@tanstack/react-router";
import { useAurix } from "@/lib/aurix-store";

interface ChannelChatViewProps {
  channelId: string;
}

export function ChannelChatView({ channelId }: ChannelChatViewProps) {
  const [channel, setChannel] = useState<Channel | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeThreadMessage, setActiveThreadMessage] = useState<Message | null>(null);
  const [typingUsers, setTypingUsers] = useState<string[]>([]);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const initialScrollDoneRef = useRef(false);
  const isNearBottomRef = useRef(true);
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
  }, []);

  // Load channel & message history
  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [channelData, messagesResult] = await Promise.all([
        connectApi.getChannel(channelId),
        connectApi.getChannelMessages(channelId, { limit: 50 }),
      ]);
      setChannel(channelData);
      setMessages((prev) => mergeMessages(prev, messagesResult.items));
    } catch {
      toast.error("Failed to load channel messages");
    } finally {
      setLoading(false);
    }
  }, [channelId]);

  useEffect(() => {
    initialScrollDoneRef.current = false;
    isNearBottomRef.current = true;
    setActiveThreadMessage(null);
    loadData();
  }, [channelId, loadData]);

  // Realtime listeners
  useEffect(() => {
    const unbindMessage = realtimeClient.on("message.created", (newMsg: any) => {
      if (newMsg && String(newMsg.channel_id || newMsg.channelId) === channelId) {
        const mapped = mapMessage(newMsg);
        if (currentUser && mapped.senderId === currentUser.id) {
          isNearBottomRef.current = true;
        }
        setMessages((prev) => mergeMessages(prev, [mapped]));

        if (currentUser && String(newMsg.sender_id || newMsg.senderId) !== currentUser.id) {
          soundService.playMessageChime();
        }
      }
    });

    const unbindTyping = realtimeClient.on("typing.indicator", (data: any) => {
      if (data && String(data.channel_id || data.channelId) === channelId) {
        const name = data.user_name || "Someone";
        if (data.is_typing) {
          setTypingUsers((prev) => (prev.includes(name) ? prev : [...prev, name]));
        } else {
          setTypingUsers((prev) => prev.filter((n) => n !== name));
        }
      }
    });

    const unbindReconnect = realtimeClient.onReconnect(() => {
      connectApi.getChannelMessages(channelId, { limit: 50 }).then((res) => {
        setMessages((prev) => mergeMessages(prev, res.items));
      }).catch((err) => {
        if (import.meta.env.DEV) {
          console.warn("[ChannelChatView] Reconnect history sync failed:", err);
        }
      });
    });

    return () => {
      unbindMessage();
      unbindTyping();
      unbindReconnect();
    };
  }, [channelId, currentUser]);

  // Scroll to bottom on initial load & near-bottom messages
  useEffect(() => {
    if (loading) return;
    if (!initialScrollDoneRef.current) {
      scrollFeedToBottom("auto");
      initialScrollDoneRef.current = true;
      return;
    }
    if (isNearBottomRef.current) {
      scrollFeedToBottom("auto");
    }
  }, [messages, loading, typingUsers, scrollFeedToBottom]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    isNearBottomRef.current = distanceFromBottom < 160;
    setShowScrollBottom(distanceFromBottom > 200);
  };

  const handleSendMessage = async (input: MessageSendInput) => {
    const sent = await connectApi.sendChannelMessage(channelId, input);
    isNearBottomRef.current = true;
    setMessages((prev) => mergeMessages(prev, [sent]));
    scrollFeedToBottom("auto");
  };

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

  if (loading && !channel) {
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
        <header className="flex h-14 sm:h-16 shrink-0 items-center justify-between gap-2 border-b border-border bg-card/90 px-3 sm:px-4 backdrop-blur-sm">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => navigate({ to: "/dashboard/connect" })}
              aria-label="Back to conversations"
              className="md:hidden h-10 w-10 min-h-[40px] min-w-[40px] p-0 -ml-1.5 shrink-0 rounded-xl text-muted-foreground hover:text-foreground cursor-pointer"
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
              className="h-9 w-9 p-0 sm:w-auto sm:px-2.5 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
              title="Leave Channel"
              aria-label="Leave Channel"
              onClick={handleLeaveChannel}
            >
              <LogOut className="h-4 w-4 sm:mr-1" />
              <span className="hidden sm:inline">Leave</span>
            </Button>

            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-9 w-9 p-0 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
              title="Archive Channel"
              aria-label="Archive Channel"
              onClick={handleArchiveChannel}
            >
              <Archive className="h-4 w-4" />
            </Button>
          </div>
        </header>

        {/* Message Feed Container */}
        <div
          ref={scrollRef}
          onScroll={handleScroll}
          className="relative flex-1 min-h-0 overflow-y-auto px-2 py-3 sm:px-4 sm:py-4"
        >
          {messages.length === 0 ? (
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
              {messages.map((msg, index) => {
                const prev = index > 0 ? messages[index - 1] : undefined;
                const showDateSeparator =
                  !prev || !isSameCalendarDay(prev.createdAt, msg.createdAt);
                const dateLabel = showDateSeparator
                  ? formatDateSeparator(msg.createdAt)
                  : "";
                const isGrouped = shouldGroupWithPrevious(prev, msg);

                return (
                  <div key={msg.id} className="min-w-0">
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
                      onOpenThread={(parent) => setActiveThreadMessage(parent)}
                      onDeleted={(deletedId) =>
                        setMessages((prevList) =>
                          prevList.filter((m) => m.id !== deletedId)
                        )
                      }
                      onUpdated={(updated) =>
                        setMessages((prevList) =>
                          prevList.map((m) => (m.id === updated.id ? updated : m))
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
          {showScrollBottom ? (
            <button
              type="button"
              onClick={() => scrollFeedToBottom("smooth")}
              className="sticky bottom-2 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 rounded-full border border-border bg-card/95 px-3 py-1.5 text-xs font-semibold text-foreground shadow-lg backdrop-blur-sm hover:bg-accent cursor-pointer transition-all"
            >
              <span>Scroll to recent</span>
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>

        {/* Message Composer Area */}
        <div className="shrink-0 border-t border-border bg-background/95 px-2.5 py-2 sm:px-4 sm:py-3 pb-[calc(0.5rem+env(safe-area-inset-bottom))]">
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
            setMessages((prev) =>
              prev.map((m) => (m.id === id ? { ...m, replyCount: count } : m))
            );
          }}
        />
      ) : null}
    </div>
  );
}
