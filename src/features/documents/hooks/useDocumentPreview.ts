import { useState, useEffect, useCallback, useRef } from "react";
import { toast } from "sonner";
import { getErrorMessage } from "@/api/utils";
import { documentsApi } from "../api/documentsApi";
import { extractFilenameFromHeader } from "../lib/validation";
import type { DocumentItem } from "../lib/types";

export interface DocumentPreviewState {
  blobUrl: string | null;
  mimeType: string;
  isLoading: boolean;
  error: string | null;
  errorCode?: number;
}

function getMimeTypeFromFileType(fileType: DocumentItem["fileType"] | undefined): string {
  switch (fileType) {
    case "pdf":
      return "application/pdf";
    case "png":
      return "image/png";
    case "jpg":
      return "image/jpeg";
    case "webp":
      return "image/webp";
    case "docx":
      return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    case "doc":
      return "application/msword";
    default:
      return "application/octet-stream";
  }
}

function isInlinePreviewMime(mimeType: string): boolean {
  const clean = mimeType.split(";")[0].trim().toLowerCase();
  return (
    clean === "application/pdf" ||
    clean.startsWith("image/") ||
    clean === "text/plain"
  );
}

async function resolvePreviewBlob(
  blob: Blob,
  docFileType: DocumentItem["fileType"] | undefined,
): Promise<{ blob: Blob; mimeType: string }> {
  let mimeType = (blob.type || "").split(";")[0].trim().toLowerCase();
  if (!mimeType || mimeType === "application/octet-stream") {
    const fallbackMime = getMimeTypeFromFileType(docFileType);
    if (fallbackMime !== "application/octet-stream") {
      mimeType = fallbackMime;
    } else {
      try {
        const header = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
        if (header[0] === 0x25 && header[1] === 0x50 && header[2] === 0x44 && header[3] === 0x46) {
          mimeType = "application/pdf";
        } else if (header[0] === 0x89 && header[1] === 0x50 && header[2] === 0x4e && header[3] === 0x47) {
          mimeType = "image/png";
        } else if (header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff) {
          mimeType = "image/jpeg";
        } else if (
          header[0] === 0x52 &&
          header[1] === 0x49 &&
          header[2] === 0x46 &&
          header[3] === 0x46 &&
          header[8] === 0x57 &&
          header[9] === 0x45 &&
          header[10] === 0x42 &&
          header[11] === 0x50
        ) {
          mimeType = "image/webp";
        }
      } catch {
        // Keep existing MIME if header sniff fails
      }
    }
  }

  const resolvedMime = mimeType || "application/octet-stream";
  if (resolvedMime !== blob.type) {
    return { blob: new Blob([blob], { type: resolvedMime }), mimeType: resolvedMime };
  }
  return { blob, mimeType: resolvedMime };
}

export function useDocumentPreview(doc: DocumentItem | null) {
  const [state, setState] = useState<DocumentPreviewState>({
    blobUrl: null,
    mimeType: "",
    isLoading: false,
    error: null,
  });

  const createdUrlRef = useRef<string | null>(null);
  const requestIdRef = useRef<number>(0);

  const revokeCreatedUrl = useCallback(() => {
    if (createdUrlRef.current) {
      URL.revokeObjectURL(createdUrlRef.current);
      createdUrlRef.current = null;
    }
  }, []);

  const loadPreviewBlob = useCallback(async () => {
    const docId = doc?.id;
    const docSource = doc?.source;
    const docFileUrl = doc?.fileUrl;
    const docFileType = doc?.fileType;
    const docTitle = doc?.title || "Document";

    // Always advance request ID so any previous in-flight preview response is discarded safely
    const currentRequestId = ++requestIdRef.current;

    if (!docId || !docSource) {
      revokeCreatedUrl();
      setState({
        blobUrl: null,
        mimeType: "",
        isLoading: false,
        error: null,
        errorCode: undefined,
      });
      return;
    }

    // Word files (.doc / .docx) do not render inline in browsers — surface download view directly
    if (docFileType === "docx" || docFileType === "doc") {
      revokeCreatedUrl();
      setState({
        blobUrl: null,
        mimeType: getMimeTypeFromFileType(docFileType),
        isLoading: false,
        error: null,
        errorCode: undefined,
      });
      return;
    }

    // If doc already has a local blob: or data: URL
    if (docFileUrl?.startsWith("blob:") || docFileUrl?.startsWith("data:")) {
      revokeCreatedUrl();
      setState({
        blobUrl: docFileUrl,
        mimeType: getMimeTypeFromFileType(docFileType),
        isLoading: false,
        error: null,
        errorCode: undefined,
      });
      return;
    }

    revokeCreatedUrl();
    setState({
      blobUrl: null,
      mimeType: "",
      isLoading: true,
      error: null,
      errorCode: undefined,
    });

    try {
      const res = await documentsApi.downloadDocument(docId, docSource, docTitle, {
        log: false,
        mode: "preview",
      });

      if (currentRequestId !== requestIdRef.current) {
        return;
      }

      const rawBlob =
        res.blob && res.blob.size > 0 && !res.blob.type.includes("application/json")
          ? res.blob
          : null;

      if (rawBlob && rawBlob.size > 0) {
        const resolved = await resolvePreviewBlob(rawBlob, docFileType);
        if (currentRequestId !== requestIdRef.current) {
          return;
        }
        if (resolved.mimeType.includes("text/html") || resolved.mimeType.includes("application/json")) {
          throw new Error("Document content cannot be previewed inline.");
        }
        if (!isInlinePreviewMime(resolved.mimeType)) {
          revokeCreatedUrl();
          setState({
            blobUrl: null,
            mimeType: resolved.mimeType,
            isLoading: false,
            error: null,
            errorCode: undefined,
          });
          return;
        }

        const objectUrl = URL.createObjectURL(resolved.blob);
        if (currentRequestId !== requestIdRef.current) {
          URL.revokeObjectURL(objectUrl);
          return;
        }
        revokeCreatedUrl();
        createdUrlRef.current = objectUrl;

        setState({
          blobUrl: objectUrl,
          mimeType: resolved.mimeType,
          isLoading: false,
          error: null,
          errorCode: undefined,
        });
        return;
      }

      if (res.directUrl && /^https?:\/\//i.test(res.directUrl)) {
        setState({
          blobUrl: res.directUrl,
          mimeType: getMimeTypeFromFileType(docFileType),
          isLoading: false,
          error: null,
          errorCode: undefined,
        });
        return;
      }

      throw new Error("Received empty document file from server.");
    } catch (err: unknown) {
      if (currentRequestId !== requestIdRef.current) return;

      const status = (err as { response?: { status?: number } })?.response?.status;
      let errorMsg = getErrorMessage(err, "Failed to load document preview.");
      if (status === 401) {
        errorMsg = "Authentication required. Please sign in again.";
      } else if (status === 403) {
        errorMsg = "You do not have permission to view this document.";
      } else if (status === 404) {
        errorMsg = getErrorMessage(err, "Document file not found on storage.");
      } else if (status && status >= 500) {
        errorMsg = getErrorMessage(err, "Server failed to load document preview. Please retry.");
      }

      setState({
        blobUrl: null,
        mimeType: "",
        isLoading: false,
        error: errorMsg,
        errorCode: status,
      });
    }
  }, [doc?.id, doc?.source, doc?.fileUrl, doc?.fileType, doc?.title, revokeCreatedUrl]);

  useEffect(() => {
    loadPreviewBlob();

    return () => {
      requestIdRef.current += 1;
      revokeCreatedUrl();
    };
  }, [loadPreviewBlob, revokeCreatedUrl]);

  // Authenticated Download Trigger (logs audit event)
  const download = useCallback(async () => {
    const docId = doc?.id;
    const docSource = doc?.source;
    const docTitle = doc?.title || "Document";
    const docFileName = doc?.fileName;
    const docFileType = doc?.fileType;

    if (!docId || !docSource) {
      toast.error("Document cannot be downloaded: invalid document identifier.");
      return;
    }

    const toastId = toast.loading(`Downloading ${docTitle}...`);
    try {
      const res = await documentsApi.downloadDocument(docId, docSource, docTitle, {
        log: true,
        mode: "download",
      });
      const filename = extractFilenameFromHeader(
        res.contentDisposition,
        docFileName || docTitle,
        docFileType
      );

      if (res.blob && res.blob.size > 0 && !res.blob.type.includes("application/json")) {
        const url = URL.createObjectURL(res.blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = filename;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();

        setTimeout(() => URL.revokeObjectURL(url), 60_000);
        toast.success(`Downloaded ${filename}`, { id: toastId });
      } else if (res.directUrl && /^https?:\/\//i.test(res.directUrl)) {
        window.open(res.directUrl, "_blank", "noopener,noreferrer");
        toast.success(`Opened ${filename}`, { id: toastId });
      } else {
        throw new Error("Received empty document file from server.");
      }
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      let errorMsg = getErrorMessage(err, `Failed to download ${docTitle}.`);
      if (status === 401) errorMsg = "Session expired. Please log in again.";
      else if (status === 403) errorMsg = "Permission denied to download this document.";
      else if (status === 404) errorMsg = getErrorMessage(err, "Document file not found on storage.");

      toast.error(errorMsg, { id: toastId });
    }
  }, [doc?.id, doc?.source, doc?.title, doc?.fileName, doc?.fileType]);

  return {
    ...state,
    retry: loadPreviewBlob,
    download,
  };
}
