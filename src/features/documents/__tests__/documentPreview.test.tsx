import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import type { AxiosResponse } from "axios";
import apiInstance from "@/api/apiInstance";
import { documentsApi } from "../api/documentsApi";
import { DocumentPreviewSheet } from "../components/DocumentPreviewSheet";
import type { DocumentItem } from "../lib/types";

function blobResponse(
  blob: Blob,
  headers: Record<string, string> = {},
): AxiosResponse<Blob> {
  return {
    data: blob,
    status: 200,
    statusText: "OK",
    headers,
    config: {} as AxiosResponse["config"],
  };
}

const BASE_DOC: DocumentItem = {
  id: "11111111-1111-4111-8111-111111111111",
  source: "employee",
  title: "PAN Card",
  fileName: "pan_card.pdf",
  employeeId: "emp-1",
  employeeName: "Asha Sharma",
  employeeCode: "EMP-101",
  categoryId: "cat-1",
  categoryName: "Identity Proof",
  categoryGroup: "Employee Documents",
  documentType: "PAN",
  uploadedByName: "Asha Sharma",
  uploadedAt: "2026-12-01",
  isExpired: false,
  status: "PENDING",
  isVerified: false,
  fileSize: "12 KB",
  fileType: "pdf",
  fileUrl: "/documents/employees/11111111-1111-4111-8111-111111111111/download",
  previewUrl: "/documents/employees/11111111-1111-4111-8111-111111111111/preview",
};

describe("Employee Document Preview & Verification Flow", () => {
  const createObjectURLMock = vi.fn(() => "blob:http://localhost:3000/mock-object-url");
  const revokeObjectURLMock = vi.fn();

  beforeEach(() => {
    createObjectURLMock.mockClear();
    revokeObjectURLMock.mockClear();
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL: createObjectURLMock,
      revokeObjectURL: revokeObjectURLMock,
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("calls authenticated /preview endpoint with download=false and parses Blob error without extra fallback calls", async () => {
    const getSpy = vi
      .spyOn(apiInstance, "get")
      .mockResolvedValueOnce(
        blobResponse(new Blob(["%PDF-1.4\n%test"], { type: "application/pdf" }), {
          "content-disposition": 'inline; filename="pan_card.pdf"',
        }),
      );

    const previewRes = await documentsApi.downloadDocument(BASE_DOC.id, "employee", BASE_DOC.title, {
      log: false,
      mode: "preview",
    });

    expect(previewRes.blob.type).toBe("application/pdf");
    expect(getSpy).toHaveBeenCalledTimes(1);
    expect(getSpy).toHaveBeenCalledWith(
      `/documents/employees/${BASE_DOC.id}/preview`,
      expect.objectContaining({
        params: { download: false },
        responseType: "blob",
      }),
    );

    const errBlob = new Blob([JSON.stringify({ message: "File missing from storage." })], {
      type: "application/json",
    });
    getSpy.mockRejectedValueOnce({
      response: { status: 404, data: errBlob },
    });

    await expect(
      documentsApi.downloadDocument(BASE_DOC.id, "employee", BASE_DOC.title, {
        log: false,
        mode: "preview",
      }),
    ).rejects.toMatchObject({
      message: "File missing from storage.",
      response: { status: 404 },
    });

    // Only the failing preview call occurred (no spurious /download or /versions calls)
    expect(getSpy).toHaveBeenCalledTimes(2);
  });

  it("renders inline PDF preview, revokes object URL on close, and does not auto-approve", async () => {
    vi.spyOn(apiInstance, "get").mockResolvedValue(
      blobResponse(new Blob(["%PDF-1.4\n%valid"], { type: "application/pdf" }), {
        "content-disposition": 'inline; filename="pan_card.pdf"',
      }),
    );
    const onVerify = vi.fn();

    const { rerender } = render(
      <DocumentPreviewSheet
        doc={BASE_DOC}
        open={true}
        onOpenChange={vi.fn()}
        onVerify={onVerify}
        onRejectPrompt={vi.fn()}
        onRequestReuploadPrompt={vi.fn()}
        isVerifying={false}
        userRole="hr_admin"
      />,
    );

    await waitFor(() => {
      const iframe = screen.getByTitle("PAN Card") as HTMLIFrameElement;
      expect(iframe.src).toBe("blob:http://localhost:3000/mock-object-url");
      expect(iframe.getAttribute("sandbox")).toBeNull();
    });

    // Previewing must never automatically verify/approve a PENDING document
    expect(onVerify).not.toHaveBeenCalled();

    // Closing the preview sheet must revoke the blob object URL
    rerender(
      <DocumentPreviewSheet
        doc={BASE_DOC}
        open={false}
        onOpenChange={vi.fn()}
        onVerify={onVerify}
        onRejectPrompt={vi.fn()}
        onRequestReuploadPrompt={vi.fn()}
        isVerifying={false}
        userRole="hr_admin"
      />,
    );

    await waitFor(() => {
      expect(revokeObjectURLMock).toHaveBeenCalledWith("blob:http://localhost:3000/mock-object-url");
    });
  });

  it("renders inline PNG/JPEG image preview and triggers explicit Verify & Approve", async () => {
    const imgDoc: DocumentItem = {
      ...BASE_DOC,
      title: "Passport Photo",
      fileName: "photo.png",
      fileType: "png",
    };

    vi.spyOn(apiInstance, "get").mockResolvedValue(
      blobResponse(new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: "image/png" })),
    );
    const onVerify = vi.fn();

    render(
      <DocumentPreviewSheet
        doc={imgDoc}
        open={true}
        onOpenChange={vi.fn()}
        onVerify={onVerify}
        onRejectPrompt={vi.fn()}
        onRequestReuploadPrompt={vi.fn()}
        isVerifying={false}
        userRole="hr_admin"
      />,
    );

    await waitFor(() => {
      const img = screen.getByAltText("Passport Photo") as HTMLImageElement;
      expect(img.src).toBe("blob:http://localhost:3000/mock-object-url");
    });

    expect(onVerify).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Verify & Approve/i }));
    expect(onVerify).toHaveBeenCalledWith(imgDoc);
  });

  it("shows error state and recovers cleanly when Retry Loading is clicked", async () => {
    const getSpy = vi
      .spyOn(apiInstance, "get")
      .mockRejectedValueOnce({
        response: {
          status: 404,
          data: new Blob([JSON.stringify({ message: "File missing from storage." })], {
            type: "application/json",
          }),
        },
      })
      .mockResolvedValueOnce(
        blobResponse(new Blob(["%PDF-1.4\n%recovered"], { type: "application/pdf" })),
      );

    render(
      <DocumentPreviewSheet
        doc={BASE_DOC}
        open={true}
        onOpenChange={vi.fn()}
        onVerify={vi.fn()}
        onRejectPrompt={vi.fn()}
        onRequestReuploadPrompt={vi.fn()}
        isVerifying={false}
        userRole="hr_admin"
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("File Missing From Storage")).toBeTruthy();
      expect(screen.getByText(/File missing from storage\./i)).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Retry Loading/i }));

    await waitFor(() => {
      const iframe = screen.getByTitle("PAN Card") as HTMLIFrameElement;
      expect(iframe.src).toBe("blob:http://localhost:3000/mock-object-url");
    });
    expect(getSpy).toHaveBeenCalledTimes(2);
  });

  it("allows uploading a replacement file directly when 404 File Missing From Storage occurs", async () => {
    const getSpy = vi
      .spyOn(apiInstance, "get")
      .mockRejectedValueOnce({
        response: {
          status: 404,
          data: new Blob([JSON.stringify({ message: "File missing from storage." })], {
            type: "application/json",
          }),
        },
      })
      .mockResolvedValueOnce(
        blobResponse(new Blob(["%PDF-1.4\n%replaced"], { type: "application/pdf" })),
      );
    const onReplaceFile = vi.fn().mockResolvedValue(undefined);

    const { baseElement } = render(
      <DocumentPreviewSheet
        doc={BASE_DOC}
        open={true}
        onOpenChange={vi.fn()}
        onVerify={vi.fn()}
        onRejectPrompt={vi.fn()}
        onRequestReuploadPrompt={vi.fn()}
        onReplaceFile={onReplaceFile}
        isVerifying={false}
        userRole="hr_admin"
      />,
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Upload Replacement/i })).toBeTruthy();
    });

    const input = baseElement.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input).toBeTruthy();
    const replacement = new File([new Blob(["%PDF-1.4\n%new"])], "replacement.pdf", {
      type: "application/pdf",
    });
    fireEvent.change(input, { target: { files: [replacement] } });

    await waitFor(() => {
      expect(onReplaceFile).toHaveBeenCalledWith(BASE_DOC, replacement);
      const iframe = screen.getByTitle("PAN Card") as HTMLIFrameElement;
      expect(iframe.src).toBe("blob:http://localhost:3000/mock-object-url");
    });
    expect(getSpy).toHaveBeenCalledTimes(2);
  });

  it("shows secure Download to View option for DOCX files without auto-fetching inline preview blob", async () => {
    const docxDoc: DocumentItem = {
      ...BASE_DOC,
      title: "Employment Offer",
      fileName: "offer.docx",
      fileType: "docx",
    };

    const getSpy = vi.spyOn(apiInstance, "get").mockResolvedValue(
      blobResponse(
        new Blob(["PK\x03\x04mock"], {
          type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        }),
        { "content-disposition": 'attachment; filename="offer.docx"' },
      ),
    );

    render(
      <DocumentPreviewSheet
        doc={docxDoc}
        open={true}
        onOpenChange={vi.fn()}
        onVerify={vi.fn()}
        onRejectPrompt={vi.fn()}
        onRequestReuploadPrompt={vi.fn()}
        isVerifying={false}
        userRole="hr_admin"
      />,
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Download to View/i })).toBeTruthy();
    });
    expect(getSpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /Download to View/i }));

    await waitFor(() => {
      expect(getSpy).toHaveBeenCalledWith(
        `/documents/employees/${docxDoc.id}/download`,
        expect.objectContaining({
          params: { download: true },
          responseType: "blob",
        }),
      );
    });
  });
});
