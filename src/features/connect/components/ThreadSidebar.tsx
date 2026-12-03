import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Message, MessageSendInput } from "../types";
import { connectApi, generateClientMessageId, reconcileMessages } from "../connectApi";
import { connectQueryKeys } from "../connectQueryKeys";
import { MessageItem } from "./MessageItem";
import { MessageComposer } from "./MessageComposer";
import { X, MessageSquare, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { aurix } from "@/lib/aurix-store";
import { toast } from "sonner";

interface ThreadSidebarProps {
  parentMessage: Message;
  currentUserId?: string;
  onClose: () => void;
  onReplyCountUpdated?: (parentMessageId: string, count: number) => void;
}

export function ThreadSidebar({
  parentMessage,
  currentUserId,
  onClose,
  onReplyCountUpdated,
}: ThreadSidebarProps) {
  const queryClient = useQueryClient();
  const threadKey = connectQueryKeys.threadMessages(parentMessage.id);

  const threadQuery = useQuery<Message[]>({
    queryKey: threadKey,
    queryFn: async () => {
      const existing = queryClient.getQueryData<Message[]>(threadKey) || [];
      const items = await connectApi.getMessageThread(parentMessage.id);
      const merged = reconcileMessages(existing, items);
      onReplyCountUpdated?.(parentMessage.id, merged.length);
      return merged;
    },
    staleTime: 10_000,
  });

  const replies = threadQuery.data ?? [];

  const sendReplyWithClientId = async (content: string, clientMessageId: string) => {
    try {
      const saved = await connectApi.postThreadReply(parentMessage.id, content, {
        clientMessageId,
      });
      queryClient.setQueryData<Message[]>(threadKey, (prev = []) => {
        const next = reconcileMessages(prev, [{ ...saved, status: "sent" }]);
        onReplyCountUpdated?.(parentMessage.id, next.length);
        return next;
      });
    } catch {
      queryClient.setQueryData<Message[]>(threadKey, (prev = []) =>
        prev.map((m) =>
          m.clientMessageId === clientMessageId || m.id === `temp-${clientMessageId}`
            ? { ...m, status: "failed", errorMessage: "Failed to post reply." }
            : m
        )
      );
      toast.error("Failed to post reply. Tap Retry to send again.");
    }
  };

  const handleSendReply = async ({ content }: MessageSendInput) => {
    if (!content.trim()) return;
    const clientMessageId = generateClientMessageId();
    const user = aurix.get().user;
    const optimistic: Message = {
      id: `temp-${clientMessageId}`,
      conversationId: parentMessage.conversationId ?? null,
      channelId: parentMessage.channelId ?? null,
      parentMessageId: parentMessage.id,
      clientMessageId,
      senderId: user?.id ? String(user.id) : currentUserId || "",
      senderName: user?.fullName || "You",
      senderAvatar: user?.avatar ?? null,
      content,
      isPinned: false,
      isEdited: false,
      attachments: [],
      reactions: [],
      replyCount: 0,
      createdAt: new Date().toISOString(),
      status: "sending",
    };
    queryClient.setQueryData<Message[]>(threadKey, (prev = []) => {
      const next = reconcileMessages(prev, [optimistic]);
      onReplyCountUpdated?.(parentMessage.id, next.length);
      return next;
    });
    await sendReplyWithClientId(content, clientMessageId);
  };

  const handleRetryReply = async (failedMsg: Message) => {
    const clientMessageId =
      failedMsg.clientMessageId ||
      (failedMsg.id.startsWith("temp-") ? failedMsg.id.slice(5) : "") ||
      generateClientMessageId();
    queryClient.setQueryData<Message[]>(threadKey, (prev = []) =>
      prev.map((m) =>
        m.clientMessageId === clientMessageId || m.id === failedMsg.id
          ? { ...m, status: "sending", errorMessage: null }
          : m
      )
    );
    await sendReplyWithClientId(failedMsg.content, clientMessageId);
  };

  return (
    <div className="absolute inset-y-0 right-0 z-30 flex h-full min-h-0 w-full sm:w-96 flex-col border-l border-border bg-card backdrop-blur-md xl:static xl:w-80 2xl:w-96 shrink-0 animate-in slide-in-from-right-5 duration-200">
      {/* Header */}
      <div className="flex h-14 sm:h-16 shrink-0 items-center justify-between border-b border-border px-4">
        <div className="flex items-center gap-2 min-w-0">
          <MessageSquare className="h-4 w-4 text-primary shrink-0" />
          <h3 className="text-sm font-semibold text-foreground truncate">Thread</h3>
        </div>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          aria-label="Close thread"
          className="h-9 w-9 min-h-[36px] min-w-[36px] p-0 cursor-pointer shrink-0"
          onClick={onClose}
        >
          <X className="h-4 w-4" />
        </Button>
      </div>

      {/* Messages Scroll View */}
      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain p-3 space-y-4">
        {/* Parent Message Highlight */}
        <div className="rounded-lg border border-border/80 bg-muted/30 p-2">
          <MessageItem message={parentMessage} currentUserId={currentUserId} />
        </div>

        <div className="flex items-center gap-2 px-2">
          <div className="h-px flex-1 bg-border/60" />
          <span className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
            {replies.length} {replies.length === 1 ? "Reply" : "Replies"}
          </span>
          <div className="h-px flex-1 bg-border/60" />
        </div>

        {threadQuery.isLoading && replies.length === 0 ? (
          <div className="flex items-center justify-center p-8 gap-2 text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span className="text-xs">Loading replies...</span>
          </div>
        ) : replies.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted-foreground">
            No replies yet. Start the thread conversation below.
          </div>
        ) : (
          replies.map((reply) => (
            <MessageItem
              key={reply.id}
              message={reply}
              currentUserId={currentUserId}
              onRetry={handleRetryReply}
              onDeleted={(id) => {
                queryClient.setQueryData<Message[]>(threadKey, (prev = []) => {
                  const next = prev.filter((r) => r.id !== id);
                  onReplyCountUpdated?.(parentMessage.id, next.length);
                  return next;
                });
              }}
              onUpdated={(updated) => {
                queryClient.setQueryData<Message[]>(threadKey, (prev = []) =>
                  prev.map((r) => (r.id === updated.id ? updated : r))
                );
              }}
            />
          ))
        )}
      </div>

      {/* Composer */}
      <div className="shrink-0 border-t border-border bg-card px-3 py-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] md:pb-2.5">
        <MessageComposer
          placeholder="Reply in thread..."
          onSend={handleSendReply}
        />
      </div>
    </div>
  );
}
