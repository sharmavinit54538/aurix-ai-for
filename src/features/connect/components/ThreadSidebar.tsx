import { useEffect, useState } from "react";
import type { Message } from "../types";
import { connectApi } from "../connectApi";
import { MessageItem } from "./MessageItem";
import { MessageComposer } from "./MessageComposer";
import { X, MessageSquare, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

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
  const [replies, setReplies] = useState<Message[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setLoading(true);
    connectApi
      .getMessageThread(parentMessage.id)
      .then((items) => {
        setReplies(items);
        onReplyCountUpdated?.(parentMessage.id, items.length);
      })
      .catch(() => {
        toast.error("Failed to load thread replies");
        setReplies([]);
      })
      .finally(() => setLoading(false));
  }, [parentMessage.id]);

  const handleSendReply = async ({ content }: { content: string }) => {
    if (!content.trim()) return;
    try {
      const newReply = await connectApi.postThreadReply(parentMessage.id, content);
      setReplies((prev) => {
        const next = [...prev, newReply];
        onReplyCountUpdated?.(parentMessage.id, next.length);
        return next;
      });
    } catch {
      toast.error("Failed to post reply. Please retry.");
    }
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

        {loading ? (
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
              onDeleted={(id) => {
                setReplies((prev) => prev.filter((r) => r.id !== id));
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
