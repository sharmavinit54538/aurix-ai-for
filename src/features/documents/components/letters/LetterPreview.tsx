import React, { useRef } from "react";
import { Printer, Download, Send, BookmarkCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { useAurix } from "@/lib/aurix-store";
import { resolveAssetUrl } from "@/lib/company-branding";
import { useCompanyBranding } from "../../hooks/useCompanyBranding";
import { BrandedDocumentLayout } from "./BrandedDocumentLayout";

export interface LetterPreviewProps {
  title: string;
  category: string;
  content: string;
  recipientName: string;
  recipientDesignation?: string;
  recipientDepartment?: string;
  effectiveDate?: string;
  companyName?: string;
  companyAddress?: string;
  companyCity?: string;
  companyState?: string;
  companyCountry?: string;
  logoUrl?: string | null;
  stampUrl?: string | null;
  signatureUrl?: string | null;
  signatoryName?: string;
  signatoryDesignation?: string;
  onDownload: () => void;
  onPrint: () => void;
  onSend?: () => void;
  onSaveToDocs?: () => void;
  isSaving?: boolean;
  authorized?: boolean;
  documentRef?: string;
}

export const LetterPreview: React.FC<LetterPreviewProps> = ({
  title,
  category,
  content,
  recipientName,
  recipientDesignation: _recipientDesignation,
  recipientDepartment: _recipientDepartment,
  effectiveDate,
  companyName: propCompanyName,
  companyAddress: propCompanyAddress,
  companyCity,
  companyState,
  companyCountry,
  logoUrl: propLogoUrl,
  stampUrl: propStampUrl,
  signatureUrl: propSignatureUrl,
  signatoryName: propSignatoryName,
  signatoryDesignation: propSignatoryDesignation,
  onDownload,
  onPrint,
  onSend,
  onSaveToDocs,
  isSaving = false,
  authorized = false,
  documentRef,
}) => {
  const printSheetRef = useRef<HTMLDivElement>(null);
  const printLetter = () => {
    document.querySelectorAll(".document-print-target").forEach((node) => node.classList.remove("document-print-target"));
    printSheetRef.current?.classList.add("document-print-target");
    onPrint();
  };
  const ws = useAurix();
  const company = ws.company;
  const branding = useCompanyBranding();

  const companyName =
    propCompanyName ||
    (company?.name && company.name !== "Workspace" ? company.name : "") ||
    branding.companyName ||
    "Company";
  const addressLine =
    propCompanyAddress ||
    [
      company?.address || branding.address,
      company?.city || branding.city,
      company?.state || branding.state,
    ]
      .filter(Boolean)
      .join(", ");
  const contactLine = [
    company?.website || branding.website,
    company?.email || branding.email,
    company?.phone || branding.phone,
  ]
    .filter(Boolean)
    .join(" \u2022 ");
  const resolvedLogoSrc =
    resolveAssetUrl(propLogoUrl) ||
    branding.logoUrl ||
    resolveAssetUrl(
      (company as { company_logo_url?: string } | null)?.company_logo_url ||
        company?.logoUrl ||
        company?.logoDataUrl,
    );
  const resolvedStampSrc = resolveAssetUrl(propStampUrl) ?? branding.stampUrl;
  const resolvedSignatureSrc = resolveAssetUrl(propSignatureUrl) ?? branding.signatureUrl;

  return (
    <div className="space-y-4">
      {/* Action Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-card/80 border border-border">
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="text-xs font-semibold border-primary/30 text-primary">
            {category}
          </Badge>
          <span className="text-xs text-muted-foreground">
            Recipient: <strong className="text-foreground">{recipientName}</strong>
          </span>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {onSaveToDocs && (
            <Button
              variant="outline"
              size="sm"
              disabled={isSaving}
              onClick={onSaveToDocs}
              className="h-8 text-xs gap-1.5 cursor-pointer border-border hover:bg-accent/60"
            >
              <BookmarkCheck className="h-3.5 w-3.5 text-indigo-500" />
              {isSaving ? "Saving..." : "Save to Employee Docs"}
            </Button>
          )}

          {onSend && (
            <Button
              variant="outline"
              size="sm"
              onClick={onSend}
              className="h-8 text-xs gap-1.5 cursor-pointer border-border hover:bg-accent/60"
            >
              <Send className="h-3.5 w-3.5 text-blue-500" />
              Send to Employee
            </Button>
          )}

          <Button
            variant="outline"
            size="sm"
            onClick={printLetter}
            className="h-8 text-xs gap-1.5 cursor-pointer border-border hover:bg-accent/60"
          >
            <Printer className="h-3.5 w-3.5" />
            Print
          </Button>

          <Button
            size="sm"
            onClick={onDownload}
            className="h-8 text-xs gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Download
          </Button>
        </div>
      </div>

      {/* Printable Sheet Card using BrandedDocumentLayout */}
      <Card
        ref={printSheetRef}
        className="letter-print-sheet border-border/80 bg-white dark:bg-card shadow-lg p-8 sm:p-12 max-w-4xl mx-auto font-serif text-slate-800 dark:text-slate-100 relative overflow-hidden print:p-0 print:border-none print:shadow-none"
      >
        <BrandedDocumentLayout
          companyName={companyName}
          companyAddress={addressLine.split(",")[0]?.trim() || propCompanyAddress}
          companyCity={companyCity || (company?.city || branding.city)}
          companyState={companyState || (company?.state || branding.state)}
          companyCountry={companyCountry || (company?.country || branding.country)}
          companyPhone={company?.phone || branding.phone}
          companyEmail={company?.email || branding.email}
          companyWebsite={company?.website || branding.website}
          logoUrl={resolvedLogoSrc}
          documentTitle={title}
          documentRef={documentRef}
          issueDate={effectiveDate}
          signatoryName={propSignatoryName}
          signatoryDesignation={propSignatoryDesignation}
          stampUrl={resolvedStampSrc}
          signatureUrl={resolvedSignatureSrc}
          showStamp={true}
          showSignature={true}
          showSignatoryBlock={true}
          authorized={authorized}
          printRef={printSheetRef}
        >
          {content}
        </BrandedDocumentLayout>
      </Card>
    </div>
  );
};

export default LetterPreview;