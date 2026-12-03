import { useState, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { connectApi } from "../connectApi";
import { realtimeClient } from "../services/realtimeClient";
import type { MessageAttachment, MessageSendInput } from "../types";
import {
  Send,
  Paperclip,
  Smile,
  X,
  FileText,
  Loader2,
  Wand2,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";

interface MessageComposerProps {
  channelId?: string;
  conversationId?: string;
  placeholder?: string;
  onSend: (input: MessageSendInput) => Promise<void>;
  disabled?: boolean;
}

const EMOJI_PALETTE = ["👍", "❤️", "😊", "🎉", "🔥", "🚀", "💡", "✅", "🙌", "👀"];

export function MessageComposer({
  channelId,
  conversationId,
  placeholder = "Type a message...",
  onSend,
  disabled = false,
}: MessageComposerProps) {
  const [content, setContent] = useState("");
  const [attachments, setAttachments] = useState<MessageAttachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [aiTransforming, setAiTransforming] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const emojiContainerRef = useRef<HTMLDivElement | null>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const adjustTextareaHeight = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 144)}px`;
  };

  useEffect(() => {
    adjustTextareaHeight();
  }, [content]);

  useEffect(() => {
    return () => {
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!showEmojiPicker) return;
    const onPointerDown = (e: PointerEvent) => {
      if (emojiContainerRef.current && !emojiContainerRef.current.contains(e.target as Node)) {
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

  const handleContentChange = (val: string) => {
    setContent(val);

    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    } else {
      realtimeClient.sendTyping({
        channelId,
        conversationId,
        isTyping: true,
      });
    }

    typingTimeoutRef.current = setTimeout(() => {
      realtimeClient.sendTyping({
        channelId,
        conversationId,
        isTyping: false,
      });
      typingTimeoutRef.current = null;
    }, 2000);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleSend = async () => {
    const trimmed = content.trim();
    if (!trimmed && attachments.length === 0) return;

    const attachmentIds = attachments.map((a) => a.fileId);
    const savedAttachments = attachments;
    setContent("");
    setAttachments([]);
    setShowEmojiPicker(false);

    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = null;
      realtimeClient.sendTyping({ channelId, conversationId, isTyping: false });
    }

    try {
      await onSend({
        content: trimmed,
        attachments: attachmentIds,
        attachmentItems: savedAttachments,
      });
    } catch {
      toast.error("Failed to deliver message. Please retry.");
      setContent(trimmed);
      setAttachments(savedAttachments);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const file = files[0];
    if (!file) return;
    setUploading(true);

    try {
      const uploaded = await connectApi.uploadSharedFile(file);
      setAttachments((prev) => [...prev, uploaded]);
      toast.success(`Attached ${uploaded.name}`);
    } catch {
      toast.error("File upload failed");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleRemoveAttachment = (fileId: string) => {
    setAttachments((prev) => prev.filter((a) => a.fileId !== fileId));
  };

  const handleAiTransform = async (mode: "rephrase" | "summarize" | "professional") => {
    if (!content.trim()) {
      toast.info("Type a draft message first to use AI assistant.");
      return;
    }
    setAiTransforming(true);
    try {
      const res = await connectApi.aiTransform(content, mode);
      if (res?.transformed) {
        setContent(res.transformed);
        toast.success(`Message refined (${mode})`);
      }
    } catch {
      toast.error("AI assistant unavailable.");
    } finally {
      setAiTransforming(false);
    }
  };

  return (
    <div
      data-testid="message-composer"
      className="rounded-2xl border border-border bg-card shadow-xs px-2 py-1.5 sm:px-3 sm:py-2 transition-all focus-within:ring-2 focus-within:ring-ring/30 min-w-0"
    >
      {/* Attached Files Previews */}
      {attachments.length > 0 ? (
        <div className="mb-2 flex flex-wrap gap-1.5 px-1 pt-0.5">
          {attachments.map((att) => (
            <div
              key={att.fileId}
              className="flex items-center gap-1.5 rounded-lg border border-border bg-muted/60 px-2.5 py-1 text-xs text-foreground max-w-full min-w-0"
            >
              <FileText className="h-3.5 w-3.5 text-primary shrink-0" />
              <span className="truncate max-w-[140px]">{att.name}</span>
              <button
                type="button"
                aria-label={`Remove ${att.name}`}
                onClick={() => handleRemoveAttachment(att.fileId)}
                className="text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      ) : null}

      {/* Main Composer Row */}
      <div className="flex items-end gap-1 sm:gap-1.5 min-w-0">
        <input
          ref={fileInputRef}
          type="file"
          onChange={handleFileChange}
          className="hidden"
        />

        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-10 w-10 min-h-[40px] min-w-[40px] p-0 shrink-0 rounded-xl cursor-pointer text-muted-foreground hover:text-foreground"
          title="Attach file"
          aria-label="Attach file"
          disabled={uploading || disabled}
          onClick={() => fileInputRef.current?.click()}
        >
          {uploading ? (
            <Loader2 className="h-4 w-4 animate-spin text-primary" />
          ) : (
            <Paperclip className="h-4 w-4" />
          )}
        </Button>

        <div ref={emojiContainerRef} className="relative shrink-0">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-10 w-10 min-h-[40px] min-w-[40px] p-0 shrink-0 rounded-xl cursor-pointer text-muted-foreground hover:text-foreground"
            title="Insert emoji"
            aria-label="Insert emoji"
            aria-expanded={showEmojiPicker}
            onClick={() => setShowEmojiPicker((v) => !v)}
          >
            <Smile className="h-4 w-4" />
          </Button>
          {showEmojiPicker ? (
            <div className="absolute left-0 bottom-12 z-30 flex flex-wrap w-56 max-w-[calc(100vw-2rem)] items-center gap-1 rounded-xl border border-border bg-card p-1.5 shadow-xl">
              {EMOJI_PALETTE.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => {
                    setContent((c) => c + emoji);
                    setShowEmojiPicker(false);
                  }}
                  className="rounded-lg p-1.5 hover:bg-muted text-base cursor-pointer"
                >
                  {emoji}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <Textarea
          ref={textareaRef}
          value={content}
          onChange={(e) => handleContentChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          disabled={disabled || uploading}
          rows={1}
          aria-label="Message input"
          className="flex-1 min-w-0 min-h-[40px] max-h-36 resize-none overflow-y-auto border-0 py-2 px-1.5 text-base md:text-sm leading-5 shadow-none focus-visible:ring-0 placeholder:text-muted-foreground/60 bg-transparent"
        />

        {content.trim() ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="hidden sm:inline-flex h-10 min-h-[40px] px-2.5 shrink-0 rounded-xl text-xs gap-1.5 cursor-pointer text-primary hover:text-primary"
                disabled={aiTransforming}
                title="AI Writing Assistant"
                aria-label="AI Refine"
              >
                {aiTransforming ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Wand2 className="h-3.5 w-3.5" />
                )}
                <span>Refine</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuItem
                onClick={() => handleAiTransform("professional")}
                className="text-xs cursor-pointer"
              >
                Make Professional
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => handleAiTransform("rephrase")}
                className="text-xs cursor-pointer"
              >
                Rephrase Clearly
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => handleAiTransform("summarize")}
                className="text-xs cursor-pointer"
              >
                Summarize
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}

        <Button
          type="button"
          size="sm"
          disabled={(!content.trim() && attachments.length === 0) || disabled || uploading}
          onClick={handleSend}
          aria-label="Send message"
          className="h-10 min-h-[40px] min-w-[40px] px-3 sm:px-3.5 shrink-0 rounded-xl gap-1.5 text-xs font-semibold cursor-pointer shadow-xs"
        >
          <Send className="h-4 w-4 shrink-0" />
          <span className="hidden sm:inline">Send</span>
        </Button>
      </div>
    </div>
  );
}
