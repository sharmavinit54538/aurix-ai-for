import React from "react";
import { cn } from "@/lib/utils";
import { CompanyLogoImage } from "./CompanyLogoImage";

export interface CompanyDocumentHeaderProps {
  companyName: string;
  companyAddress?: string;
  companyCity?: string;
  companyState?: string;
  companyCountry?: string;
  companyPhone?: string;
  companyEmail?: string;
  companyWebsite?: string;
  documentTitle?: string;
  documentRef?: string;
  issueDate?: string;
  logoUrl?: string | null;
  className?: string;
  showContactInfo?: boolean;
  logoPosition?: "left" | "center";
  logoSize?: "sm" | "md" | "lg";
}

const logoSizeClasses = {
  sm: "h-8 max-w-[100px]",
  md: "h-12 max-w-[140px]",
  lg: "h-16 max-w-[180px]",
} as const;

const addressLine = (
  city?: string,
  state?: string,
  country?: string,
  baseAddress?: string
): string => {
  return [baseAddress, city, state, country].filter(Boolean).join(", ");
};

const contactLine = (phone?: string, email?: string, website?: string): string => {
  return [website, email, phone].filter(Boolean).join(" \u2022 ");
};

export const CompanyDocumentHeader: React.FC<CompanyDocumentHeaderProps> = ({
  companyName,
  companyAddress,
  companyCity,
  companyState,
  companyCountry,
  companyPhone,
  companyEmail,
  companyWebsite,
  documentTitle,
  documentRef,
  issueDate,
  logoUrl,
  className,
  showContactInfo = true,
  logoPosition = "left",
  logoSize = "md",
}) => {
  const addrLine = addressLine(companyCity, companyState, companyCountry, companyAddress);
  const contact = contactLine(companyPhone, companyEmail, companyWebsite);

  const isLeftAligned = logoPosition === "left";

  return (
    <div className={cn("border-b-2 border-slate-900/10 dark:border-slate-100/10 pb-6 mb-8 flex items-start justify-between gap-4 font-sans", className)}>
      <div className={cn("flex items-center gap-3", isLeftAligned ? "" : "flex-col items-center text-center")}>
        <CompanyLogoImage
          src={logoUrl}
          alt={`${companyName} Logo`}
          className={cn("w-auto object-contain shrink-0", logoSizeClasses[logoSize])}
          hideOnMissing
        />
        <div className={cn(isLeftAligned ? "text-left" : "text-center")}>
          <h1 className="font-bold text-lg text-slate-900 dark:text-white leading-tight">
            {companyName}
          </h1>
          {addrLine && (
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {addrLine}
            </p>
          )}
          {showContactInfo && contact && (
            <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
              {contact}
            </p>
          )}
        </div>
      </div>

      {(documentTitle || documentRef || issueDate) && (
        <div className={cn("text-right text-xs text-slate-500 dark:text-slate-400 shrink-0", !isLeftAligned ? "text-center" : "")}>
          {documentTitle && (
            <span className="inline-block px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium text-[10px] uppercase tracking-wider mb-1">
              {documentTitle}
            </span>
          )}
          {documentRef && (
            <p className="font-mono text-[11px]">
              Ref: {documentRef}
            </p>
          )}
          {issueDate && (
            <p className="font-mono text-[11px]">
              Date: {issueDate}
            </p>
          )}
        </div>
      )}
    </div>
  );
};

export default CompanyDocumentHeader;