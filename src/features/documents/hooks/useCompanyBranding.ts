import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import { getApiBaseUrl } from "@/api/baseUrl";
import { useAurix, type Company } from "@/lib/aurix-store";
import apiInstance from "@/api/apiInstance";
import { getAccessToken } from "@/api/tokens";
import {
  cleanBrandingString,
  extractBrandingAssets,
  getBrandingTenantKey,
  getCompanyBrandingVersion,
  getLocalBrandingOverride,
  resolveAssetUrl,
  resolveAssetUrlWithFallbacks,
  subscribeCompanyBranding,
  syncCompanyBrandingToStore,
} from "@/lib/company-branding";

export { resolveAssetUrl };

export interface CompanyBrandingData {
  companyName: string;
  address?: string;
  city?: string;
  state?: string;
  country?: string;
  phone?: string;
  email?: string;
  website?: string;
  cin?: string | null;
  pan?: string | null;
  tan?: string | null;
  gstin?: string | null;
  pfRegistrationNumber?: string | null;
  esiRegistrationNumber?: string | null;
  logoUrl: string | null;
  stampUrl: string | null;
  hasCustomStamp: boolean;
  signatureUrl: string | null;
  signatoryName: string;
  signatoryDesignation: string;
  isLoading: boolean;
}

interface CachedBrandingPayload {
  version: number;
  orgData: Record<string, unknown> | null;
  settingsData: Record<string, unknown> | null;
}

const cachedByTenant = new Map<string, CachedBrandingPayload>();
const inflightByTenant = new Map<string, Promise<CachedBrandingPayload>>();

export function resetCompanyBrandingCache(): void {
  cachedByTenant.clear();
  inflightByTenant.clear();
}

function unwrapPayload(resData: unknown): Record<string, unknown> | null {
  if (!resData || typeof resData !== "object" || Array.isArray(resData)) return null;
  const record = resData as Record<string, unknown>;
  const inner = record.data;
  if (inner && typeof inner === "object" && !Array.isArray(inner)) {
    return { ...record, ...(inner as Record<string, unknown>) };
  }
  return record;
}

function mergeBrandingRecords(
  ...records: Array<Record<string, unknown> | null | undefined>
): Record<string, unknown> | null {
  const merged: Record<string, unknown> = {};
  let hasAnyKey = false;
  for (const record of records) {
    if (!record) continue;
    for (const [key, value] of Object.entries(record)) {
      if (value === undefined || value === null || value === "") continue;
      if (merged[key] === undefined) {
        merged[key] = value;
        hasAnyKey = true;
      }
    }
  }
  return hasAnyKey ? merged : null;
}

async function tryGetRecord(path: string): Promise<Record<string, unknown> | null> {
  try {
    const res = await apiInstance.get(path);
    return unwrapPayload(res.data);
  } catch {
    return null;
  }
}

export async function fetchOnboardingFallbackRecord(): Promise<Record<string, unknown> | null> {
  const orgPrimary = await tryGetRecord("/onboarding/organization");
  const primaryAssets = extractBrandingAssets(orgPrimary);
  if (primaryAssets.logoUrl && primaryAssets.stampUrl) {
    return orgPrimary;
  }

  const [companyRes, progressRes] = await Promise.all([
    tryGetRecord("/onboarding/company"),
    tryGetRecord("/onboarding/progress"),
  ]);

  const progressProfile =
    progressRes?.company_profile && typeof progressRes.company_profile === "object"
      ? (progressRes.company_profile as Record<string, unknown>)
      : null;
  const progressOrg =
    progressRes?.organization && typeof progressRes.organization === "object"
      ? (progressRes.organization as Record<string, unknown>)
      : null;

  const combined = mergeBrandingRecords(
    orgPrimary,
    companyRes,
    progressProfile,
    progressOrg,
    progressRes,
  );
  const combinedAssets = extractBrandingAssets(combined);
  if (combinedAssets.logoUrl && combinedAssets.stampUrl) {
    return combined;
  }

  const meRes = await tryGetRecord("/api/v1/auth/me");
  return mergeBrandingRecords(combined, meRes);
}

async function fetchSettingsCompanyRecord(): Promise<Record<string, unknown> | null> {
  return tryGetRecord("/api/v1/settings/company");
}

async function loadTenantBranding(
  tenantKey: string,
  version: number,
): Promise<CachedBrandingPayload> {
  const cached = cachedByTenant.get(tenantKey);
  if (cached && cached.version === version) {
    return cached;
  }

  const existingInflight = inflightByTenant.get(tenantKey);
  if (existingInflight) {
    return existingInflight;
  }

  const promise = (async () => {
    const [orgResult, settingsResult] = await Promise.allSettled([
      fetchOnboardingFallbackRecord(),
      fetchSettingsCompanyRecord(),
    ]);

    const payload: CachedBrandingPayload = {
      version,
      orgData: orgResult.status === "fulfilled" ? orgResult.value : null,
      settingsData: settingsResult.status === "fulfilled" ? settingsResult.value : null,
    };
    cachedByTenant.set(tenantKey, payload);
    return payload;
  })().finally(() => {
    inflightByTenant.delete(tenantKey);
  });

  inflightByTenant.set(tenantKey, promise);
  return promise;
}

/**
 * Handles `<img>` source loading with authenticated blob retry for protected URLs
 * and automatic fallback resolution for common backend static file configuration issues.
 * Revokes created object URLs automatically on unmount or source change.
 */
export function useResolvedImageSource(src: string | null) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [resolvedSrc, setResolvedSrc] = useState<string | null>(null);
  const blobUrlRef = useRef<string | null>(null);
  const attemptedSrcRef = useRef<string | null>(null);
  const resolutionAttemptedRef = useRef(false);

  const isProtectedBrandingAsset = (() => {
    if (!src) return false;
    try {
      const parsed = new URL(src, window.location.origin);
      const apiOrigin = new URL(getApiBaseUrl() || window.location.origin, window.location.origin).origin;
      return parsed.origin === apiOrigin && parsed.pathname.startsWith("/api/v1/files/company-branding/");
    } catch {
      return false;
    }
  })();

  const revokeCurrentBlob = useCallback(() => {
    if (blobUrlRef.current) {
      try {
        URL.revokeObjectURL(blobUrlRef.current);
      } catch {
        // Ignore URL revocation errors
      }
      blobUrlRef.current = null;
    }
  }, []);

  useEffect(() => {
    revokeCurrentBlob();
    setBlobUrl(null);
    setFailed(false);
    setResolvedSrc(null);
    attemptedSrcRef.current = null;
    resolutionAttemptedRef.current = false;
    return () => {
      revokeCurrentBlob();
    };
  }, [src, revokeCurrentBlob]);

  // Resolve asset URL with fallbacks
  useEffect(() => {
    if (!src) return;
    let cancelled = false;

    const resolveWithFallbacks = async () => {
      if (resolutionAttemptedRef.current) return;
      resolutionAttemptedRef.current = true;

      const resolved = await resolveAssetUrlWithFallbacks(src);
      if (cancelled) return;
      if (resolved) {
        setResolvedSrc(resolved);
      } else {
        setResolvedSrc(src); // fallback to original
      }
    };

    resolveWithFallbacks();
    return () => { cancelled = true; };
  }, [src]);

  const effectiveSrc = resolvedSrc || src;

  useEffect(() => {
    if (!effectiveSrc || !isProtectedBrandingAsset) return;
    let cancelled = false;
    const token = getAccessToken();
    axios.get<Blob>(effectiveSrc, {
      responseType: "blob",
      withCredentials: true,
      timeout: 8000,
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    }).then((response) => {
      if (cancelled) return;
      if (!response.data?.size || !response.data.type.startsWith("image/")) {
        setFailed(true);
        return;
      }
      const objectUrl = URL.createObjectURL(response.data);
      revokeCurrentBlob();
      blobUrlRef.current = objectUrl;
      setBlobUrl(objectUrl);
      setFailed(false);
    }).catch(() => {
      if (!cancelled) setFailed(true);
    });
    return () => { cancelled = true; };
  }, [effectiveSrc, isProtectedBrandingAsset, revokeCurrentBlob]);

  const handleError = useCallback(() => {
    if (!effectiveSrc || effectiveSrc.startsWith("data:") || effectiveSrc.startsWith("blob:")) {
      setFailed(true);
      return;
    }

    const isBackendOrSameOrigin = (() => {
      if (effectiveSrc.startsWith("/")) return true;
      try {
        const parsed = new URL(effectiveSrc);
        const apiBase = getApiBaseUrl().trim();
        const apiOrigin = apiBase && /^https?:\/\//i.test(apiBase) ? new URL(apiBase).origin : "";
        const winOrigin =
          typeof window !== "undefined" && window.location?.origin ? window.location.origin : "";
        return (
          (apiOrigin !== "" && parsed.origin === apiOrigin) ||
          (winOrigin !== "" && parsed.origin === winOrigin)
        );
      } catch {
        return false;
      }
    })();

    const canRetryAuthenticated =
      isBackendOrSameOrigin && attemptedSrcRef.current !== effectiveSrc;

    if (!canRetryAuthenticated) {
      setFailed(true);
      return;
    }

    attemptedSrcRef.current = effectiveSrc;
    const token = getAccessToken();
    axios
      .get<Blob>(effectiveSrc, {
        responseType: "blob",
        withCredentials: true,
        timeout: 8000,
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      })
      .then((res) => {
        const blob = res.data;
        if (blob && blob.size > 0 && (blob.type.startsWith("image/") || !blob.type)) {
          const objectUrl = URL.createObjectURL(blob);
          revokeCurrentBlob();
          blobUrlRef.current = objectUrl;
          setBlobUrl(objectUrl);
          setFailed(false);
        } else {
          setFailed(true);
        }
      })
      .catch(() => {
        setFailed(true);
      });
  }, [effectiveSrc, revokeCurrentBlob]);

  return {
    activeSrc: failed ? null : blobUrl || (isProtectedBrandingAsset ? null : effectiveSrc),
    failed: !effectiveSrc || failed,
    handleError,
  };
}

export function useCompanyBranding(): CompanyBrandingData {
  const ws = useAurix();
  const company = ws.company as (Company & {
    company_stamp_url?: string;
    company_stamp?: string;
    stampUrl?: string;
    company_logo_url?: string;
    company_logo?: string;
    digital_signature_url?: string;
    signature_url?: string;
    signatureDataUrl?: string;
    signatureUrl?: string;
  }) | null;

  const [version, setVersion] = useState<number>(() => getCompanyBrandingVersion());
  const tenantKey = getBrandingTenantKey(ws.company, ws.user);

  const [serverPayload, setServerPayload] = useState<CachedBrandingPayload | null>(() => {
    const cached = cachedByTenant.get(tenantKey);
    return cached && cached.version === getCompanyBrandingVersion() ? cached : null;
  });
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    return subscribeCompanyBranding(() => {
      setVersion(getCompanyBrandingVersion());
    });
  }, []);

  useEffect(() => {
    if (!ws.user) {
      resetCompanyBrandingCache();
      setServerPayload(null);
      return;
    }

    let isMounted = true;
    const cached = cachedByTenant.get(tenantKey);
    if (cached && cached.version === version) {
      setServerPayload(cached);
      return () => {
        isMounted = false;
      };
    }

    setIsLoading(true);
    loadTenantBranding(tenantKey, version)
      .then((payload) => {
        if (!isMounted) return;
        setServerPayload(payload);

        const orgAssets = extractBrandingAssets(payload.orgData);
        const settingsAssets = extractBrandingAssets(payload.settingsData);
        const localOverride = getLocalBrandingOverride(tenantKey);

        const syncedLogoUrl = localOverride?.logoDataUrl
          ? resolveAssetUrl(localOverride.logoDataUrl)
          : settingsAssets.logoUrl ?? orgAssets.logoUrl ?? null;
        const syncedStampUrl = localOverride?.stampDataUrl
          ? resolveAssetUrl(localOverride.stampDataUrl)
          : settingsAssets.stampUrl ?? orgAssets.stampUrl ?? null;

        const nextName = settingsAssets.name ?? orgAssets.name;
        const nextEmail = settingsAssets.email ?? orgAssets.email;
        const nextPhone = settingsAssets.phone ?? orgAssets.phone;
        const nextAddress = settingsAssets.address ?? orgAssets.address;
        const nextWebsite = settingsAssets.website ?? orgAssets.website;
        const nextCity = settingsAssets.city ?? orgAssets.city;
        const nextState = settingsAssets.state ?? orgAssets.state;
        const nextCountry = settingsAssets.country ?? orgAssets.country;
        const nextCurrency = settingsAssets.currency ?? orgAssets.currency;
        const nextTimezone = settingsAssets.timezone ?? orgAssets.timezone;

        const currentLogo =
          company?.logoUrl ?? company?.company_logo_url ?? company?.logoDataUrl;
        const currentStamp =
          company?.stampUrl ?? company?.company_stamp_url ?? company?.stampDataUrl;

        const hasChanges =
          (syncedLogoUrl && syncedLogoUrl !== currentLogo) ||
          (syncedStampUrl && syncedStampUrl !== currentStamp) ||
          (nextName && nextName !== company?.name) ||
          (nextAddress && nextAddress !== company?.address) ||
          (nextEmail && nextEmail !== company?.email) ||
          (nextPhone && nextPhone !== company?.phone);

        if (hasChanges) {
          syncCompanyBrandingToStore({
            name: nextName,
            address: nextAddress,
            city: nextCity,
            state: nextState,
            country: nextCountry,
            email: nextEmail,
            phone: nextPhone,
            website: nextWebsite,
            currency: nextCurrency,
            timezone: nextTimezone,
            logoUrl: syncedLogoUrl ?? undefined,
            logoDataUrl:
              localOverride?.logoDataUrl ??
              settingsAssets.logoDataUrl ??
              orgAssets.logoDataUrl ??
              syncedLogoUrl ??
              undefined,
            stampUrl: syncedStampUrl ?? undefined,
            stampDataUrl:
              localOverride?.stampDataUrl ??
              settingsAssets.stampDataUrl ??
              orgAssets.stampDataUrl ??
              syncedStampUrl ??
              undefined,
            company_logo: settingsAssets.rawLogo ?? orgAssets.rawLogo,
            company_logo_url: syncedLogoUrl ?? undefined,
            company_stamp: settingsAssets.rawStamp ?? orgAssets.rawStamp,
            company_stamp_url: syncedStampUrl ?? undefined,
          });
        }
      })
      .finally(() => {
        if (isMounted) setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [tenantKey, version, ws.user]);

  return useMemo(() => {
    const orgData = serverPayload?.orgData ?? null;
    const settingsData = serverPayload?.settingsData ?? null;
    const orgAssets = extractBrandingAssets(orgData);
    const settingsAssets = extractBrandingAssets(settingsData);
    const storeAssets = extractBrandingAssets(company);
    const localOverride = getLocalBrandingOverride(tenantKey);

    const logoUrl =
      resolveAssetUrl(localOverride?.logoDataUrl) ??
      settingsAssets.logoUrl ??
      settingsAssets.logoDataUrl ??
      orgAssets.logoUrl ??
      orgAssets.logoDataUrl ??
      storeAssets.logoUrl ??
      storeAssets.logoDataUrl ??
      null;

    const stampUrl =
      resolveAssetUrl(localOverride?.stampDataUrl) ??
      settingsAssets.stampUrl ??
      settingsAssets.stampDataUrl ??
      orgAssets.stampUrl ??
      orgAssets.stampDataUrl ??
      storeAssets.stampUrl ??
      storeAssets.stampDataUrl ??
      null;

    const rawSignature =
      cleanBrandingString(settingsData?.digital_signature_url) ??
      settingsAssets.signatureUrl ??
      cleanBrandingString(orgData?.digital_signature_url) ??
      orgAssets.signatureUrl ??
      cleanBrandingString(company?.signatureDataUrl) ??
      cleanBrandingString(company?.signatureUrl) ??
      cleanBrandingString(company?.digital_signature_url) ??
      cleanBrandingString(company?.signature_url) ??
      null;

    const signatureUrl = resolveAssetUrl(rawSignature);

    const companyName =
      cleanBrandingString(settingsAssets.name) ??
      cleanBrandingString(orgAssets.name) ??
      cleanBrandingString(company?.name !== "Workspace" ? company?.name : undefined) ??
      cleanBrandingString((ws.user as { company_name?: string })?.company_name) ??
      cleanBrandingString((ws.user as { companyName?: string })?.companyName) ??
      "OFC360 Organization";

    const city = settingsAssets.city ?? orgAssets.city ?? storeAssets.city ?? "";
    const state = settingsAssets.state ?? orgAssets.state ?? storeAssets.state ?? "";
    const country = settingsAssets.country ?? orgAssets.country ?? storeAssets.country ?? "";
    const address = settingsAssets.address ?? orgAssets.address ?? storeAssets.address ?? "";
    const phone = settingsAssets.phone ?? orgAssets.phone ?? storeAssets.phone ?? "";
    const email = settingsAssets.email ?? orgAssets.email ?? storeAssets.email ?? "";
    const website = settingsAssets.website ?? orgAssets.website ?? storeAssets.website ?? "";
    const registration = (keys: string[]) => {
      for (const record of [settingsData, orgData]) {
        for (const key of keys) {
          const value = cleanBrandingString(record?.[key]);
          if (value) return value;
        }
      }
      return null;
    };

    const signatoryName =
      settingsAssets.signatoryName ??
      orgAssets.signatoryName ??
      cleanBrandingString(ws.user?.fullName) ??
      "HR Administrator";
    const signatoryDesignation =
      settingsAssets.signatoryDesignation ??
      orgAssets.signatoryDesignation ??
      "Authorized Signatory";

    return {
      companyName,
      address,
      city,
      state,
      country,
      phone,
      email,
      website,
      cin: registration(["cin", "cin_number"]),
      pan: registration(["pan", "pan_number"]),
      tan: registration(["tan", "tan_number"]),
      gstin: registration(["gstin", "gst_number"]),
      pfRegistrationNumber: registration(["pf_registration_number", "pf_number"]),
      esiRegistrationNumber: registration(["esi_registration_number", "esi_number"]),
      logoUrl,
      stampUrl,
      hasCustomStamp: Boolean(stampUrl),
      signatureUrl,
      signatoryName,
      signatoryDesignation,
      isLoading,
    };
  }, [company, serverPayload, tenantKey, ws.user, isLoading]);
}
