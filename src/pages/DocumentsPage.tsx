import React, { useState, useCallback } from "react";
import { toast } from "sonner";
import { useAurix } from "@/lib/aurix-store";
import { getErrorMessage } from "@/api/utils";
import { documentsApi } from "@/features/documents/api/documentsApi";
import { extractFilenameFromHeader } from "@/features/documents/lib/validation";
import { normalizeRole } from "@/lib/roles";
import { canDo } from "@/features/documents/lib/permissions";
import { useCurrentEmployeeProfile } from "@/features/documents/hooks/useCurrentEmployeeProfile";
import { useDocumentCategories } from "@/features/documents/hooks/useDocumentCategories";
import { useDocumentSummary } from "@/features/documents/hooks/useDocumentSummary";
import { useDocumentsList } from "@/features/documents/hooks/useDocumentsList";
import { useDocumentMutations } from "@/features/documents/hooks/useDocumentMutations";

import { DocumentsToolbar } from "@/features/documents/components/DocumentsToolbar";
import { DocumentsStatsCards } from "@/features/documents/components/DocumentsStatsCards";
import { DocumentsTable } from "@/features/documents/components/DocumentsTable";
import { ActivityLog } from "@/features/documents/components/ActivityLog";
import { UploadDocumentDialog } from "@/features/documents/components/UploadDocumentDialog";
import { DocumentGeneratorDialog } from "@/features/documents/components/DocumentGeneratorDialog";
import { DocumentPreviewSheet } from "@/features/documents/components/DocumentPreviewSheet";
import { RejectDialog } from "@/features/documents/components/RejectDialog";
import { ReuploadDialog } from "@/features/documents/components/ReuploadDialog";
import { DeleteDialog } from "@/features/documents/components/DeleteDialog";
import type { DocumentFilters, DocumentItem } from "@/features/documents/lib/types";
import { Button } from "@/components/ui/button";

export function DocumentsPage() {
  const ws = useAurix();
  const userRole = ws.user?.role;

  // Resolve caller employee profile UUID
  const { employeeProfileId, isEmployeeRole } = useCurrentEmployeeProfile();

  // Categories
  const {
    categories,
    categoriesMap,
    groupedCategories,
    isLoading: isLoadingCategories,
    isError: isCategoriesError,
    refetch: refetchCategories,
  } = useDocumentCategories();

  // Real Summary & Expiring Stats
  const {
    summary,
    expiringDocs,
    isLoading: isLoadingSummary,
    isError: isSummaryError,
    error: summaryError,
    refetch: refetchSummary,
  } = useDocumentSummary(isEmployeeRole);

  // Table Filters State (Server Pagination, Search, Tabs, Sorting)
  const [filters, setFilters] = useState<DocumentFilters>({
    tab: "all",
    search: "",
    page: 1,
    limit: 10,
    sortBy: "created_at",
    order: "desc",
  });

  const handleFilterChange = useCallback((partial: Partial<DocumentFilters>) => {
    setFilters((prev) => ({
      ...prev,
      ...partial,
      page: partial.page ?? (partial.tab !== undefined || partial.search !== undefined ? 1 : prev.page),
    }));
  }, []);

  const handleSortChange = useCallback((sortBy: DocumentFilters["sortBy"]) => {
    setFilters((prev) => {
      if (prev.sortBy === sortBy) {
        return { ...prev, order: prev.order === "asc" ? "desc" : "asc", page: 1 };
      }
      return { ...prev, sortBy, order: "desc", page: 1 };
    });
  }, []);

  // Server-side Document Listing
  const {
    items: docs,
    meta,
    isLoading: isLoadingDocs,
    isError: isDocsError,
    hasPartialError,
    refetch: refetchDocs,
  } = useDocumentsList({
    filters,
    categoriesMap,
    currentEmployeeProfileId: employeeProfileId,
    isEmployeeRole,
  });

  // Mutations
  const {
    verifyDocument,
    isVerifying,
    rejectDocument,
    isRejecting,
    requestReupload,
    isRequestingReupload,
    deleteDocument,
    isDeleting,
    uploadEmployeeDocument,
    uploadCompanyDocument,
    replaceEmployeeFile,
    isReplacingFile,
    isUploading,
  } = useDocumentMutations();

  // Modals & Sheets State
  const [uploadOpen, setUploadOpen] = useState(false);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<DocumentItem | null>(null);
  const [rejectDoc, setRejectDoc] = useState<DocumentItem | null>(null);
  const [reuploadDoc, setReuploadDoc] = useState<DocumentItem | null>(null);
  const [deleteDoc, setDeleteDoc] = useState<DocumentItem | null>(null);

  // RBAC Permission checks
  const canUpload = canDo(userRole, "upload");
  const canGenerate = canDo(userRole, "generate");

  // Actions
  const handleDownloadRow = async (doc: DocumentItem) => {
    const toastId = toast.loading(`Downloading ${doc.title}...`);
    try {
      const res = await documentsApi.downloadDocument(doc.id, doc.source, doc.title, {
        log: true,
        mode: "download",
      });
      const filename = extractFilenameFromHeader(
        res.contentDisposition,
        doc.fileName || doc.title,
        doc.fileType,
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
      toast.error(getErrorMessage(err, `Failed to download ${doc.title}.`), { id: toastId });
    }
  };

  const handleVerify = async (doc: DocumentItem) => {
    await verifyDocument({ id: doc.id, documentName: doc.title, employeeName: doc.employeeName });
    if (previewDoc?.id === doc.id) {
      setPreviewDoc((prev) => (prev ? { ...prev, status: "VERIFIED", isVerified: true } : null));
    }
    refetchSummary();
    refetchDocs();
  };

  const handleConfirmReject = async (id: string, comments: string) => {
    const doc = docs.find((d: DocumentItem) => d.id === id) || rejectDoc;
    await rejectDocument({ id, comments, documentName: doc?.title, employeeName: doc?.employeeName });
    if (previewDoc?.id === id) {
      setPreviewDoc((prev) =>
        prev ? { ...prev, status: "REJECTED", rejectionReason: comments } : null
      );
    }
    refetchSummary();
    refetchDocs();
  };

  const handleConfirmReupload = async (id: string, comments: string) => {
    const doc = docs.find((d: DocumentItem) => d.id === id) || reuploadDoc;
    await requestReupload({ id, comments, documentName: doc?.title, employeeName: doc?.employeeName });
    if (previewDoc?.id === id) {
      setPreviewDoc((prev) =>
        prev ? { ...prev, status: "PENDING", rejectionReason: comments } : null
      );
    }
    refetchSummary();
    refetchDocs();
  };

  const handleConfirmDelete = async (doc: DocumentItem) => {
    await deleteDocument({ id: doc.id, source: doc.source, documentName: doc.title });
    if (previewDoc?.id === doc.id) {
      setPreviewDoc(null);
    }
    refetchSummary();
    refetchDocs();
  };

  const handleReplaceFile = async (doc: DocumentItem, file: File) => {
    const updated = await replaceEmployeeFile({
      id: doc.id,
      file,
      documentName: doc.title,
    });
    if (previewDoc?.id === doc.id) {
      setPreviewDoc((prev) =>
        prev
          ? {
              ...prev,
              ...updated,
              employeeName: prev.employeeName || updated.employeeName,
              categoryName: prev.categoryName || updated.categoryName,
              categoryGroup: prev.categoryGroup || updated.categoryGroup,
            }
          : updated,
      );
    }
    refetchSummary();
    refetchDocs();
  };

  const handleRetryAll = () => {
    refetchDocs();
    refetchSummary();
    if (isCategoriesError) refetchCategories();
  };

  const handleRetrySummary = () => {
    refetchSummary();
  };

  // Quick stat click filter
  const handleStatCardClick = (metricKey: string) => {
    if (metricKey === "pending") {
      handleFilterChange({ tab: "Pending", page: 1 });
    } else if (metricKey === "verified") {
      handleFilterChange({ tab: "Verified", page: 1 });
    } else if (metricKey === "rejected") {
      handleFilterChange({ tab: "Rejected", page: 1 });
    } else if (metricKey === "expiring" || metricKey === "expired") {
      handleFilterChange({ tab: "Expired", page: 1 });
    } else {
      handleFilterChange({ tab: "all", page: 1 });
    }
  };

  return (
    <div className="space-y-6">
      {/* Summary Error Banner */}
      {isSummaryError && (
        <div className="rounded-xl border border-rose-500/20 bg-rose-500/5 px-4 py-2.5 text-xs text-rose-600 dark:text-rose-400 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span>Failed to load document summary.</span>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={handleRetrySummary}
            className="h-7 text-xs border-rose-500/30 hover:bg-rose-500/10 cursor-pointer"
          >
            Retry
          </Button>
        </div>
      )}

      {/* 1. TOP ACTIONS, TABS, SEARCH, AND ALERTS */}
      <DocumentsToolbar
        filters={filters}
        onFilterChange={handleFilterChange}
        onOpenUpload={() => setUploadOpen(true)}
        onOpenGenerator={canGenerate ? () => setGenerateOpen(true) : undefined}
        canUpload={canUpload}
        canGenerate={canGenerate}
        categoriesLoaded={!isLoadingCategories && !isCategoriesError && categories.length > 0}
        pendingCount={summary.pending}
        expiringDocs={expiringDocs}
        isEmployeeRole={isEmployeeRole}
      />

      {/* 2. TOP DASHBOARD STATS INDICATORS (6 REAL BACKEND STATS) */}
      <DocumentsStatsCards
        summary={summary}
        isLoading={isLoadingSummary}
        isError={isSummaryError}
        onRetry={handleRetrySummary}
        onSelectMetric={handleStatCardClick}
      />

      {/* 3. SERVER-PAGINATED DATA TABLE */}
      <DocumentsTable
        items={docs}
        meta={meta}
        filters={filters}
        isLoading={isLoadingDocs}
        isError={isDocsError}
        hasPartialError={hasPartialError}
        onRetry={handleRetryAll}
        onPageChange={(newPage) => handleFilterChange({ page: newPage })}
        onSortChange={handleSortChange}
        onSelectPreview={(doc) => setPreviewDoc(doc)}
        onSelectDelete={(doc) => setDeleteDoc(doc)}
        onDownload={handleDownloadRow}
        userRole={userRole}
        currentEmployeeProfileId={employeeProfileId}
        onVerify={handleVerify}
        onReject={(doc) => setRejectDoc(doc)}
        onRequestReupload={(doc) => setReuploadDoc(doc)}
        showVerificationActions={true}
        onOpenUpload={() => setUploadOpen(true)}
        canUpload={canUpload}
      />

      {/* 4. ACTIVITY & AUDIT LOGS (hidden in personal manager scope) */}
      {normalizeRole(userRole) !== "manager" && <ActivityLog />}

      {/* 5. UPLOAD DOCUMENT DIALOG */}
      <UploadDocumentDialog
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        categories={categories}
        groupedCategories={groupedCategories}
        currentEmployeeProfileId={employeeProfileId}
        isEmployeeRole={isEmployeeRole}
        onUploadEmployee={uploadEmployeeDocument}
        onUploadCompany={uploadCompanyDocument}
        isUploading={isUploading}
      />

      {/* 6. HR LETTERS, ID CARDS & TEMPLATES SUITE DIALOG */}
      {canGenerate && (
        <DocumentGeneratorDialog
          open={generateOpen}
          onOpenChange={setGenerateOpen}
        />
      )}

      {/* 7. DOCUMENT PREVIEW SHEET */}
      <DocumentPreviewSheet
        doc={previewDoc}
        open={Boolean(previewDoc)}
        onOpenChange={(open) => {
          if (!open) setPreviewDoc(null);
        }}
        onVerify={handleVerify}
        onRejectPrompt={(doc) => setRejectDoc(doc)}
        onRequestReuploadPrompt={(doc) => setReuploadDoc(doc)}
        onReplaceFile={handleReplaceFile}
        isReplacingFile={isReplacingFile}
        isVerifying={isVerifying}
        userRole={userRole}
      />

      {/* 8. REJECT REASON DIALOG */}
      <RejectDialog
        open={Boolean(rejectDoc)}
        onOpenChange={(open) => {
          if (!open) setRejectDoc(null);
        }}
        targetDoc={rejectDoc}
        onConfirmReject={handleConfirmReject}
        isRejecting={isRejecting}
      />

      {/* 9. RE-UPLOAD REQUEST DIALOG */}
      <ReuploadDialog
        open={Boolean(reuploadDoc)}
        onOpenChange={(open) => {
          if (!open) setReuploadDoc(null);
        }}
        targetDoc={reuploadDoc}
        onConfirmReupload={handleConfirmReupload}
        isRequesting={isRequestingReupload}
      />

      {/* 10. DELETE CONFIRMATION DIALOG */}
      <DeleteDialog
        open={Boolean(deleteDoc)}
        onOpenChange={(open) => {
          if (!open) setDeleteDoc(null);
        }}
        targetDoc={deleteDoc}
        onConfirmDelete={handleConfirmDelete}
        isDeleting={isDeleting}
      />
    </div>
  );
}

export default DocumentsPage;
