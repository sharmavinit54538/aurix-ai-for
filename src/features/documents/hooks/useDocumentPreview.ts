import { useState, useEffect, useCallback, useRef } from "react";
import { toast } from "sonner";
import { apiInstance } from "@/api";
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
    case "docx":
      return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    case "doc":
      return "application/msword";
    default:
      return "application/octet-stream";
  }
}

async function resolvePreviewBlob(
  blob: Blob,
  docFileType: DocumentItem["fileType"] | undefined,
): Promise<{ blob: Blob; mimeType: string }> {
  let mimeType = blob.type;
  if (!mimeType || mimeType === "application/octet-stream") {
    const fallbackMime = getMimeTypeFromFileType(docFileType);
    if (fallbackMime !== "application/octet-stream") {
      mimeType = fallbackMime;
    } else {
      try {
        const header = new Uint8Array(await blob.slice(0, 8).arrayBuffer());
        if (header[0] === 0x25 && header[1] === 0x50 && header[2] === 0x44 && header[3] === 0x46) {
          mimeType = "application/pdf";
        } else if (header[0] === 0x89 && header[1] === 0x50 && header[2] === 0x4e && header[3] === 0x47) {
          mimeType = "image/png";
        } else if (header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff) {
          mimeType = "image/jpeg";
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

  const loadPreviewBlob = useCallback(async () => {
    const docId = doc?.id;
    const docSource = doc?.source;
    const docFileUrl = doc?.fileUrl;
    const docFileType = doc?.fileType;
    const docTitle = doc?.title || "Document";

    if (!docId || !docSource) {
      if (createdUrlRef.current) {
        URL.revokeObjectURL(createdUrlRef.current);
        createdUrlRef.current = null;
      }
      setState({
        blobUrl: null,
        mimeType: "",
        isLoading: false,
        error: null,
      });
      return;
    }

    const currentRequestId = ++requestIdRef.current;

    // If doc already has a local blob: or data: URL
    if (docFileUrl?.startsWith("blob:") || docFileUrl?.startsWith("data:")) {
      setState({
        blobUrl: docFileUrl,
        mimeType: getMimeTypeFromFileType(docFileType),
        isLoading: false,
        error: null,
      });
      return;
    }

    setState((prev) => ({ ...prev, isLoading: true, error: null }));

    try {
      let rawBlob: Blob | null = null;
      let directUrl: string | undefined;

      try {
        const res = await documentsApi.downloadDocument(docId, docSource, docTitle, { log: false });
        if (res.blob && res.blob.size > 0 && !res.blob.type.includes("application/json")) {
          rawBlob = res.blob;
        }
        directUrl = res.directUrl;
      } catch (primaryErr) {
        const expectedDownloadPath =
          docSource === "company"
            ? `/documents/company/${docId}/download`
            : `/documents/employees/${docId}/download`;
        const isSameDownloadEndpoint =
          typeof docFileUrl === "string" &&
          (docFileUrl === expectedDownloadPath ||
            docFileUrl === `/api/v1${expectedDownloadPath}` ||
            docFileUrl.endsWith(expectedDownloadPath));

        // Fall back to doc.fileUrl only when it points to a different URL than the failed /download endpoint
        if (
          docFileUrl &&
          !isSameDownloadEndpoint &&
          (docFileUrl.startsWith("http://") || docFileUrl.startsWith("https://") || docFileUrl.startsWith("/"))
        ) {
          try {
            if (docFileUrl.startsWith("/")) {
              const fallbackRes = await apiInstance.get(docFileUrl, { responseType: "blob" });
              if (fallbackRes.data instanceof Blob && fallbackRes.data.size > 0) {
                rawBlob = fallbackRes.data;
              }
            } else {
              const fetched = await fetch(docFileUrl);
              if (fetched.ok) {
                const fetchedBlob = await fetched.blob();
                if (fetchedBlob.size > 0) rawBlob = fetchedBlob;
              } else {
                directUrl = docFileUrl;
              }
            }
          } catch {
            directUrl = docFileUrl;
          }
        }
        if (!rawBlob && !directUrl) {
          throw primaryErr;
        }
      }

      // Stale response guard: ignore if a newer request has started
      if (currentRequestId !== requestIdRef.current) {
        return;
      }

      if (rawBlob && rawBlob.size > 0) {
        const resolved = await resolvePreviewBlob(rawBlob, docFileType);
        if (currentRequestId !== requestIdRef.current) {
          return;
        }
        if (createdUrlRef.current) {
          URL.revokeObjectURL(createdUrlRef.current);
        }
        const objectUrl = URL.createObjectURL(resolved.blob);
        createdUrlRef.current = objectUrl;

        setState({
          blobUrl: objectUrl,
          mimeType: resolved.mimeType,
          isLoading: false,
          error: null,
        });
        return;
      }

      if (directUrl) {
        setState({
          blobUrl: directUrl,
          mimeType: getMimeTypeFromFileType(docFileType),
          isLoading: false,
          error: null,
        });
        return;
      }

      throw new Error("Received empty document file from server.");
    } catch (err: unknown) {
      // Stale response guard: ignore if a newer request has started
      if (currentRequestId !== requestIdRef.current) return;

      const status = (err as { response?: { status?: number } })?.response?.status;
      let errorMsg = "Failed to load document preview.";
      if (status === 401) {
        errorMsg = "Authentication required. Please sign in again.";
      } else if (status === 403) {
        errorMsg = "You do not have permission to view this document.";
      } else if (status === 404) {
        errorMsg = "Document file not found on server.";
      } else {
        errorMsg = getErrorMessage(err, "Failed to load document preview.");
      }

      setState({
        blobUrl: null,
        mimeType: "",
        isLoading: false,
        error: errorMsg,
        errorCode: status,
      });
    }
  }, [doc?.id, doc?.source, doc?.fileUrl, doc?.fileType, doc?.title]);

  useEffect(() => {
    loadPreviewBlob();

    return () => {
      if (createdUrlRef.current) {
        URL.revokeObjectURL(createdUrlRef.current);
        createdUrlRef.current = null;
      }
    };
  }, [loadPreviewBlob]);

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
      const res = await documentsApi.downloadDocument(docId, docSource, docTitle, { log: true });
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
      } else if (res.directUrl || doc?.fileUrl) {
        const target = res.directUrl || doc?.fileUrl || "";
        window.open(target, "_blank", "noopener,noreferrer");
        toast.success(`Opened ${filename}`, { id: toastId });
      } else {
        throw new Error("Received empty document file from server.");
      }
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      let errorMsg = `Failed to download ${docTitle}.`;
      if (status === 401) errorMsg = "Session expired. Please log in again.";
      else if (status === 403) errorMsg = "Permission denied to download this document.";
      else if (status === 404) errorMsg = "Document file not found on the server.";
      else errorMsg = getErrorMessage(err, errorMsg);

      toast.error(errorMsg, { id: toastId });
    }
  }, [doc?.id, doc?.source, doc?.title, doc?.fileName, doc?.fileType, doc?.fileUrl]);

  return {
    ...state,
    retry: loadPreviewBlob,
    download,
  };
}
