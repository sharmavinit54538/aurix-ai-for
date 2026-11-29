import { createFileRoute } from "@tanstack/react-router";
import { lazyFeaturePage } from "@/lib/lazyFeaturePage";
import { DocumentVerificationDevBypass } from "@/features/document-verification/components/DocumentVerificationDevBypass";

const VerifyDocumentsCallbackPage = lazyFeaturePage(
  () => import("@/features/document-verification/pages/VerifyDocumentsCallbackPage"),
  "VerifyDocumentsCallbackPage",
);

function VerifyDocumentsCallbackRoutePage() {
  return (
    <DocumentVerificationDevBypass>
      <VerifyDocumentsCallbackPage />
    </DocumentVerificationDevBypass>
  );
}

export const Route = createFileRoute("/verify-documents/callback")({
  head: () => ({ meta: [{ title: "Verifying Documents — OFC360" }] }),
  component: VerifyDocumentsCallbackRoutePage,
});
