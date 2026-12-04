import { useMemo } from "react";

const ALLOWED_TAGS = new Set([
  "p",
  "br",
  "hr",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "del",
  "ul",
  "ol",
  "li",
  "blockquote",
  "pre",
  "code",
  "h1",
  "h2",
  "h3",
  "h4",
  "a",
  "span",
  "div",
]);

const DROP_WITH_CHILDREN = new Set([
  "script",
  "style",
  "iframe",
  "object",
  "embed",
  "svg",
  "math",
  "noscript",
  "template",
]);

function isSafeHref(rawHref: string | null): string | null {
  if (!rawHref) return null;
  const trimmed = rawHref.trim();
  const compact = Array.from(trimmed)
    .filter((ch) => ch.charCodeAt(0) > 0x20)
    .join("")
    .toLowerCase();
  if (compact.startsWith("/") || compact.startsWith("#")) return trimmed;
  if (
    compact.startsWith("https://") ||
    compact.startsWith("http://") ||
    compact.startsWith("mailto:")
  ) {
    return trimmed;
  }
  return null;
}

export function sanitizeHtmlForDisplay(rawHtml: string): string {
  const input = (rawHtml || "").trim();
  if (!input) return "";

  if (typeof DOMParser === "undefined") {
    return stripHtmlToPlainText(input);
  }

  const doc = new DOMParser().parseFromString(input, "text/html");
  const cleanNode = (node: Node): Node | null => {
    if (node.nodeType === Node.TEXT_NODE) {
      return document.createTextNode(node.textContent || "");
    }
    if (node.nodeType !== Node.ELEMENT_NODE) {
      return null;
    }
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    if (DROP_WITH_CHILDREN.has(tag)) {
      return null;
    }
    if (!ALLOWED_TAGS.has(tag)) {
      const frag = document.createDocumentFragment();
      el.childNodes.forEach((child) => {
        const cleanedChild = cleanNode(child);
        if (cleanedChild) frag.appendChild(cleanedChild);
      });
      return frag;
    }

    const cleanEl = document.createElement(tag);
    if (tag === "a") {
      const safeHref = isSafeHref(el.getAttribute("href"));
      if (safeHref) {
        cleanEl.setAttribute("href", safeHref);
        cleanEl.setAttribute("target", "_blank");
        cleanEl.setAttribute("rel", "noopener noreferrer");
        cleanEl.className = "text-primary underline hover:opacity-80";
      }
    }
    el.childNodes.forEach((child) => {
      const cleanedChild = cleanNode(child);
      if (cleanedChild) cleanEl.appendChild(cleanedChild);
    });
    return cleanEl;
  };

  const container = document.createElement("div");
  doc.body.childNodes.forEach((child) => {
    const cleaned = cleanNode(child);
    if (cleaned) container.appendChild(cleaned);
  });
  return container.innerHTML;
}

export function stripHtmlToPlainText(rawHtml?: string | null): string {
  const input = (rawHtml || "").trim();
  if (!input) return "";
  if (typeof DOMParser !== "undefined") {
    const doc = new DOMParser().parseFromString(input, "text/html");
    doc.querySelectorAll("script,style,iframe,object,embed").forEach((el) => el.remove());
    doc.querySelectorAll("br").forEach((br) => br.replaceWith(" "));
    doc.querySelectorAll("p,div,li,h1,h2,h3,h4,blockquote,pre,tr").forEach((blk) => {
      blk.append(" ");
    });
    return (doc.body.textContent || "")
      .replace(/\u00a0/g, " ")
      .replace(/\u200b|\u200c|\u200d|\ufeff/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }
  return input
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function SanitizedRichText({
  html,
  className = "",
}: {
  html: string;
  className?: string;
}) {
  const safeHtml = useMemo(() => sanitizeHtmlForDisplay(html), [html]);

  return (
    <div
      className={`prose prose-sm dark:prose-invert max-w-none break-words [&_p]:my-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_blockquote]:border-l-2 [&_blockquote]:border-primary/40 [&_blockquote]:pl-3 [&_blockquote]:italic [&_h2]:text-base [&_h2]:font-bold [&_h3]:text-sm [&_h3]:font-semibold ${className}`}
      dangerouslySetInnerHTML={{ __html: safeHtml }}
    />
  );
}
