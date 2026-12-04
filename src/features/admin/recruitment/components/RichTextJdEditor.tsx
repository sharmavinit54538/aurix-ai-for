import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import {
  Bold,
  Check,
  Copy,
  Edit3,
  Eye,
  Heading2,
  Italic,
  List,
  ListOrdered,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

interface RichTextJdEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  syncToken?: number;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatInlineMarkdown(raw: string): string {
  let out = escapeHtml(raw);
  out = out.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/\*(.+?)\*/g, "<em>$1</em>");
  return out;
}

export function markdownToSafeHtml(markdown: string): string {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const blocks: string[] = [];
  let inUl = false;
  let inOl = false;

  const closeLists = () => {
    if (inUl) {
      blocks.push("</ul>");
      inUl = false;
    }
    if (inOl) {
      blocks.push("</ol>");
      inOl = false;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      closeLists();
      continue;
    }
    if (line.startsWith("### ")) {
      closeLists();
      blocks.push(`<h3>${formatInlineMarkdown(line.slice(4))}</h3>`);
    } else if (line.startsWith("## ")) {
      closeLists();
      blocks.push(`<h2>${formatInlineMarkdown(line.slice(3))}</h2>`);
    } else if (line.startsWith("# ")) {
      closeLists();
      blocks.push(`<h2>${formatInlineMarkdown(line.slice(2))}</h2>`);
    } else if (/^[-*]\s+/.test(line)) {
      if (inOl) {
        blocks.push("</ol>");
        inOl = false;
      }
      if (!inUl) {
        blocks.push("<ul>");
        inUl = true;
      }
      blocks.push(`<li>${formatInlineMarkdown(line.replace(/^[-*]\s+/, ""))}</li>`);
    } else if (/^\d+\.\s+/.test(line)) {
      if (inUl) {
        blocks.push("</ul>");
        inUl = false;
      }
      if (!inOl) {
        blocks.push("<ol>");
        inOl = true;
      }
      blocks.push(`<li>${formatInlineMarkdown(line.replace(/^\d+\.\s+/, ""))}</li>`);
    } else {
      closeLists();
      blocks.push(`<p>${formatInlineMarkdown(line)}</p>`);
    }
  }
  closeLists();
  return blocks.join("") || "<p><br></p>";
}

function serializeNode(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return (node.textContent ?? "").replace(/\u00a0/g, " ");
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return "";
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();
  const childText = Array.from(el.childNodes).map(serializeNode).join("");

  switch (tag) {
    case "br":
      return "\n";
    case "strong":
    case "b":
      return childText.trim() ? `**${childText.trim()}**` : "";
    case "em":
    case "i":
      return childText.trim() ? `*${childText.trim()}*` : "";
    case "h1":
    case "h2":
      return childText.trim() ? `## ${childText.trim()}\n\n` : "";
    case "h3":
    case "h4":
      return childText.trim() ? `### ${childText.trim()}\n\n` : "";
    case "ul": {
      const items = Array.from(el.children)
        .map((li) => `- ${Array.from(li.childNodes).map(serializeNode).join("").trim()}`)
        .filter((line) => line !== "-");
      return items.length ? `${items.join("\n")}\n\n` : "";
    }
    case "ol": {
      const items = Array.from(el.children)
        .map((li, idx) => `${idx + 1}. ${Array.from(li.childNodes).map(serializeNode).join("").trim()}`)
        .filter((line) => !/^\d+\.\s*$/.test(line));
      return items.length ? `${items.join("\n")}\n\n` : "";
    }
    case "li":
      return `- ${childText.trim()}\n`;
    case "p":
    case "div":
      return childText.trim() ? `${childText.trim()}\n\n` : "";
    default:
      return childText;
  }
}

export function htmlToMarkdown(html: string): string {
  if (typeof DOMParser === "undefined") {
    return html.replace(/<[^>]+>/g, " ").trim();
  }
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, "text/html");
  const root = doc.body.firstElementChild;
  if (!root) return "";
  return Array.from(root.childNodes)
    .map(serializeNode)
    .join("")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function RichTextJdEditor({
  value,
  onChange,
  placeholder = "Write or generate a structured job description...",
  disabled = false,
  syncToken = 0,
}: RichTextJdEditorProps) {
  const [mode, setMode] = useState<"visual" | "source" | "preview">("visual");
  const [copied, setCopied] = useState(false);
  const editorRef = useRef<HTMLDivElement | null>(null);
  const lastEmittedRef = useRef<string>(value);

  useEffect(() => {
    if (!editorRef.current || mode !== "visual") return;
    if (syncToken > 0 || value !== lastEmittedRef.current) {
      editorRef.current.innerHTML = markdownToSafeHtml(value);
      lastEmittedRef.current = value;
    }
  }, [value, mode, syncToken]);

  const emitFromEditor = () => {
    if (!editorRef.current) return;
    const md = htmlToMarkdown(editorRef.current.innerHTML);
    lastEmittedRef.current = md;
    onChange(md);
  };

  const applyFormat = (command: string, commandArg?: string) => {
    if (disabled || mode !== "visual") return;
    editorRef.current?.focus();
    if (typeof document.execCommand === "function") {
      document.execCommand(command, false, commandArg);
    }
    emitFromEditor();
  };

  const handleCopy = async () => {
    if (!value.trim()) {
      toast.error("Job description is empty.");
      return;
    }
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      toast.success("Job description copied to clipboard");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Unable to copy job description.");
    }
  };

  return (
    <div className="rounded-xl border border-border bg-card overflow-hidden">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/40 px-3 py-2">
        <div className="flex flex-wrap items-center gap-1">
          {mode === "visual" && (
            <>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                onMouseDown={(e) => {
                  e.preventDefault();
                  applyFormat("formatBlock", "h2");
                }}
                disabled={disabled}
                title="Section Heading"
              >
                <Heading2 className="h-3.5 w-3.5 mr-1" />
                Heading
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground"
                onMouseDown={(e) => {
                  e.preventDefault();
                  applyFormat("bold");
                }}
                disabled={disabled}
                aria-label="Bold"
                title="Bold"
              >
                <Bold className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground"
                onMouseDown={(e) => {
                  e.preventDefault();
                  applyFormat("italic");
                }}
                disabled={disabled}
                aria-label="Italic"
                title="Italic"
              >
                <Italic className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground"
                onMouseDown={(e) => {
                  e.preventDefault();
                  applyFormat("insertUnorderedList");
                }}
                disabled={disabled}
                aria-label="Bullet list"
                title="Bullet list"
              >
                <List className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground"
                onMouseDown={(e) => {
                  e.preventDefault();
                  applyFormat("insertOrderedList");
                }}
                disabled={disabled}
                aria-label="Numbered list"
                title="Numbered list"
              >
                <ListOrdered className="h-3.5 w-3.5" />
              </Button>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <div className="inline-flex rounded-lg border border-border bg-background p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setMode("visual")}
              className={cn(
                "inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-colors",
                mode === "visual"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Edit3 className="h-3 w-3" />
              Edit
            </button>
            <button
              type="button"
              onClick={() => setMode("source")}
              className={cn(
                "rounded-md px-2.5 py-1 font-medium transition-colors",
                mode === "source"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Plain Text
            </button>
            <button
              type="button"
              onClick={() => setMode("preview")}
              className={cn(
                "inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-colors",
                mode === "preview"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Eye className="h-3 w-3" />
              Preview JD
            </button>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 px-2.5 text-xs gap-1"
            onClick={() => void handleCopy()}
          >
            {copied ? (
              <>
                <Check className="h-3 w-3 text-emerald-500" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" />
                Copy JD
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Body */}
      {mode === "visual" && (
        <div className="relative">
          {!value.trim() && (
            <div className="pointer-events-none absolute top-4 left-4 text-sm text-muted-foreground/70">
              {placeholder}
            </div>
          )}
          <div
            ref={editorRef}
            role="textbox"
            aria-label="Job Description Editor"
            aria-multiline="true"
            contentEditable={!disabled}
            suppressContentEditableWarning
            onInput={emitFromEditor}
            className={cn(
              "min-h-[280px] max-h-[540px] overflow-y-auto px-4 py-4 text-sm leading-relaxed text-foreground focus:outline-none",
              "[&_h2]:mt-4 [&_h2]:mb-2 [&_h2]:text-base [&_h2]:font-semibold [&_h2]:text-foreground",
              "[&_h3]:mt-3 [&_h3]:mb-1.5 [&_h3]:text-sm [&_h3]:font-semibold",
              "[&_p]:mb-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:mb-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:mb-2 [&_li]:mb-1",
            )}
          />
        </div>
      )}

      {mode === "source" && (
        <Textarea
          aria-label="Job Description Plain Text Editor"
          value={value}
          onChange={(e) => {
            lastEmittedRef.current = e.target.value;
            onChange(e.target.value);
          }}
          disabled={disabled}
          placeholder={placeholder}
          rows={14}
          className="min-h-[280px] w-full resize-y border-0 rounded-none bg-transparent px-4 py-3 text-sm leading-relaxed focus-visible:ring-0"
        />
      )}

      {mode === "preview" && (
        <div className="min-h-[280px] max-h-[540px] overflow-y-auto px-5 py-4">
          {value.trim() ? (
            <div className="prose prose-sm dark:prose-invert max-w-none text-foreground [&_h2]:text-base [&_h2]:font-semibold [&_h2]:mt-4 [&_h2]:mb-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:mb-2.5 [&_li]:mb-1">
              <ReactMarkdown>{value}</ReactMarkdown>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              No job description content yet. Switch to Edit or click Generate JD with AI.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
