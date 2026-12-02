import React from "react";
import { cn } from "@/lib/utils";
import { resolveAssetUrl } from "@/lib/company-branding";
import { useCompanyBranding, useResolvedImageSource } from "../../hooks/useCompanyBranding";

export interface CompanyDocumentFooterProps {
  companyName?: string;
  signatoryName?: string;
  signatoryDesignation?: string;
  stampUrl?: string | null;
  signatureUrl?: string | null;
  showStamp?: boolean;
  showSignature?: boolean;
  showSignatoryBlock?: boolean;
  date?: string;
  className?: string;
  compact?: boolean;
  pageNumber?: number;
  totalPages?: number;
  contactInfo?: string;
  authorized?: boolean;
}

export const CompanyDocumentFooter: React.FC<CompanyDocumentFooterProps> = ({
  companyName: propCompanyName,
  signatoryName: propSignatoryName,
  signatoryDesignation: propSignatoryDesignation,
  stampUrl: propStampUrl,
  signatureUrl: propSignatureUrl,
  showStamp = true,
  showSignature = true,
  showSignatoryBlock = true,
  date,
  className,
  compact = false,
  pageNumber,
  totalPages,
  contactInfo,
  authorized = false,
}) => {
  const branding = useCompanyBranding();

  const companyName = propCompanyName || branding.companyName || "Organization";
  const signatoryName = propSignatoryName || branding.signatoryName || "Authorized Signatory";
  const signatoryDesignation = propSignatoryDesignation || branding.signatoryDesignation || "People Operations & HR";
  const stampUrl = propStampUrl !== undefined ? resolveAssetUrl(propStampUrl) : branding.stampUrl;
  const signatureUrl = propSignatureUrl !== undefined ? resolveAssetUrl(propSignatureUrl) : branding.signatureUrl;
  const displayDate = date || new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });

  const stampState = useResolvedImageSource(stampUrl);
  const signatureState = useResolvedImageSource(signatureUrl);

  const hasStamp = showStamp && stampState.activeSrc && !stampState.failed;
  const hasSignature = showSignature && signatureState.activeSrc && !signatureState.failed;

  if (!showSignatoryBlock && !hasStamp && !pageNumber && !contactInfo) {
    return null;
  }

  const padding = compact ? "pt-4" : "pt-6";
  const borderClass = "border-t border-slate-900/10 dark:border-slate-100/10";

  return (
    <div className={cn(`${padding} ${borderClass} font-sans text-left select-none`, className)}>
      <div className="flex flex-col sm:flex-row items-start sm:items-end justify-between gap-6">
        {showSignatoryBlock && (
          <div className="space-y-1 w-full sm:w-1/2">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              For and on behalf of:
            </p>
            <p className="font-bold text-sm text-slate-900 dark:text-white tracking-wide">
              {companyName}
            </p>

            {hasSignature && (
              <div className="py-2">
                <img
                  src={signatureState.activeSrc!}
                  alt="Authorized Digital Signature"
                  className="h-10 max-w-[160px] object-contain filter drop-shadow-sm"
                  onError={signatureState.handleError}
                />
              </div>
            )}

            <div className={cn("border-t border-slate-400/40 dark:border-slate-600/40 pt-1 w-48", compact && "w-40")}>
              <p className="text-xs font-bold text-slate-800 dark:text-slate-200 leading-tight">
                {signatoryName}
              </p>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">
                {signatoryDesignation}
              </p>
              {hasSignature && (
                <p className="text-[9px] text-slate-500 pt-0.5">
                  Signature dated {displayDate}
                </p>
              )}
            </div>
          </div>
        )}

        {showStamp && (
          <div className="flex flex-col items-center sm:items-end justify-center shrink-0 w-full sm:w-auto">
            {hasStamp ? (
              <div className="relative group flex flex-col items-center">
                <div className={cn("h-20 w-20 sm:h-24 sm:w-24 flex items-center justify-center", compact && "h-16 w-16 sm:h-20 sm:w-20")}>
                  <img
                    src={stampState.activeSrc!}
                    alt={`${companyName} Official Stamp`}
                    className="h-full w-full object-contain pointer-events-none select-none"
                    onError={stampState.handleError}
                  />
                </div>
              </div>
            ) : authorized ? (
              <p className="text-xs text-slate-500 text-center">
                Official seal unavailable. Ask an administrator to upload it in Company Settings.
              </p>
            ) : null}
          </div>
        )}

        {(pageNumber || contactInfo) && (
          <div className="flex flex-col items-center sm:items-end justify-center shrink-0 w-full sm:w-auto text-xs text-slate-500 dark:text-slate-400">
            {contactInfo && (
              <p className="text-center sm:text-right">{contactInfo}</p>
            )}
            {pageNumber && totalPages && (
              <p className="font-mono mt-1">
                Page {pageNumber} of {totalPages}
              </p>
            )}
            {pageNumber && !totalPages && (
              <p className="font-mono mt-1">
                Page {pageNumber}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default CompanyDocumentFooter;