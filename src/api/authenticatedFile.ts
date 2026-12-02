import { toast } from "sonner";
import apiInstance from "./apiInstance";
import { getErrorMessage } from "./utils";

function extractHeaderFilename(contentDisposition?: string): string | null {
  if (!contentDisposition) return null;
  const utfMatch = contentDisposition.match(/filename\*=UTF-8''([^;\s]+)/i);
  if (utfMatch?.[1]) {
    try {
      return decodeURIComponent(utfMatch[1]);
    } catch {
      return utfMatch[1];
    }
  }
  const plainMatch = contentDisposition.match(/filename="?([^";\n]+)"?/i);
  return plainMatch?.[1]?.trim() || null;
}

function resolveApiRelativeUrl(rawUrl: string): { path: string; isExternal: boolean } {
  const trimmed = rawUrl.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      const base = apiInstance.defaults.baseURL;
      if (base) {
        const baseParsed = new URL(base);
        if (parsed.origin === baseParsed.origin) {
          return { path: `${parsed.pathname}${parsed.search}`, isExternal: false };
        }
      }
      return { path: trimmed, isExternal: true };
    } catch {
      return { path: trimmed, isExternal: true };
    }
  }
  return { path: trimmed, isExternal: false };
}

export async function fetchAuthenticatedFileBlob(
  url: string,
  options?: { mode?: "preview" | "download"; fallbackName?: string },
): Promise<{ blob: Blob; filename: string; contentDisposition?: string }> {
  const mode = options?.mode ?? "download";
  const resolved = resolveApiRelativeUrl(url);

  if (resolved.isExternal) {
    const res = await fetch(resolved.path);
    if (!res.ok) {
      throw new Error(`Failed to fetch document (HTTP ${res.status}).`);
    }
    const blob = await res.blob();
    const cd = res.headers.get("content-disposition") || undefined;
    const filename = extractHeaderFilename(cd) || options?.fallbackName || "document";
    return { blob, filename, contentDisposition: cd };
  }

  let requestPath = resolved.path;
  if (mode === "preview" && /\/documents\/(employees|company)\/[^/]+\/download(\?|$)/i.test(requestPath)) {
    requestPath = requestPath.replace(/\/download(\?|$)/i, "/preview$1");
  }

  try {
    const res = await apiInstance.get(requestPath, {
      params: { download: mode === "download" },
      responseType: "blob",
      headers: { Accept: "application/pdf, image/*, application/octet-stream, */*" },
    });
    const blob = res.data as Blob;
    if (!blob || blob.size === 0) {
      throw new Error("Received empty document file from server.");
    }
    if (blob.type.includes("text/html")) {
      throw new Error("Unexpected HTML response while loading private document.");
    }
    if (blob.type.includes("application/json")) {
      const text = await blob.text();
      const parsed = JSON.parse(text) as { message?: string; detail?: string; error?: string };
      throw new Error(parsed.detail || parsed.message || parsed.error || "Unable to load document.");
    }
    const cd = res.headers?.["content-disposition"] || res.headers?.["Content-Disposition"];
    const filename = extractHeaderFilename(cd) || options?.fallbackName || "document";
    return { blob, filename, contentDisposition: cd };
  } catch (err: unknown) {
    const errObj = err as { response?: { data?: unknown; status?: number } };
    if (errObj?.response?.data instanceof Blob) {
      try {
        const text = await errObj.response.data.text();
        const parsed = JSON.parse(text) as { detail?: string; message?: string; error?: string };
        const msg = parsed.detail || parsed.message || parsed.error;
        if (msg) {
          const enriched = new Error(msg) as Error & { response?: { status?: number } };
          enriched.response = { status: errObj.response.status };
          throw enriched;
        }
      } catch (inner) {
        if (inner instanceof Error && !(inner instanceof SyntaxError)) {
          throw inner;
        }
      }
    }
    throw err;
  }
}

export async function triggerAuthenticatedFileAction(
  url: string,
  options: { mode: "preview" | "download"; fallbackName?: string },
): Promise<void> {
  if (!url) return;

  if (url.startsWith("blob:") || url.startsWith("data:")) {
    if (options.mode === "download") {
      const a = document.createElement("a");
      a.href = url;
      a.download = options.fallbackName || "document";
      document.body.appendChild(a);
      a.click();
      a.remove();
    } else {
      window.open(url, "_blank", "noopener,noreferrer");
    }
    return;
  }

  const label = options.fallbackName || "document";
  const toastId = toast.loading(
    options.mode === "download" ? `Downloading ${label}...` : `Opening ${label}...`,
  );

  try {
    const { blob, filename } = await fetchAuthenticatedFileBlob(url, options);
    const objectUrl = URL.createObjectURL(blob);

    if (options.mode === "download") {
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
      toast.success(`Downloaded ${filename}`, { id: toastId });
    } else {
      const win = window.open(objectUrl, "_blank", "noopener,noreferrer");
      if (!win) {
        const anchor = document.createElement("a");
        anchor.href = objectUrl;
        anchor.download = filename;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
      }
      setTimeout(() => URL.revokeObjectURL(objectUrl), 300_000);
      toast.dismiss(toastId);
    }
  } catch (err: unknown) {
    toast.error(getErrorMessage(err, `Failed to open ${label}.`), { id: toastId });
  }
}
