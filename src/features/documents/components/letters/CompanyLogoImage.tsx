import React from "react";
import { Building2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { resolveAssetUrl } from "@/lib/company-branding";
import { useCompanyBranding, useResolvedImageSource } from "../../hooks/useCompanyBranding";

export interface CompanyLogoImageProps {
  src?: string | null;
  alt?: string;
  className?: string;
  fallback?: React.ReactNode;
  hideOnMissing?: boolean;
}

/**
 * Renders the organization's uploaded logo with safe URL resolution,
 * non-distorting `object-contain` sizing, authenticated retry on protected URLs,
 * and automatic fallback/hiding if no logo is uploaded or the image URL fails to load.
 */
export const CompanyLogoImage: React.FC<CompanyLogoImageProps> = ({
  src,
  alt,
  className,
  fallback,
  hideOnMissing = false,
}) => {
  const branding = useCompanyBranding();
  const explicitUrl = src !== undefined ? resolveAssetUrl(src) : null;
  const resolvedSrc = explicitUrl || branding.logoUrl;
  const { activeSrc, failed, handleError } = useResolvedImageSource(resolvedSrc);

  if (failed || !activeSrc) {
    if (hideOnMissing) {
      return null;
    }
    return (
      <>
        {fallback ?? (
          <div className="h-12 w-12 rounded-xl bg-primary/10 text-primary flex items-center justify-center border border-primary/20 shrink-0">
            <Building2 className="h-6 w-6" />
          </div>
        )}
      </>
    );
  }

  return (
    <img
      src={activeSrc}
      alt={alt || `${branding.companyName || "Company"} Logo`}
      className={cn("h-12 max-w-[140px] w-auto object-contain shrink-0", className)}
      onError={handleError}
    />
  );
};
