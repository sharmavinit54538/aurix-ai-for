import React, { useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { CompanyDocumentHeader, CompanyDocumentHeaderProps } from "./CompanyDocumentHeader";
import { CompanyDocumentFooter, CompanyDocumentFooterProps } from "./CompanyDocumentFooter";

export interface BrandedDocumentLayoutProps {
  children: React.ReactNode;
  companyName: string;
  companyAddress?: string;
  companyCity?: string;
  companyState?: string;
  companyCountry?: string;
  companyPhone?: string;
  companyEmail?: string;
  companyWebsite?: string;
  logoUrl?: string | null;
  documentTitle?: string;
  documentRef?: string;
  issueDate?: string;
  signatoryName?: string;
  signatoryDesignation?: string;
  stampUrl?: string | null;
  signatureUrl?: string | null;
  showStamp?: boolean;
  showSignature?: boolean;
  showSignatoryBlock?: boolean;
  authorized?: boolean;
  pageNumber?: number;
  totalPages?: number;
  contactInfo?: string;
  className?: string;
  headerProps?: Partial<CompanyDocumentHeaderProps>;
  footerProps?: Partial<CompanyDocumentFooterProps>;
  onPrint?: () => void;
  printRef?: React.RefObject<HTMLDivElement | null>;
}

export const BrandedDocumentLayout: React.FC<BrandedDocumentLayoutProps> = ({
  children,
  companyName,
  companyAddress,
  companyCity,
  companyState,
  companyCountry,
  companyPhone,
  companyEmail,
  companyWebsite,
  logoUrl,
  documentTitle,
  documentRef,
  issueDate,
  signatoryName,
  signatoryDesignation,
  stampUrl,
  signatureUrl,
  showStamp = true,
  showSignature = true,
  showSignatoryBlock = true,
  authorized = false,
  pageNumber,
  totalPages,
  contactInfo,
  className,
  headerProps,
  footerProps,
  onPrint,
  printRef,
}) => {
  const [printTarget, setPrintTarget] = useState<HTMLDivElement | null>(null);
  const internalRef = useRef<HTMLDivElement>(null);
  const ref = printRef || internalRef;

  const handlePrint = () => {
    const target = ref.current;
    if (target) {
      document.querySelectorAll(".document-print-target").forEach((node) =>
        node.classList.remove("document-print-target")
      );
      target.classList.add("document-print-target");
      if (onPrint) {
        onPrint();
      } else {
        window.print();
      }
    }
  };

  const contactLine = [companyWebsite, companyEmail, companyPhone].filter(Boolean).join(" \u2022 ");

  return (
    <div
      ref={ref}
      className={cn(
        "letter-print-sheet border-border/80 bg-white dark:bg-card shadow-lg p-8 sm:p-12 max-w-4xl mx-auto font-serif text-slate-800 dark:text-slate-100 relative overflow-hidden print:p-0 print:border-none print:shadow-none",
        className
      )}
    >
      <div
        className="absolute inset-0 flex items-center justify-center opacity-[0.02] dark:opacity-[0.03] pointer-events-none select-none"
        aria-hidden="true"
      >
        <p className="text-[120px] font-black tracking-widest uppercase rotate-[-25deg]">
          {companyName}
        </p>
      </div>

      <CompanyDocumentHeader
        companyName={companyName}
        companyAddress={companyAddress}
        companyCity={companyCity}
        companyState={companyState}
        companyCountry={companyCountry}
        companyPhone={companyPhone}
        companyEmail={companyEmail}
        companyWebsite={companyWebsite}
        documentTitle={documentTitle}
        documentRef={documentRef}
        issueDate={issueDate}
        logoUrl={logoUrl}
        showContactInfo={true}
        logoPosition="left"
        logoSize="md"
        {...headerProps}
      />

      <div className="text-sm leading-relaxed whitespace-pre-wrap space-y-4 my-8 text-slate-700 dark:text-slate-200 font-sans">
        {children}
      </div>

      <CompanyDocumentFooter
        companyName={companyName}
        signatoryName={signatoryName}
        signatoryDesignation={signatoryDesignation}
        stampUrl={stampUrl}
        signatureUrl={signatureUrl}
        showStamp={showStamp}
        showSignature={showSignature}
        showSignatoryBlock={showSignatoryBlock}
        date={issueDate}
        authorized={authorized}
        pageNumber={pageNumber}
        totalPages={totalPages}
        contactInfo={contactLine || contactInfo}
        {...footerProps}
      />
    </div>
  );
};

export default BrandedDocumentLayout;