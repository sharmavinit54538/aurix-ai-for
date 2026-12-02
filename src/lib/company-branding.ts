import { getApiBaseUrl } from "@/api/baseUrl";
import { aurix } from "@/lib/aurix-store";
import { getQueryClient } from "@/lib/query-client";

const INVALID_VALUE_RE = /^(?:null|undefined|none|n\/a|\[object object\])$/i;
const FAKE_HOST_RE = /^(?:via\.placeholder\.com|placeholder\.com|dummyimage\.com|example\.(?:com|org|net))$/i;

export interface ExtractedBrandingAssets {
  name?: string;
  address?: string;
  city?: string;
  state?: string;
  country?: string;
  postalCode?: string;
  email?: string;
  phone?: string;
  website?: string;
  cin?: string;
  currency?: string;
  timezone?: string;
  financialYearStart?: string;
  financialYearEnd?: string;
  signatoryName?: string;
  signatoryDesignation?: string;
  logoUrl: string | null;
  logoDataUrl: string | null;
  stampUrl: string | null;
  stampDataUrl: string | null;
  signatureUrl: string | null;
  rawLogo?: string;
  rawStamp?: string;
}

export interface CompanyBrandingSyncPatch {
  id?: string;
  name?: string;
  address?: string;
  city?: string;
  state?: string;
  country?: string;
  email?: string;
  phone?: string;
  website?: string;
  currency?: string;
  timezone?: string;
  cin?: string;
  logoUrl?: string;
  logoDataUrl?: string;
  stampUrl?: string;
  stampDataUrl?: string;
  signatureUrl?: string;
  signatoryName?: string;
  signatoryDesignation?: string;
  company_logo_url?: string;
  company_logo?: string;
  company_stamp_url?: string;
  company_stamp?: string;
}

const CURRENCY_CODE_ALIASES: Record<string, string> = {
  INR: "INR",
  USD: "USD",
  EUR: "EUR",
  GBP: "GBP",
  AED: "AED",
  SGD: "SGD",
  AUD: "AUD",
  CAD: "CAD",
};

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

let brandingVersion = 0;
const brandingListeners = new Set<() => void>();
const localAssetOverrides = new Map<string, { stampDataUrl?: string; logoDataUrl?: string }>();

export function cleanBrandingString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed || INVALID_VALUE_RE.test(trimmed)) return undefined;
  return trimmed;
}

export function normalizeCurrencyCode(raw?: unknown): string {
  const cleaned = cleanBrandingString(typeof raw === "string" ? raw : raw ? String(raw) : "");
  if (!cleaned) return "";
  const leadingToken = cleaned.split(/[\s(/-]+/)[0]?.toUpperCase() || cleaned.toUpperCase();
  return CURRENCY_CODE_ALIASES[leadingToken] ?? leadingToken;
}

export function normalizeTimezoneValue(raw?: unknown): string {
  const cleaned = cleanBrandingString(typeof raw === "string" ? raw : raw ? String(raw) : "");
  if (!cleaned) return "";
  // Normalize display format e.g. "Asia/Kolkata (IST - UTC+05:30)" -> "Asia/Kolkata"
  const parenIndex = cleaned.indexOf(" (");
  if (parenIndex > 0 && cleaned.includes("/")) {
    return cleaned.slice(0, parenIndex).trim();
  }
  return cleaned;
}

export function normalizeMonthName(raw?: unknown): string {
  const cleaned = cleanBrandingString(
    typeof raw === "string" ? raw : typeof raw === "number" ? String(raw) : "",
  );
  if (!cleaned) return "";
  if (/^\d{1,2}$/.test(cleaned)) {
    const idx = Number(cleaned) - 1;
    return MONTHS[idx] ?? "";
  }
  const lower = cleaned.toLowerCase();
  const matched = MONTHS.find(
    (m) => m.toLowerCase() === lower || m.slice(0, 3).toLowerCase() === lower.slice(0, 3),
  );
  return matched ?? cleaned;
}

export function parseFinancialYearRange(raw?: unknown): {
  start: string;
  end: string;
} {
  const cleaned = cleanBrandingString(typeof raw === "string" ? raw : "");
  if (!cleaned) return { start: "", end: "" };
  // Standard Indian/global FY string saved during onboarding e.g. "2026-2027"
  if (/^\d{4}\s*-\s*\d{4}$/.test(cleaned)) {
    return { start: "April", end: "March" };
  }
  const parts = cleaned.split(/\s*(?:to|-|\/)\s*/i);
  if (parts.length === 2) {
    const start = normalizeMonthName(parts[0]);
    const end = normalizeMonthName(parts[1]);
    if (start && end) return { start, end };
  }
  const single = normalizeMonthName(cleaned);
  return { start: single, end: "" };
}

function detectRawBase64ImageDataUrl(value: string): string | null {
  if (/^<svg[\s>]/i.test(value)) {
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(value)}`;
  }
  const compact = value.replace(/\s+/g, "");
  if (/^[A-Za-z0-9+/=_-]{32,}$/.test(compact) || compact.startsWith("/9j/")) {
    if (compact.startsWith("iVBORw0KGgo")) return `data:image/png;base64,${compact}`;
    if (compact.startsWith("/9j/")) return `data:image/jpeg;base64,${compact}`;
    if (compact.startsWith("R0lGOD")) return `data:image/gif;base64,${compact}`;
    if (compact.startsWith("UklGR")) return `data:image/webp;base64,${compact}`;
    if (compact.startsWith("PHN2Zy") || compact.startsWith("PD94bW")) {
      return `data:image/svg+xml;base64,${compact}`;
    }
  }
  return null;
}

/**
 * Resolves any company logo, stamp, or signature reference (data URL, raw base64,
 * blob URL, absolute HTTP(S) URL, or backend-relative `/uploads/...` path) against the
 * configured backend origin without injecting `/api/v1` before root static mounts.
 */
export function resolveAssetUrl(url?: string | null): string | null {
  const cleaned = cleanBrandingString(url);
  if (!cleaned) return null;

  if (cleaned.startsWith("data:") || cleaned.startsWith("blob:")) {
    return cleaned;
  }

  const rawBase64Url = detectRawBase64ImageDataUrl(cleaned);
  if (rawBase64Url) {
    return rawBase64Url;
  }

  if (/^https?:\/\//i.test(cleaned)) {
    try {
      const parsed = new URL(cleaned);
      if (parsed.username || parsed.password) return null;
      if (/\.(invalid|example|local)$/i.test(parsed.hostname)) return null;
      if (FAKE_HOST_RE.test(parsed.hostname)) return null;
      return parsed.href;
    } catch {
      return null;
    }
  }

  // Normalize Windows path separators returned by backend file-storage helpers
  const slashNormalized = cleaned.replace(/\\/g, "/");
  if (!slashNormalized.includes("/")) {
    return null;
  }

  const cleanPath = slashNormalized.startsWith("/") ? slashNormalized : `/${slashNormalized}`;
  const apiBase = getApiBaseUrl().trim().replace(/\/+$/, "");
  const fallbackOrigin =
    typeof window !== "undefined" && window.location?.origin ? window.location.origin : "";
  const resolutionBase =
    apiBase && /^https?:\/\//i.test(apiBase) ? apiBase : fallbackOrigin;

  if (resolutionBase) {
    try {
      return new URL(cleanPath, `${resolutionBase}/`).href;
    } catch {
      return cleanPath;
    }
  }

  return cleanPath;
}

const ASSET_RESOLUTION_CACHE_TTL_MS = 15_000;
const verifiedAssetResolutionCache = new Map<
  string,
  { promise: Promise<string | null>; expiresAt: number }
>();

/**
 * Checks if a resolved asset URL is accessible by making a HEAD request with a short timeout.
 * Returns the URL if accessible, null if not found or error.
 */
export async function verifyAssetUrl(url: string): Promise<string | null> {
  if (!url) return null;
  if (url.startsWith("data:") || url.startsWith("blob:")) return url;

  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timeoutId = controller ? setTimeout(() => controller.abort(), 2500) : null;
  try {
    const response = await fetch(url, {
      method: "HEAD",
      cache: "no-cache",
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (response.ok && response.headers.get("content-type")?.startsWith("image/")) {
      return url;
    }
    return null;
  } catch {
    return null;
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

/**
 * Attempts to resolve an asset URL with multiple fallback strategies for handling
 * common backend static file configuration issues.
 */
export async function resolveAssetUrlWithFallbacks(url?: string | null): Promise<string | null> {
  const primary = resolveAssetUrl(url);
  if (!primary) return null;
  if (primary.startsWith("data:") || primary.startsWith("blob:")) return primary;

  const now = Date.now();
  const cached = verifiedAssetResolutionCache.get(primary);
  if (cached && cached.expiresAt > now) {
    return cached.promise;
  }

  const pending = (async () => {
    const verified = await verifyAssetUrl(primary);
    if (verified) return verified;

    const alternatives = generateAlternativePaths(primary);
    for (const alt of alternatives) {
      const verifiedAlt = await verifyAssetUrl(alt);
      if (verifiedAlt) return verifiedAlt;
    }

    // Return primary anyway for display purposes (will trigger img onError if truly inaccessible)
    return primary;
  })();

  if (verifiedAssetResolutionCache.size > 100) {
    verifiedAssetResolutionCache.clear();
  }
  verifiedAssetResolutionCache.set(primary, {
    promise: pending,
    expiresAt: now + ASSET_RESOLUTION_CACHE_TTL_MS,
  });

  try {
    return await pending;
  } catch {
    verifiedAssetResolutionCache.delete(primary);
    return primary;
  }
}

function generateAlternativePaths(url: string): string[] {
  const alternatives = new Set<string>();
  try {
    const parsed = new URL(url);
    const pathname = parsed.pathname;

    // Handle /uploads/onboarding/... paths - try without /onboarding
    if (pathname.startsWith("/uploads/onboarding/")) {
      const withoutOnboarding = pathname.replace("/uploads/onboarding/", "/uploads/");
      alternatives.add(new URL(withoutOnboarding, parsed.origin).href);
    }

    // Handle /uploads/onboarding/company_logo/... - try /uploads/company/logo/
    if (pathname.includes("/company_logo/")) {
      const companyPath = pathname.replace("/onboarding/company_logo/", "/company/logo/");
      alternatives.add(new URL(companyPath, parsed.origin).href);
    }

    // Handle /uploads/onboarding/company_stamp/... - try /uploads/company/stamp/
    if (pathname.includes("/company_stamp/")) {
      const stampPath = pathname.replace("/onboarding/company_stamp/", "/company/stamp/");
      alternatives.add(new URL(stampPath, parsed.origin).href);
    }

    // Try with /api/v1/files/ prefix if backend serves files through API
    if (pathname.startsWith("/uploads/")) {
      const apiPath = pathname.replace("/uploads/", "/api/v1/files/");
      alternatives.add(new URL(apiPath, parsed.origin).href);
    }

    // Try with /static/ prefix
    if (pathname.startsWith("/uploads/")) {
      const staticPath = pathname.replace("/uploads/", "/static/");
      alternatives.add(new URL(staticPath, parsed.origin).href);
    }
  } catch {
    // Ignore URL parsing errors
  }
  alternatives.delete(url);
  return Array.from(alternatives);
}

function collectCandidateObjects(input: unknown): Record<string, unknown>[] {
  if (!input || typeof input !== "object" || Array.isArray(input)) return [];
  const root = input as Record<string, unknown>;
  const candidates: Record<string, unknown>[] = [];
  const seen = new Set<unknown>();

  const pushIfObject = (val: unknown) => {
    if (val && typeof val === "object" && !Array.isArray(val) && !seen.has(val)) {
      seen.add(val);
      candidates.push(val as Record<string, unknown>);
    }
  };

  pushIfObject(root);
  const nestedKeys = [
    "data",
    "organization",
    "company_profile",
    "companyProfile",
    "company",
    "profile",
    "settings",
    "hr_settings",
    "hrSettings",
    "onboarding",
    "steps",
    "step_1",
    "company_details",
    "branding",
    "metadata",
    "org",
    "tenant",
  ] as const;

  for (const key of nestedKeys) {
    pushIfObject(root[key]);
  }
  for (const wrapper of [root.data, root.steps, root.onboarding]) {
    if (wrapper && typeof wrapper === "object") {
      const obj = wrapper as Record<string, unknown>;
      for (const key of nestedKeys) {
        pushIfObject(obj[key]);
      }
    }
  }

  return candidates;
}

function pickFirstString(
  candidates: Record<string, unknown>[],
  keys: readonly string[],
): string | undefined {
  for (const obj of candidates) {
    for (const key of keys) {
      const val = cleanBrandingString(obj[key]);
      if (val) return val;
    }
  }
  return undefined;
}

function formatAddressFromCandidates(candidates: Record<string, unknown>[]): string | undefined {
  return pickFirstString(candidates, [
    "address",
    "company_address",
    "street_address",
    "address_line1",
    "headquarters",
  ]);
}

function pickUrlOrData(
  candidates: Record<string, unknown>[],
  urlKeys: readonly string[],
  dataKeys: readonly string[],
): { url: string | null; dataUrl: string | null; raw?: string } {
  let explicitUrl: string | undefined;
  let explicitDataUrl: string | undefined;

  for (const obj of candidates) {
    for (const key of urlKeys) {
      const val = cleanBrandingString(obj[key]);
      if (!val) continue;
      if (val.startsWith("data:") || val.startsWith("blob:") || detectRawBase64ImageDataUrl(val)) {
        if (!explicitDataUrl) explicitDataUrl = resolveAssetUrl(val) ?? val;
      } else if (!explicitUrl) {
        explicitUrl = val;
      }
    }
    for (const key of dataKeys) {
      const val = cleanBrandingString(obj[key]);
      if (!val) continue;
      if (val.startsWith("data:") || val.startsWith("blob:") || detectRawBase64ImageDataUrl(val)) {
        if (!explicitDataUrl) explicitDataUrl = resolveAssetUrl(val) ?? val;
      } else if (!explicitUrl) {
        explicitUrl = val;
      }
    }
  }

  const resolvedUrl = resolveAssetUrl(explicitUrl) || resolveAssetUrl(explicitDataUrl);
  return {
    url: resolvedUrl,
    dataUrl: explicitDataUrl ?? null,
    raw: explicitUrl ?? explicitDataUrl,
  };
}

export function extractBrandingAssets(
  source: unknown,
  options?: { allowGenericUrl?: boolean },
): ExtractedBrandingAssets {
  const candidates = collectCandidateObjects(source);
  const logoUrlKeys = [
    "company_logo_url",
    "logo_url",
    "logoUrl",
    "companyLogoUrl",
    "org_logo_url",
    "organization_logo_url",
    "company_logo",
    "companyLogo",
    "org_logo",
    "organization_logo",
    "logo_path",
    "logoPath",
    "logo",
    ...(options?.allowGenericUrl ? ["url"] : []),
  ] as const;
  const logoDataKeys = [
    "logo_data_url",
    "logoDataUrl",
    "company_logo_data_url",
    "company_logo_base64",
    "logo_base64",
  ] as const;

  const stampUrlKeys = [
    "company_stamp_url",
    "stamp_url",
    "stampUrl",
    "companyStampUrl",
    "official_stamp_url",
    "company_seal_url",
    "seal_url",
    "org_stamp_url",
    "organization_stamp_url",
    "company_stamp",
    "companyStamp",
    "official_stamp",
    "company_seal",
    "seal",
    "org_stamp",
    "organization_stamp",
    "stamp_path",
    "stampPath",
    "stamp",
    ...(options?.allowGenericUrl ? ["url"] : []),
  ] as const;
  const stampDataKeys = [
    "stamp_data_url",
    "stampDataUrl",
    "company_stamp_data_url",
    "company_stamp_base64",
    "stamp_base64",
  ] as const;

  const signatureKeys = [
    "signature_url",
    "signatureUrl",
    "digital_signature_url",
    "authorized_signature_url",
    "authorized_signature",
    "signature_data_url",
    "signatureDataUrl",
  ] as const;

  const logo = pickUrlOrData(candidates, logoUrlKeys, logoDataKeys);
  const stamp = pickUrlOrData(candidates, stampUrlKeys, stampDataKeys);
  const rawSignature = pickFirstString(candidates, signatureKeys);

  const explicitFyStart = normalizeMonthName(
    pickFirstString(candidates, [
      "fiscal_year_start",
      "financial_year_start",
      "financialYearStart",
      "fiscalYearStart",
    ]),
  );
  const explicitFyEnd = normalizeMonthName(
    pickFirstString(candidates, [
      "fiscal_year_end",
      "financial_year_end",
      "financialYearEnd",
      "fiscalYearEnd",
    ]),
  );
  const fyRange = parseFinancialYearRange(
    pickFirstString(candidates, ["financial_year", "fiscal_year"]),
  );

  return {
    name: pickFirstString(candidates, [
      "company_name",
      "name",
      "companyName",
      "organization_name",
      "org_name",
    ]),
    address: formatAddressFromCandidates(candidates),
    city: pickFirstString(candidates, ["city"]),
    state: pickFirstString(candidates, ["state", "province"]),
    country: pickFirstString(candidates, ["country"]),
    postalCode: pickFirstString(candidates, [
      "postal_code",
      "postalCode",
      "zip",
      "zip_code",
      "pin_code",
      "pincode",
    ]),
    email: pickFirstString(candidates, [
      "email",
      "company_email",
      "contact_email",
      "contactEmail",
      "hr_email",
    ]),
    phone: pickFirstString(candidates, [
      "phone",
      "company_phone",
      "contact_phone",
      "contactPhone",
      "mobile_number",
    ]),
    website: pickFirstString(candidates, ["website", "company_website"]),
    cin: pickFirstString(candidates, ["cin", "registration_number", "gst_number", "tax_id"]),
    currency: normalizeCurrencyCode(
      pickFirstString(candidates, ["currency", "default_currency"]),
    ) || undefined,
    timezone: normalizeTimezoneValue(
      pickFirstString(candidates, ["timezone", "time_zone", "operating_timezone"]),
    ) || undefined,
    financialYearStart: explicitFyStart || fyRange.start || undefined,
    financialYearEnd: explicitFyEnd || fyRange.end || undefined,
    signatoryName: pickFirstString(candidates, [
      "authorized_signatory",
      "signatory_name",
      "admin_name",
      "owner_name",
      "hr_head_name",
    ]),
    signatoryDesignation: pickFirstString(candidates, [
      "signatory_designation",
      "hr_designation",
    ]),
    logoUrl: logo.url,
    logoDataUrl: logo.dataUrl,
    stampUrl: stamp.url,
    stampDataUrl: stamp.dataUrl,
    signatureUrl: resolveAssetUrl(rawSignature),
    rawLogo: logo.raw,
    rawStamp: stamp.raw,
  };
}

export function getBrandingTenantKey(
  company?: { id?: string | null } | null,
  user?: {
    id?: string | null;
    companyId?: string | number | null;
    company_id?: string | number | null;
  } | null,
): string {
  const rawUserCompanyId = user?.companyId ?? user?.company_id;
  const userCompanyId =
    rawUserCompanyId !== undefined && rawUserCompanyId !== null
      ? String(rawUserCompanyId).trim()
      : "";
  if (userCompanyId) return userCompanyId;
  const companyId = company?.id?.trim();
  if (companyId) return companyId;
  return user?.id?.trim() || "default";
}

export function setLocalBrandingOverride(
  tenantKey: string,
  override: { stampDataUrl?: string; logoDataUrl?: string },
): void {
  const existing = localAssetOverrides.get(tenantKey) ?? {};
  localAssetOverrides.set(tenantKey, { ...existing, ...override });
}

export function clearLocalBrandingOverride(
  tenantKey: string,
  fields?: Array<"stampDataUrl" | "logoDataUrl">,
): void {
  if (!fields) {
    localAssetOverrides.delete(tenantKey);
    return;
  }
  const existing = localAssetOverrides.get(tenantKey);
  if (!existing) return;
  const next = { ...existing };
  for (const field of fields) {
    delete next[field];
  }
  if (!next.stampDataUrl && !next.logoDataUrl) {
    localAssetOverrides.delete(tenantKey);
  } else {
    localAssetOverrides.set(tenantKey, next);
  }
}

export function getLocalBrandingOverride(tenantKey: string) {
  return localAssetOverrides.get(tenantKey);
}

export function clearAllLocalBrandingOverrides(): void {
  localAssetOverrides.clear();
}

function isInlineDataUri(value: unknown): boolean {
  return typeof value === "string" && (value.startsWith("data:") || value.length > 2048);
}

/**
 * Merges company profile/branding fields into the aurix workspace store without
 * discarding existing logo or stamp fields when saving unrelated company fields,
 * while deduplicating large inline data URIs so localStorage quota is never exceeded.
 */
export function syncCompanyBrandingToStore(patch: CompanyBrandingSyncPatch): void {
  const currentWs = aurix.get();
  const prevCompany = { ...((currentWs.company ?? {}) as Record<string, unknown>) };
  const cleanPatch: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(patch)) {
    if (value !== undefined && value !== "") {
      cleanPatch[key] = value;
    }
  }

  // Deduplicate large inline base64 strings across redundant asset keys so
  // aurix:workspace:v3 fits comfortably within browser localStorage limits.
  const serverLogoUrl =
    !isInlineDataUri(cleanPatch.logoUrl)
      ? cleanBrandingString(cleanPatch.logoUrl) ||
        (!isInlineDataUri(cleanPatch.company_logo_url)
          ? cleanBrandingString(cleanPatch.company_logo_url)
          : undefined)
      : undefined;
  if (serverLogoUrl) {
    cleanPatch.logoUrl = serverLogoUrl;
    cleanPatch.company_logo_url = serverLogoUrl;
    if (isInlineDataUri(cleanPatch.logoDataUrl)) delete cleanPatch.logoDataUrl;
    if (isInlineDataUri(cleanPatch.company_logo)) delete cleanPatch.company_logo;
    if (isInlineDataUri(prevCompany.logoDataUrl)) delete prevCompany.logoDataUrl;
    if (isInlineDataUri(prevCompany.company_logo)) delete prevCompany.company_logo;
  } else {
    const inlineLogo =
      cleanBrandingString(cleanPatch.logoDataUrl) ??
      (isInlineDataUri(cleanPatch.logoUrl) ? cleanBrandingString(cleanPatch.logoUrl) : undefined) ??
      (isInlineDataUri(cleanPatch.company_logo) ? cleanBrandingString(cleanPatch.company_logo) : undefined);
    if (inlineLogo) {
      cleanPatch.logoDataUrl = inlineLogo;
      if (isInlineDataUri(cleanPatch.logoUrl)) delete cleanPatch.logoUrl;
      if (isInlineDataUri(cleanPatch.company_logo)) delete cleanPatch.company_logo;
      if (isInlineDataUri(cleanPatch.company_logo_url)) delete cleanPatch.company_logo_url;
      if (isInlineDataUri(prevCompany.logoUrl)) delete prevCompany.logoUrl;
      if (isInlineDataUri(prevCompany.company_logo)) delete prevCompany.company_logo;
      if (isInlineDataUri(prevCompany.company_logo_url)) delete prevCompany.company_logo_url;
    }
  }

  const serverStampUrl =
    !isInlineDataUri(cleanPatch.stampUrl)
      ? cleanBrandingString(cleanPatch.stampUrl) ||
        (!isInlineDataUri(cleanPatch.company_stamp_url)
          ? cleanBrandingString(cleanPatch.company_stamp_url)
          : undefined)
      : undefined;
  if (serverStampUrl) {
    cleanPatch.stampUrl = serverStampUrl;
    cleanPatch.company_stamp_url = serverStampUrl;
    if (isInlineDataUri(cleanPatch.stampDataUrl)) delete cleanPatch.stampDataUrl;
    if (isInlineDataUri(cleanPatch.company_stamp)) delete cleanPatch.company_stamp;
    if (isInlineDataUri(prevCompany.stampDataUrl)) delete prevCompany.stampDataUrl;
    if (isInlineDataUri(prevCompany.company_stamp)) delete prevCompany.company_stamp;
  } else {
    const inlineStamp =
      cleanBrandingString(cleanPatch.stampDataUrl) ??
      (isInlineDataUri(cleanPatch.stampUrl) ? cleanBrandingString(cleanPatch.stampUrl) : undefined) ??
      (isInlineDataUri(cleanPatch.company_stamp) ? cleanBrandingString(cleanPatch.company_stamp) : undefined);
    if (inlineStamp) {
      cleanPatch.stampDataUrl = inlineStamp;
      if (isInlineDataUri(cleanPatch.stampUrl)) delete cleanPatch.stampUrl;
      if (isInlineDataUri(cleanPatch.company_stamp)) delete cleanPatch.company_stamp;
      if (isInlineDataUri(cleanPatch.company_stamp_url)) delete cleanPatch.company_stamp_url;
      if (isInlineDataUri(prevCompany.stampUrl)) delete prevCompany.stampUrl;
      if (isInlineDataUri(prevCompany.company_stamp)) delete prevCompany.company_stamp;
      if (isInlineDataUri(prevCompany.company_stamp_url)) delete prevCompany.company_stamp_url;
    }
  }

  const nextName =
    cleanBrandingString(cleanPatch.name) ??
    cleanBrandingString(prevCompany.name) ??
    "Workspace";
  const nextId =
    cleanBrandingString(cleanPatch.id) ??
    cleanBrandingString(prevCompany.id) ??
    cleanBrandingString(
      (currentWs.user as { companyId?: string; company_id?: string } | null)?.companyId ??
        (currentWs.user as { companyId?: string; company_id?: string } | null)?.company_id,
    ) ??
    `co_${Date.now().toString(36)}`;

  aurix.set({
    company: {
      ...prevCompany,
      ...cleanPatch,
      id: nextId,
      name: nextName,
    },
  });
}

export function getCompanyBrandingVersion(): number {
  return brandingVersion;
}

export function subscribeCompanyBranding(listener: () => void): () => void {
  brandingListeners.add(listener);
  return () => {
    brandingListeners.delete(listener);
  };
}

export function notifyCompanyBrandingChanged(): void {
  verifiedAssetResolutionCache.clear();
  brandingVersion += 1;
  brandingListeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // Ignore individual subscriber errors
    }
  });
  try {
    getQueryClient().invalidateQueries({ queryKey: ["company-branding"] });
  } catch {
    // QueryClient may not be initialized in standalone test renders
  }
}
