import { useEffect, useRef, useState } from "react";
import {
  Bold,
  Italic,
  Underline,
  List,
  ListOrdered,
  Heading2,
  Quote,
  Link as LinkIcon,
  RemoveFormatting,
  Undo2,
  Redo2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { sanitizeHtmlForDisplay } from "./SanitizedRichText";

interface RichTextAnnouncementEditorProps {
  id?: string;
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  disabled?: boolean;
  "aria-invalid"?: boolean;
}

export function RichTextAnnouncementEditor({
  id,
  value,
  onChange,
  placeholder = "Write the full announcement details here... (Supports Hindi, English & rich formatting)",
  disabled = false,
  "aria-invalid": ariaInvalid,
}: RichTextAnnouncementEditorProps) {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const [linkPromptOpen, setLinkPromptOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState("https://");

  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    if (el.innerHTML !== value) {
      el.innerHTML = sanitizeHtmlForDisplay(value);
    }
  }, [value]);

  const emitChange = () => {
    if (!editorRef.current) return;
    onChange(editorRef.current.innerHTML);
  };

  const execCmd = (command: string, arg?: string) => {
    if (disabled || !editorRef.current) return;
    editorRef.current.focus();
    if (typeof document.execCommand === "function") {
      document.execCommand(command, false, arg);
    }
    emitChange();
  };

  const applyLink = () => {
    const trimmed = linkUrl.trim();
    if (!trimmed) {
      setLinkPromptOpen(false);
      return;
    }
    if (!/^(https?:\/\/|mailto:)/i.test(trimmed)) {
      return;
    }
    execCmd("createLink", trimmed);
    setLinkPromptOpen(false);
    setLinkUrl("https://");
  };

  const toolbarButtons = [
    { label: "Bold", icon: Bold, onClick: () => execCmd("bold") },
    { label: "Italic", icon: Italic, onClick: () => execCmd("italic") },
    { label: "Underline", icon: Underline, onClick: () => execCmd("underline") },
    { label: "Heading", icon: Heading2, onClick: () => execCmd("formatBlock", "H3") },
    { label: "Bullet List", icon: List, onClick: () => execCmd("insertUnorderedList") },
    { label: "Numbered List", icon: ListOrdered, onClick: () => execCmd("insertOrderedList") },
    { label: "Quote", icon: Quote, onClick: () => execCmd("formatBlock", "BLOCKQUOTE") },
    { label: "Clear Formatting", icon: RemoveFormatting, onClick: () => execCmd("removeFormat") },
    { label: "Undo", icon: Undo2, onClick: () => execCmd("undo") },
    { label: "Redo", icon: Redo2, onClick: () => execCmd("redo") },
  ];

  return (
    <div
      className={`rounded-lg border bg-background transition-colors ${
        ariaInvalid ? "border-destructive ring-1 ring-destructive/40" : "border-input focus-within:border-primary"
      }`}
    >
      <div className="flex flex-wrap items-center gap-1 border-b border-border/70 bg-muted/30 px-2 py-1.5">
        {toolbarButtons.map((btn) => {
          const Icon = btn.icon;
          return (
            <Button
              key={btn.label}
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-muted-foreground hover:text-foreground"
              onClick={btn.onClick}
              disabled={disabled}
              title={btn.label}
              aria-label={btn.label}
            >
              <Icon className="h-3.5 w-3.5" />
            </Button>
          );
        })}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-7 w-7 text-muted-foreground hover:text-foreground"
          onClick={() => setLinkPromptOpen((prev) => !prev)}
          disabled={disabled}
          title="Insert Link"
          aria-label="Insert Link"
        >
          <LinkIcon className="h-3.5 w-3.5" />
        </Button>
      </div>

      {linkPromptOpen && (
        <div className="flex items-center gap-2 border-b border-border/60 bg-muted/20 px-2.5 py-1.5">
          <input
            type="url"
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            placeholder="https://example.com"
            className="h-7 flex-1 rounded border border-input bg-background px-2 text-xs"
          />
          <Button type="button" size="sm" className="h-7 text-xs" onClick={applyLink}>
            Apply Link
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 text-xs"
            onClick={() => setLinkPromptOpen(false)}
          >
            Cancel
          </Button>
        </div>
      )}

      <div
        id={id}
        ref={editorRef}
        role="textbox"
        aria-multiline="true"
        aria-label="Announcement Description Editor"
        contentEditable={!disabled}
        suppressContentEditableWarning
        dir="auto"
        data-placeholder={placeholder}
        onInput={emitChange}
        onBlur={emitChange}
        className="min-h-[150px] max-h-[340px] overflow-y-auto px-3 py-2.5 text-sm leading-relaxed focus:outline-none empty:before:content-[attr(data-placeholder)] empty:before:text-muted-foreground [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_blockquote]:border-l-2 [&_blockquote]:border-primary/40 [&_blockquote]:pl-3 [&_blockquote]:italic [&_h3]:text-sm [&_h3]:font-semibold"
      />
    </div>
  );
}
