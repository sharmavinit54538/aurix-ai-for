import React from "react";
import { resolveAssetUrl } from "@/lib/company-branding";
import { useCompanyBranding, useResolvedImageSource } from "../../hooks/useCompanyBranding";

export interface CompanyStampAndSignatureProps {
  companyName?: string;
  signatoryName?: string;
  signatoryDesignation?: string;
  customStampUrl?: string | null;
  customSignatureUrl?: string | null;
  showStamp?: boolean;
  showSignature?: boolean;
  className?: string;
  date?: string;
  compact?: boolean;
}

export const CompanyStampAndSignature: React.FC<CompanyStampAndSignatureProps> = ({
  companyName: propCompanyName,
  signatoryName: propSignatoryName,
  signatoryDesignation: propSignatoryDesignation,
  customStampUrl,
  customSignatureUrl,
  showStamp = true,
  showSignature = true,
  className = "",
  date,
}) => {
  const branding = useCompanyBranding();

  const companyName = propCompanyName || branding.companyName || "Organization";
  const signatoryName = propSignatoryName || branding.signatoryName || "Authorized Signatory";
  const signatoryDesignation = propSignatoryDesignation || branding.signatoryDesignation || "People Operations & HR";
  const stampUrl =
    customStampUrl !== undefined ? resolveAssetUrl(customStampUrl) : branding.stampUrl;
  const signatureUrl =
    customSignatureUrl !== undefined ? resolveAssetUrl(customSignatureUrl) : branding.signatureUrl;
  const displayDate = date || new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });

  const stampState = useResolvedImageSource(stampUrl);
  const signatureState = useResolvedImageSource(signatureUrl);

  return (
    <div className={`pt-6 border-t border-slate-900/10 dark:border-slate-100/10 font-sans text-left select-none ${className}`}>
      <div className="flex flex-col sm:flex-row items-start sm:items-end justify-between gap-6">
        {/* Left Side: Authorized Signatory Block */}
        {showSignature && (
          <div className="space-y-1">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              For and on behalf of:
            </p>
            <p className="font-bold text-sm text-slate-900 dark:text-white tracking-wide">
              {companyName}
            </p>

            {/* Signature Area */}
            <div className="py-1">
              {signatureState.activeSrc && !signatureState.failed ? (
                <div className="h-12 flex items-center">
                  <img
                    src={signatureState.activeSrc}
                    alt="Authorized Digital Signature"
                    className="h-10 max-w-[160px] object-contain filter drop-shadow-sm"
                    onError={signatureState.handleError}
                  />
                </div>
              ) : <div className="h-12" aria-hidden="true" />}
            </div>

            <div className="border-t border-slate-400/40 dark:border-slate-600/40 pt-1 w-48">
              <p className="text-xs font-bold text-slate-800 dark:text-slate-200 leading-tight">
                {signatoryName}
              </p>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">
                {signatoryDesignation}
              </p>
              {signatureState.activeSrc && !signatureState.failed && (
                <p className="text-[9px] text-slate-500 pt-0.5">Signature dated {displayDate}</p>
              )}
            </div>
          </div>
        )}

        {/* Center/Right Side: Official Corporate Stamp / Seal */}
        {showStamp && (
          <div className="flex flex-col items-center sm:items-end justify-center shrink-0">
            {stampState.activeSrc && !stampState.failed ? (
              /* Real Uploaded Stamp Image from Onboarding / Backend */
              <div className="relative group flex flex-col items-center">
                <div className="h-24 w-24 sm:h-28 sm:w-28 flex items-center justify-center">
                  <img
                    src={stampState.activeSrc}
                    alt={`${companyName} Official Stamp`}
                    className="h-full w-full object-contain pointer-events-none select-none"
                    onError={stampState.handleError}
                  />
                </div>
              </div>
            ) : <p className="text-xs text-slate-500">Official seal unavailable. Ask an administrator to upload it in Company Settings.</p>}
          </div>
        )}

      </div>
    </div>
  );
};
