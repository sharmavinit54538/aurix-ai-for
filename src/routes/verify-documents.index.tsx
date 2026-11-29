import { createFileRoute } from "@tanstack/react-router";
import { lazyFeaturePage } from "@/lib/lazyFeaturePage";
import { DocumentVerificationDevBypass } from "@/features/document-verification/components/DocumentVerificationDevBypass";

const VerifyDocumentsPage = lazyFeaturePage(
  () => import("@/features/document-verification/pages/VerifyDocumentsPage"),
  "VerifyDocumentsPage",
);

function VerifyDocumentsRoutePage() {
  return (
    <DocumentVerificationDevBypass>
      <VerifyDocumentsPage />
    </DocumentVerificationDevBypass>
  );
}

export const Route = createFileRoute("/verify-documents/")({
  head: () => ({ meta: [{ title: "Document Verification — OFC360" }] }),
  component: VerifyDocumentsRoutePage,
});
