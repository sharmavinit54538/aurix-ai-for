import { useEffect, useRef, useState } from "react";
import type { Message, MessageAttachment } from "../types";
import { connectApi } from "../connectApi";
import {
  Smile,
  MessageSquare,
  Pin,
  Trash2,
  FileText,
  Download,
  MoreVertical,
  Clock,
  AlertCircle,
  RefreshCw,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

interface MessageItemProps {
  message: Message;
  currentUserId?: string;
  grouped?: boolean;
  variant?: "bubble" | "channel";
  onOpenThread?: (message: Message) => void;
  onDeleted?: (messageId: string) => void;
  onUpdated?: (message: Message) => void;
  onRetry?: (message: Message) => void;
}

const COMMON_EMOJIS = ["👍", "❤️", "🎉", "🔥", "🚀", "👀"];

function AttachmentList({
  attachments,
  isOwn = false,
}: {
  attachments: MessageAttachment[];
  isOwn?: boolean;
}) {
  if (!attachments || attachments.length === 0) return null;

  return (
    <div className="mt-2 flex flex-col gap-1.5 max-w-full min-w-0">
      {attachments.map((att) => {
        const isImage = Boolean(att.mimeType?.startsWith("image/") && att.url);
        return (
          <div key={att.fileId} className="flex flex-col gap-1 max-w-full min-w-0">
            {isImage ? (
              <a
                href={att.url}
                target="_blank"
                rel="noreferrer"
                className="block max-w-full overflow-hidden rounded-xl border border-border/60 bg-background/40"
              >
                <img
                  src={att.url}
                  alt={att.name}
                  loading="lazy"
                  className="max-h-60 w-auto max-w-full object-contain"
                />
              </a>
            ) : null}
            <a
              href={att.url}
              target="_blank"
              rel="noreferrer"
              className={`flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-xs min-w-0 max-w-full transition-colors ${
                isOwn
                  ? "border-primary-foreground/20 bg-primary-foreground/10 text-primary-foreground hover:bg-primary-foreground/15"
                  : "border-border bg-card/80 text-foreground hover:bg-accent"
              }`}
            >
              <FileText className="h-4 w-4 shrink-0" />
              <span className="truncate font-medium min-w-0 flex-1">{att.name}</span>
              <span className="text-[10px] opacity-75 shrink-0">
                ({Math.round(att.size / 1024)} KB)
              </span>
              <Download className="h-3.5 w-3.5 shrink-0 opacity-80" />
            </a>
          </div>
        );
      })}
    </div>
  );
}

export function MessageItem({
  message,
  currentUserId,
  grouped = false,
  variant = "channel",
  onOpenThread,
  onDeleted,
  onUpdated,
  onRetry,
}: MessageItemProps) {
  const isTemp = message.id.startsWith("temp-");
  const deliveryStatus = message.status ?? (isTemp ? "sending" : "sent");
  const isSending = deliveryStatus === "sending";
  const isFailed = deliveryStatus === "failed";
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const pickerRef = useRef<HTMLDivElement | null>(null);
  const isOwn = currentUserId ? message.senderId === currentUserId : false;

  useEffect(() => {
    if (!showEmojiPicker) return;
    const onPointerDown = (e: PointerEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setShowEmojiPicker(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowEmojiPicker(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [showEmojiPicker]);

  const handleToggleReaction = async (emoji: string) => {
    try {
      await connectApi.toggleReaction(message.id, emoji);
      const existing = message.reactions.find((r) => r.emoji === emoji);
      let updatedReactions = [...message.reactions];
      if (existing) {
        if (existing.userIds.includes(currentUserId || "")) {
          existing.count = Math.max(0, existing.count - 1);
          existing.userIds = existing.userIds.filter((id) => id !== currentUserId);
        } else {
          existing.count += 1;
          if (currentUserId) existing.userIds.push(currentUserId);
        }
        updatedReactions = updatedReactions.filter((r) => r.count > 0);
      } else {
        updatedReactions.push({
          emoji,
          count: 1,
          userIds: currentUserId ? [currentUserId] : [],
        });
      }
      onUpdated?.({ ...message, reactions: updatedReactions });
    } catch {
      toast.error("Failed to update reaction");
    }
    setShowEmojiPicker(false);
  };

  const handleTogglePin = async () => {
    const nextPin = !message.isPinned;
    try {
      await connectApi.pinMessage(message.id, nextPin);
      onUpdated?.({ ...message, isPinned: nextPin });
    } catch {
      toast.error("Failed to update pinned status");
    }
  };

  const handleDelete = async () => {
    try {
      await connectApi.deleteMessage(message.id);
      onDeleted?.(message.id);
    } catch {
      toast.error("Failed to delete message");
    }
  };

  const formatTime = (iso: string) => {
    try {
      const d = new Date(iso);
      return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    } catch {
      return "";
    }
  };

  const timeLabel = formatTime(message.createdAt);

  if (variant === "bubble") {
    return (
      <div
        data-testid="dm-message-row"
        data-grouped={grouped ? "true" : "false"}
        data-own={isOwn ? "true" : "false"}
        className={`group relative flex items-end gap-2 px-1 sm:px-2 min-w-0 ${
          grouped ? "pt-0.5 pb-0.5" : "pt-2.5 pb-0.5"
        } ${isOwn ? "justify-end" : "justify-start"}`}
      >
        {!isOwn ? (
          grouped ? (
            <div className="w-7 sm:w-8 shrink-0" aria-hidden="true" />
          ) : (
            <div className="h-7 w-7 sm:h-8 sm:w-8 shrink-0 rounded-full bg-primary/10 flex items-center justify-center font-medium text-primary text-[11px] uppercase overflow-hidden">
              {message.senderAvatar ? (
                <img
                  src={message.senderAvatar}
                  alt={message.senderName}
                  className="h-full w-full object-cover"
                />
              ) : (
                message.senderName.slice(0, 2)
              )}
            </div>
          )
        ) : null}

        <div
          className={`flex flex-col min-w-0 max-w-[85%] sm:max-w-[70%] ${
            isOwn ? "items-end" : "items-start"
          }`}
        >
          {!grouped && !isOwn ? (
            <div className="mb-1 flex items-center gap-2 px-1 min-w-0 max-w-full">
              <span className="text-[11px] font-semibold text-foreground/85 truncate">
                {message.senderName}
              </span>
              {message.isPinned ? (
                <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-amber-600 bg-amber-500/10 px-1.5 py-0.5 rounded shrink-0">
                  <Pin className="h-2.5 w-2.5" />
                  Pinned
                </span>
              ) : null}
            </div>
          ) : null}

          <div
            className={`relative flex items-end gap-1.5 min-w-0 max-w-full ${
              isOwn ? "flex-row-reverse" : "flex-row"
            }`}
          >
            <div
              data-testid="message-bubble"
              className={`min-w-0 max-w-full rounded-2xl px-3.5 py-2 text-sm leading-relaxed transition-colors ${
                isOwn
                  ? `bg-primary text-primary-foreground rounded-br-sm ${
                      grouped ? "rounded-tr-md" : ""
                    }`
                  : `bg-muted/70 text-foreground border border-border/60 rounded-bl-sm ${
                      grouped ? "rounded-tl-md" : ""
                    }`
              } ${message.isPinned ? "ring-1 ring-amber-500/50" : ""} ${
                isSending ? "opacity-80" : ""
              } ${isFailed ? "ring-2 ring-destructive bg-destructive/90 text-destructive-foreground" : ""}`}
            >
              {message.isPinned && (isOwn || grouped) ? (
                <div
                  className={`mb-1 flex items-center gap-1 text-[10px] font-medium ${
                    isOwn ? "text-primary-foreground/85" : "text-amber-600"
                  }`}
                >
                  <Pin className="h-2.5 w-2.5" />
                  <span>Pinned</span>
                </div>
              ) : null}

              {message.content ? (
                <div className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                  {message.content}
                </div>
              ) : null}

              <AttachmentList attachments={message.attachments} isOwn={isOwn} />

              <div
                className={`mt-1 flex items-center justify-end gap-1.5 text-[10px] leading-none ${
                  isFailed
                    ? "text-destructive-foreground/90"
                    : isOwn
                    ? "text-primary-foreground/75"
                    : "text-muted-foreground"
                }`}
              >
                {message.isEdited ? <span>(edited)</span> : null}
                <span>{timeLabel}</span>
                {isOwn && isSending ? (
                  <span
                    data-testid="message-status-sending"
                    className="inline-flex items-center gap-0.5"
                    aria-label="Sending"
                  >
                    <Clock className="h-2.5 w-2.5 animate-pulse" />
                    <span>Sending</span>
                  </span>
                ) : null}
                {isOwn && isFailed ? (
                  <span
                    data-testid="message-status-failed"
                    className="inline-flex items-center gap-0.5 font-medium"
                    aria-label="Failed to send"
                  >
                    <AlertCircle className="h-2.5 w-2.5" />
                    <span>Failed</span>
                  </span>
                ) : null}
              </div>
            </div>

            {/* Compact Actions (only for confirmed server messages) */}
            {!isTemp ? (
            <div className="flex items-center gap-0.5 rounded-lg border border-border/70 sm:border-border bg-card/95 shadow-xs p-0.5 opacity-85 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity shrink-0">
              <div ref={pickerRef} className="relative hidden sm:block">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 w-7 p-0 cursor-pointer text-muted-foreground hover:text-foreground"
                  title="Add Reaction"
                  aria-label="Add Reaction"
                  onClick={() => setShowEmojiPicker((v) => !v)}
                >
                  <Smile className="h-3.5 w-3.5" />
                </Button>

                {showEmojiPicker ? (
                  <div
                    className={`absolute bottom-8 z-30 flex flex-wrap items-center gap-1 rounded-lg border border-border bg-card p-1 shadow-lg max-w-[calc(100vw-2rem)] ${
                      isOwn ? "right-0" : "left-0"
                    }`}
                  >
                    {COMMON_EMOJIS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => handleToggleReaction(emoji)}
                        className="rounded p-1 text-base hover:bg-muted cursor-pointer transition-colors"
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>

              {onOpenThread ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="hidden sm:inline-flex h-7 w-7 p-0 cursor-pointer text-muted-foreground hover:text-foreground"
                  title="Reply in thread"
                  aria-label="Reply in thread"
                  onClick={() => onOpenThread(message)}
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                </Button>
              ) : null}

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    aria-label="Message actions"
                    className="h-8 w-8 sm:h-7 sm:w-7 p-0 cursor-pointer text-muted-foreground hover:text-foreground"
                  >
                    <MoreVertical className="h-3.5 w-3.5" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align={isOwn ? "end" : "start"}
                  className="w-48 max-w-[calc(100vw-2rem)]"
                >
                  <div className="flex items-center justify-between gap-1 px-2 py-1.5 border-b border-border/60 sm:hidden">
                    {COMMON_EMOJIS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => handleToggleReaction(emoji)}
                        className="rounded p-1 text-sm hover:bg-muted cursor-pointer transition-colors"
                        aria-label={`React with ${emoji}`}
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                  {onOpenThread ? (
                    <DropdownMenuItem
                      onClick={() => onOpenThread(message)}
                      className="text-xs cursor-pointer sm:hidden"
                    >
                      <MessageSquare className="h-3.5 w-3.5 mr-2" />
                      Reply in thread
                    </DropdownMenuItem>
                  ) : null}
                  <DropdownMenuItem onClick={handleTogglePin} className="text-xs cursor-pointer">
                    <Pin className="h-3.5 w-3.5 mr-2" />
                    {message.isPinned ? "Unpin message" : "Pin message"}
                  </DropdownMenuItem>
                  {isOwn ? (
                    <DropdownMenuItem
                      onClick={handleDelete}
                      className="text-xs text-destructive focus:text-destructive cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5 mr-2" />
                      Delete message
                    </DropdownMenuItem>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            ) : null}
          </div>

          {isOwn && isFailed && onRetry ? (
            <div className="mt-1 flex items-center gap-2 px-1">
              <span className="text-[11px] text-destructive">
                {message.errorMessage || "Not delivered"}
              </span>
              <button
                type="button"
                data-testid="message-retry-button"
                aria-label="Retry sending message"
                onClick={() => onRetry(message)}
                className="inline-flex items-center gap-1 rounded-md border border-destructive/40 bg-destructive/10 px-2 py-0.5 text-[11px] font-medium text-destructive hover:bg-destructive/20 cursor-pointer transition-colors"
              >
                <RefreshCw className="h-3 w-3" />
                <span>Retry</span>
              </button>
            </div>
          ) : null}

          {message.reactions && message.reactions.length > 0 ? (
            <div className="mt-1 flex flex-wrap items-center gap-1 px-1">
              {message.reactions.map((r) => {
                const hasReacted = currentUserId ? r.userIds.includes(currentUserId) : false;
                return (
                  <button
                    key={r.emoji}
                    type="button"
                    onClick={() => handleToggleReaction(r.emoji)}
                    className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-xs border transition-colors cursor-pointer ${
                      hasReacted
                        ? "border-primary/40 bg-primary/10 text-primary font-medium"
                        : "border-border bg-card text-muted-foreground hover:bg-accent"
                    }`}
                  >
                    <span>{r.emoji}</span>
                    <span className="text-[11px]">{r.count}</span>
                  </button>
                );
              })}
            </div>
          ) : null}

          {message.replyCount > 0 && onOpenThread ? (
            <button
              type="button"
              onClick={() => onOpenThread(message)}
              className="mt-1 px-1 flex items-center gap-1.5 text-xs font-medium text-primary hover:underline cursor-pointer"
            >
              <MessageSquare className="h-3 w-3" />
              <span>
                {message.replyCount} {message.replyCount === 1 ? "reply" : "replies"}
              </span>
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div
      data-grouped={grouped ? "true" : "false"}
      className={`group relative flex gap-2.5 sm:gap-3 pl-2.5 pr-11 sm:px-4 hover:bg-muted/40 transition-colors rounded-lg min-w-0 ${
        grouped ? "py-1" : "py-2"
      } ${message.isPinned ? "bg-amber-500/5 border-l-2 border-amber-500" : ""}`}
    >
      {grouped ? (
        <div className="w-8 sm:w-9 shrink-0 flex items-start justify-end pt-1">
          <span className="text-[10px] text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity select-none">
            {timeLabel}
          </span>
        </div>
      ) : (
        <div className="h-8 w-8 sm:h-9 sm:w-9 shrink-0 rounded-full bg-primary/10 flex items-center justify-center font-medium text-primary text-xs uppercase overflow-hidden mt-0.5">
          {message.senderAvatar ? (
            <img
              src={message.senderAvatar}
              alt={message.senderName}
              className="h-full w-full object-cover"
            />
          ) : (
            message.senderName.slice(0, 2)
          )}
        </div>
      )}

      <div className="flex-1 min-w-0">
        {!grouped ? (
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="text-xs font-semibold text-foreground truncate">
              {message.senderName}
            </span>
            <span className="text-[10px] text-muted-foreground shrink-0">
              {timeLabel}
            </span>
            {message.isPinned ? (
              <span className="flex items-center gap-0.5 text-[10px] font-medium text-amber-600 bg-amber-500/10 px-1.5 py-0.5 rounded">
                <Pin className="h-2.5 w-2.5" />
                Pinned
              </span>
            ) : null}
            {message.isEdited ? (
              <span className="text-[10px] text-muted-foreground">(edited)</span>
            ) : null}
            {isOwn && isSending ? (
              <span
                data-testid="message-status-sending"
                className="inline-flex items-center gap-0.5 text-[10px] text-muted-foreground"
                aria-label="Sending"
              >
                <Clock className="h-2.5 w-2.5 animate-pulse" />
                <span>Sending</span>
              </span>
            ) : null}
            {isOwn && isFailed ? (
              <span
                data-testid="message-status-failed"
                className="inline-flex items-center gap-0.5 text-[10px] font-medium text-destructive"
                aria-label="Failed to send"
              >
                <AlertCircle className="h-2.5 w-2.5" />
                <span>Failed</span>
              </span>
            ) : null}
          </div>
        ) : null}

        <div
          className={`${grouped ? "" : "mt-1"} max-w-full sm:max-w-[85%] text-sm ${
            isFailed ? "text-destructive" : "text-foreground/90"
          } ${isSending ? "opacity-75" : ""} whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed`}
        >
          {message.content}
        </div>

        <AttachmentList attachments={message.attachments} />

        {isOwn && isFailed && onRetry ? (
          <div className="mt-1.5 flex items-center gap-2">
            <span className="text-[11px] text-destructive">
              {message.errorMessage || "Not delivered"}
            </span>
            <button
              type="button"
              data-testid="message-retry-button"
              aria-label="Retry sending message"
              onClick={() => onRetry(message)}
              className="inline-flex items-center gap-1 rounded-md border border-destructive/40 bg-destructive/10 px-2 py-0.5 text-[11px] font-medium text-destructive hover:bg-destructive/20 cursor-pointer transition-colors"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Retry</span>
            </button>
          </div>
        ) : null}

        {message.reactions && message.reactions.length > 0 ? (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {message.reactions.map((r) => {
              const hasReacted = currentUserId ? r.userIds.includes(currentUserId) : false;
              return (
                <button
                  key={r.emoji}
                  type="button"
                  onClick={() => handleToggleReaction(r.emoji)}
                  className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-xs border transition-colors cursor-pointer ${
                    hasReacted
                      ? "border-primary/40 bg-primary/10 text-primary font-medium"
                      : "border-border bg-card text-muted-foreground hover:bg-accent"
                  }`}
                >
                  <span>{r.emoji}</span>
                  <span className="text-[11px]">{r.count}</span>
                </button>
              );
            })}
          </div>
        ) : null}

        {message.replyCount > 0 ? (
          <button
            type="button"
            onClick={() => onOpenThread?.(message)}
            className="mt-2 flex items-center gap-1.5 text-xs font-medium text-primary hover:underline cursor-pointer"
          >
            <MessageSquare className="h-3.5 w-3.5" />
            <span>
              {message.replyCount} {message.replyCount === 1 ? "reply" : "replies"}
            </span>
          </button>
        ) : null}
      </div>

      {/* Floating Action Menu (always reachable via More on touch devices; full bar on hover/focus) */}
      {!isTemp ? (
      <div className="absolute right-1.5 sm:right-4 top-1.5 flex items-center gap-0.5 rounded-lg border border-border/70 sm:border-border bg-card/95 shadow-xs p-0.5 opacity-85 sm:opacity-0 sm:pointer-events-none sm:group-hover:opacity-100 sm:group-hover:pointer-events-auto sm:group-focus-within:opacity-100 sm:group-focus-within:pointer-events-auto transition-opacity">
        <div ref={pickerRef} className="relative hidden sm:block">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 w-7 p-0 cursor-pointer text-muted-foreground hover:text-foreground"
            title="Add Reaction"
            aria-label="Add Reaction"
            onClick={() => setShowEmojiPicker((v) => !v)}
          >
            <Smile className="h-3.5 w-3.5" />
          </Button>

          {showEmojiPicker ? (
            <div className="absolute right-0 top-8 z-30 flex flex-wrap items-center gap-1 rounded-lg border border-border bg-card p-1 shadow-lg max-w-[calc(100vw-2rem)] animate-in fade-in duration-150">
              {COMMON_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => handleToggleReaction(emoji)}
                  className="rounded p-1 text-base hover:bg-muted cursor-pointer transition-colors"
                >
                  {emoji}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        {onOpenThread ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="hidden sm:inline-flex h-7 w-7 p-0 cursor-pointer text-muted-foreground hover:text-foreground"
            title="Reply in thread"
            aria-label="Reply in thread"
            onClick={() => onOpenThread(message)}
          >
            <MessageSquare className="h-3.5 w-3.5" />
          </Button>
        ) : null}

        <Button
          type="button"
          size="sm"
          variant="ghost"
          className={`hidden sm:inline-flex h-7 w-7 p-0 cursor-pointer hover:text-foreground ${
            message.isPinned ? "text-amber-500" : "text-muted-foreground"
          }`}
          title={message.isPinned ? "Unpin message" : "Pin message"}
          aria-label={message.isPinned ? "Unpin message" : "Pin message"}
          onClick={handleTogglePin}
        >
          <Pin className="h-3.5 w-3.5" />
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              aria-label="More message options"
              className="h-8 w-8 sm:h-7 sm:w-7 p-0 cursor-pointer text-muted-foreground hover:text-foreground"
            >
              <MoreVertical className="h-3.5 w-3.5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48 max-w-[calc(100vw-2rem)]">
            <div className="flex items-center justify-between gap-1 px-2 py-1.5 border-b border-border/60 sm:hidden">
              {COMMON_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => handleToggleReaction(emoji)}
                  className="rounded p-1 text-sm hover:bg-muted cursor-pointer transition-colors"
                  aria-label={`React with ${emoji}`}
                >
                  {emoji}
                </button>
              ))}
            </div>
            {onOpenThread ? (
              <DropdownMenuItem
                onClick={() => onOpenThread(message)}
                className="text-xs cursor-pointer sm:hidden"
              >
                <MessageSquare className="h-3.5 w-3.5 mr-2" />
                Reply in thread
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuItem onClick={handleTogglePin} className="text-xs cursor-pointer">
              <Pin className="h-3.5 w-3.5 mr-2" />
              {message.isPinned ? "Unpin message" : "Pin to channel"}
            </DropdownMenuItem>
            {isOwn ? (
              <DropdownMenuItem
                onClick={handleDelete}
                className="text-xs text-destructive focus:text-destructive cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5 mr-2" />
                Delete message
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      ) : null}
    </div>
  );
}
