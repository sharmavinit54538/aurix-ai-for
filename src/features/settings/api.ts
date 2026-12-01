import { apiInstance } from "@/api";
import { aurix } from "@/lib/aurix-store";
import {
  clearLocalBrandingOverride,
  cleanBrandingString,
  extractBrandingAssets,
  getBrandingTenantKey,
  normalizeCurrencyCode,
  normalizeMonthName,
  normalizeTimezoneValue,
  notifyCompanyBrandingChanged,
  resolveAssetUrl,
  syncCompanyBrandingToStore,
} from "@/lib/company-branding";
import { fetchOnboardingFallbackRecord } from "@/features/documents/hooks/useCompanyBranding";
import { profileApi } from "@/services/profileApi";
import type { UpdateCurrentUserPayload } from "@/store/profile/profileTypes";
import { settingsApi } from "@/services/settingsApi";
import { attendanceApi } from "@/services/attendanceApi";
import type {
  AttendanceSettingsForm,
  CompanySettingsForm,
  DepartmentItem,
  DesignationItem,
  DocumentSettingsForm,
  EmployeeSettingsForm,
  LeaveSettingsForm,
  MyProfileForm,
  NotificationSettingsForm,
  PayrollSettingsForm,
  AssetSettingsForm,
} from "./types";

export interface MissingApiErrorDetails {
  isMissingApi: true;
  endpoint: string;
  method: string;
  section: string;
  message: string;
}

export function isMissingApiError(err: unknown): err is MissingApiErrorDetails {
  return (
    typeof err === "object" &&
    err !== null &&
    (err as Record<string, unknown>).isMissingApi === true
  );
}

export function assertBackendSupportedChanges<T extends object>(
  current: T,
  original: T | null,
  unsupported: readonly (keyof T)[],
): void {
  if (!original) return;
  const changed = unsupported.filter((key) => JSON.stringify(current[key]) !== JSON.stringify(original[key]));
  if (changed.length) {
    throw new Error(`Backend does not support saving: ${changed.map(String).join(", ")}.`);
  }
}

function createMissingApiError(
  method: string,
  endpoint: string,
  section: string,
): MissingApiErrorDetails {
  return {
    isMissingApi: true,
    endpoint,
    method,
    section,
    message: `This setting is not available because the required backend API (${method} ${endpoint}) has not been implemented yet.`,
  };
}

function extractPayload<T>(res: unknown, fallback: T): T {
  if (res == null) return fallback;
  const r = res as Record<string, unknown>;
  const body = r.data !== undefined ? r.data : res;
  if (body == null) return fallback;
  if (typeof body === "object" && body !== null) {
    const b = body as Record<string, unknown>;
    if (b.data !== undefined) return b.data as T;
    if (b.result !== undefined) return b.result as T;
  }
  return body as T;
}

function getErrorStatus(err: unknown): number | undefined {
  if (typeof err === "object" && err !== null && "response" in err) {
    const resp = (err as { response?: { status?: number } }).response;
    return resp?.status;
  }
  return undefined;
}

// ─────────────────────────────────────────────────────────────
// 1. Company API
// ─────────────────────────────────────────────────────────────

function isCompanyFormMissingOnboardingFields(form: CompanySettingsForm): boolean {
  return (
    !form.logoUrl ||
    !form.stampUrl ||
    !form.address ||
    !form.contactEmail ||
    !form.contactPhone ||
    !form.website ||
    !form.city ||
    !form.state ||
    !form.country ||
    !form.timezone ||
    !form.currency ||
    !form.financialYearStart
  );
}

function extractForbiddenExtraFields(err: unknown): string[] {
  if (!err || typeof err !== "object") return [];
  const resp = (err as { response?: { status?: number; data?: Record<string, unknown> } }).response;
  if (resp?.status !== 422 || !resp.data) return [];
  const fields: string[] = [];
  if (typeof resp.data.field === "string" && resp.data.field) {
    fields.push(resp.data.field);
  }
  if (Array.isArray(resp.data.errors)) {
    for (const item of resp.data.errors) {
      if (item && typeof item === "object" && typeof (item as { field?: unknown }).field === "string") {
        fields.push((item as { field: string }).field);
      }
    }
  }
  if (Array.isArray(resp.data.detail)) {
    for (const item of resp.data.detail) {
      if (item && typeof item === "object") {
        const loc = (item as { loc?: unknown[] }).loc;
        const lastKey = Array.isArray(loc) ? loc[loc.length - 1] : undefined;
        if (typeof lastKey === "string") fields.push(lastKey);
      }
    }
  }
  return Array.from(new Set(fields));
}

export async function fetchCompanySettings(): Promise<CompanySettingsForm> {
  const res = await apiInstance.get("/api/v1/settings/company");
  const data = extractPayload<Record<string, unknown>>(res, {});
  const assets = extractBrandingAssets(data);
  const currentCompany = aurix.get().company;

  let form: CompanySettingsForm = {
    name: assets.name || "",
    logoUrl: assets.logoUrl || "",
    logoDataUrl: assets.logoDataUrl || "",
    stampUrl: assets.stampUrl || "",
    stampDataUrl: assets.stampDataUrl || "",
    address: assets.address || "",
    city: assets.city || "",
    state: assets.state || "",
    country: assets.country || "",
    postalCode: assets.postalCode || "",
    contactEmail: assets.email || "",
    contactPhone: assets.phone || "",
    website: assets.website || "",
    timezone: assets.timezone || "",
    currency: assets.currency || "",
    financialYearStart: assets.financialYearStart || "",
    financialYearEnd: assets.financialYearEnd || "",
  };

  if (isCompanyFormMissingOnboardingFields(form)) {
    const onboardingRecord = await fetchOnboardingFallbackRecord();
    if (onboardingRecord) {
      const ob = extractBrandingAssets(onboardingRecord);
      form = {
        ...form,
        name: form.name || ob.name || "",
        logoUrl: form.logoUrl || ob.logoUrl || "",
        logoDataUrl: form.logoDataUrl || ob.logoDataUrl || "",
        stampUrl: form.stampUrl || ob.stampUrl || "",
        stampDataUrl: form.stampDataUrl || ob.stampDataUrl || "",
        address: form.address || ob.address || "",
        city: form.city || ob.city || "",
        state: form.state || ob.state || "",
        country: form.country || ob.country || "",
        postalCode: form.postalCode || ob.postalCode || "",
        contactEmail: form.contactEmail || ob.email || "",
        contactPhone: form.contactPhone || ob.phone || "",
        website: form.website || ob.website || "",
        timezone: form.timezone || ob.timezone || "",
        currency: form.currency || ob.currency || "",
        financialYearStart: form.financialYearStart || ob.financialYearStart || "",
        financialYearEnd: form.financialYearEnd || ob.financialYearEnd || "",
      };
    }
  }

  // Fallback to locally stored branding ONLY if backend has not returned the uploaded file URLs yet
  form = {
    ...form,
    name:
      form.name ||
      (currentCompany?.name && currentCompany.name !== "Workspace" ? currentCompany.name : ""),
    logoUrl: form.logoUrl || resolveAssetUrl(currentCompany?.logoUrl) || "",
    logoDataUrl: form.logoDataUrl || currentCompany?.logoDataUrl || "",
    stampUrl: form.stampUrl || resolveAssetUrl(currentCompany?.stampUrl) || "",
    stampDataUrl: form.stampDataUrl || currentCompany?.stampDataUrl || "",
    address: form.address || currentCompany?.address || "",
    city: form.city || currentCompany?.city || "",
    state: form.state || currentCompany?.state || "",
    country: form.country || currentCompany?.country || "",
    contactEmail: form.contactEmail || currentCompany?.email || "",
    contactPhone: form.contactPhone || currentCompany?.phone || "",
    website: form.website || currentCompany?.website || "",
    timezone: form.timezone || normalizeTimezoneValue(currentCompany?.timezone) || "",
    currency: form.currency || normalizeCurrencyCode(currentCompany?.currency) || "",
  };

  if (form.logoUrl || form.stampUrl || form.name) {
    syncCompanyBrandingToStore({
      id: data.id ? String(data.id) : currentCompany?.id,
      name: form.name || undefined,
      email: form.contactEmail || undefined,
      phone: form.contactPhone || undefined,
      address: form.address || undefined,
      city: form.city || undefined,
      state: form.state || undefined,
      country: form.country || undefined,
      website: form.website || undefined,
      timezone: form.timezone || undefined,
      currency: form.currency || undefined,
      ...(form.logoUrl ? { logoUrl: form.logoUrl, company_logo_url: form.logoUrl } : {}),
      ...(form.logoDataUrl ? { logoDataUrl: form.logoDataUrl } : {}),
      ...(assets.rawLogo ? { company_logo: assets.rawLogo } : {}),
      ...(form.stampUrl ? { stampUrl: form.stampUrl, company_stamp_url: form.stampUrl } : {}),
      ...(form.stampDataUrl ? { stampDataUrl: form.stampDataUrl } : {}),
      ...(assets.rawStamp ? { company_stamp: assets.rawStamp } : {}),
    });
  }

  return form;
}

export async function updateCompanySettings(
  data: CompanySettingsForm,
): Promise<CompanySettingsForm> {
  const payload: Record<string, unknown> = {
    name: data.name,
    email: data.contactEmail,
    phone: data.contactPhone,
    website: data.website,
    address: data.address,
    city: data.city,
    state: data.state,
    country: data.country,
    postal_code: data.postalCode || undefined,
    timezone: data.timezone,
    currency: normalizeCurrencyCode(data.currency) || data.currency,
    fiscal_year_start: normalizeMonthName(data.financialYearStart) || data.financialYearStart || undefined,
    fiscal_year_end: normalizeMonthName(data.financialYearEnd) || data.financialYearEnd || undefined,
  };

  let res;
  try {
    res = await apiInstance.put("/api/v1/settings/company", payload);
  } catch (err: unknown) {
    const forbidden = extractForbiddenExtraFields(err);
    const optionalKeys = new Set(["postal_code", "fiscal_year_start", "fiscal_year_end"]);
    const retryKeys = forbidden.filter((f) => optionalKeys.has(f));
    if (retryKeys.length > 0) {
      const stripped = { ...payload };
      for (const k of retryKeys) delete stripped[k];
      res = await apiInstance.put("/api/v1/settings/company", stripped);
    } else {
      throw err;
    }
  }

  const updated = extractPayload<Record<string, unknown>>(res, payload);
  const updatedAssets = extractBrandingAssets(updated);

  const nextForm: CompanySettingsForm = {
    name: updatedAssets.name || data.name,
    logoUrl: updatedAssets.logoUrl || resolveAssetUrl(data.logoUrl) || "",
    logoDataUrl: updatedAssets.logoDataUrl || data.logoDataUrl || "",
    stampUrl: updatedAssets.stampUrl || resolveAssetUrl(data.stampUrl) || "",
    stampDataUrl: updatedAssets.stampDataUrl || data.stampDataUrl || "",
    address: updatedAssets.address ?? data.address,
    city: updatedAssets.city ?? data.city,
    state: updatedAssets.state ?? data.state,
    country: updatedAssets.country ?? data.country,
    postalCode: updatedAssets.postalCode ?? data.postalCode,
    contactEmail: updatedAssets.email ?? data.contactEmail,
    contactPhone: updatedAssets.phone ?? data.contactPhone,
    website: updatedAssets.website ?? data.website,
    timezone: updatedAssets.timezone ?? data.timezone,
    currency: updatedAssets.currency ?? (normalizeCurrencyCode(data.currency) || data.currency),
    financialYearStart: updatedAssets.financialYearStart ?? data.financialYearStart,
    financialYearEnd: updatedAssets.financialYearEnd ?? data.financialYearEnd,
  };

  syncCompanyBrandingToStore({
    id: updated.id ? String(updated.id) : aurix.get().company?.id,
    name: nextForm.name,
    email: nextForm.contactEmail || undefined,
    phone: nextForm.contactPhone || undefined,
    address: nextForm.address || undefined,
    city: nextForm.city || undefined,
    state: nextForm.state || undefined,
    country: nextForm.country || undefined,
    website: nextForm.website || undefined,
    timezone: nextForm.timezone || undefined,
    currency: nextForm.currency || undefined,
    ...(nextForm.logoUrl ? { logoUrl: nextForm.logoUrl, company_logo_url: nextForm.logoUrl } : {}),
    ...(nextForm.logoDataUrl ? { logoDataUrl: nextForm.logoDataUrl } : {}),
    ...(nextForm.stampUrl ? { stampUrl: nextForm.stampUrl, company_stamp_url: nextForm.stampUrl } : {}),
    ...(nextForm.stampDataUrl ? { stampDataUrl: nextForm.stampDataUrl } : {}),
  });
  notifyCompanyBrandingChanged();

  return nextForm;
}

export async function syncOnboardingCompanyToSettings(
  companyInput: Partial<CompanySettingsForm>,
  files?: { logoFile?: File | null; stampFile?: File | null },
): Promise<{ logoUrl?: string; stampUrl?: string }> {
  const result: { logoUrl?: string; stampUrl?: string } = {};
  const payload: Record<string, unknown> = {
    name: companyInput.name || "",
    email: companyInput.contactEmail || "",
    phone: companyInput.contactPhone || "",
    website: companyInput.website || "",
    address: companyInput.address || "",
    city: companyInput.city || "",
    state: companyInput.state || "",
    country: companyInput.country || "",
    timezone: companyInput.timezone || "",
    currency: normalizeCurrencyCode(companyInput.currency) || companyInput.currency || "",
  };

  try {
    await apiInstance.put("/api/v1/settings/company", payload);
  } catch {
    // Non-fatal: onboarding step continues cleanly if /settings/company requires post-onboarding state
  }

  if (files?.logoFile) {
    try {
      const up = await uploadCompanyLogo(files.logoFile);
      if (up.logoUrl) result.logoUrl = up.logoUrl;
    } catch {
      // Non-fatal fallback to company_logo data URL stored via onboarding/company
    }
  }

  if (files?.stampFile) {
    try {
      const up = await uploadCompanyStamp(files.stampFile);
      if (up.stampUrl) result.stampUrl = up.stampUrl;
    } catch {
      // Non-fatal fallback to company_stamp data URL stored via onboarding/company
    }
  }

  return result;
}

export async function uploadCompanyLogo(file: File): Promise<{ logoUrl: string }> {
  const formData = new FormData();
  formData.append("file", file);

  try {
    // Let browser/Axios set multipart/form-data boundary automatically
    const res = await apiInstance.post("/api/v1/settings/company/logo", formData);
    const data = extractPayload<Record<string, unknown>>(res, {});
    const assets = extractBrandingAssets(data, { allowGenericUrl: true });
    const rawLogo = String(
      data.logo_url ||
        data.company_logo_url ||
        data.logoUrl ||
        data.url ||
        data.logo ||
        data.company_logo ||
        "",
    );
    const logoUrl = assets.logoUrl || resolveAssetUrl(rawLogo) || rawLogo;

    if (logoUrl) {
      const ws = aurix.get();
      clearLocalBrandingOverride(getBrandingTenantKey(ws.company, ws.user), ["logoDataUrl"]);
      syncCompanyBrandingToStore({
        logoUrl,
        logoDataUrl: assets.logoDataUrl || logoUrl,
        company_logo_url: logoUrl,
        company_logo: assets.rawLogo || rawLogo || logoUrl,
      });
      notifyCompanyBrandingChanged();
    }

    return { logoUrl };
  } catch (err: unknown) {
    if (getErrorStatus(err) === 404) {
      throw createMissingApiError("POST", "/api/v1/settings/company/logo", "Company Logo Upload");
    }
    throw err;
  }
}

export async function uploadCompanyStamp(file: File): Promise<{ stampUrl: string }> {
  const formData = new FormData();
  formData.append("file", file);

  try {
    const res = await apiInstance.post("/api/v1/settings/company/stamp", formData);
    const data = extractPayload<Record<string, unknown>>(res, {});
    const assets = extractBrandingAssets(data, { allowGenericUrl: true });
    const rawStamp = String(
      data.stamp_url ||
        data.company_stamp_url ||
        data.stampUrl ||
        data.url ||
        data.stamp ||
        data.company_stamp ||
        "",
    );
    const stampUrl = assets.stampUrl || resolveAssetUrl(rawStamp) || rawStamp;

    if (stampUrl) {
      const ws = aurix.get();
      clearLocalBrandingOverride(getBrandingTenantKey(ws.company, ws.user), ["stampDataUrl"]);
      syncCompanyBrandingToStore({
        stampUrl,
        stampDataUrl: assets.stampDataUrl || stampUrl,
        company_stamp_url: stampUrl,
        company_stamp: assets.rawStamp || rawStamp || stampUrl,
      });
      notifyCompanyBrandingChanged();
    }

    return { stampUrl };
  } catch (err: unknown) {
    if (getErrorStatus(err) === 404) {
      throw createMissingApiError("POST", "/api/v1/settings/company/stamp", "Company Stamp Upload");
    }
    throw err;
  }
}

// ─────────────────────────────────────────────────────────────
// 2. My Profile API
// ─────────────────────────────────────────────────────────────

export async function fetchMyProfile(): Promise<MyProfileForm> {
  let profileData: Record<string, unknown> = {};
  try {
    const res = await apiInstance.get("/api/v1/settings/profile");
    profileData = extractPayload<Record<string, unknown>>(res, {});
  } catch {
    // Fallback to session / onboarding profile below
  }

  const extractProfileFields = (d: Record<string, unknown>): MyProfileForm => {
    const combinedFirstLast = [
      cleanBrandingString(d.first_name),
      cleanBrandingString(d.last_name),
    ]
      .filter(Boolean)
      .join(" ");
    const name =
      cleanBrandingString(d.full_name) ||
      cleanBrandingString(d.fullName) ||
      cleanBrandingString(d.name) ||
      combinedFirstLast ||
      "";
    const phone =
      cleanBrandingString(d.phone) ||
      cleanBrandingString(d.mobile_number) ||
      cleanBrandingString(d.phone_number) ||
      "";
    const rawAvatar =
      cleanBrandingString(d.avatar_url) ||
      cleanBrandingString(d.avatarUrl) ||
      cleanBrandingString(d.avatar) ||
      "";
    return {
      name,
      email: cleanBrandingString(d.email) || "",
      phone,
      avatarUrl: resolveAssetUrl(rawAvatar) || rawAvatar,
      designation: cleanBrandingString(d.designation) || "",
      department: cleanBrandingString(d.department) || "",
    };
  };

  let form = extractProfileFields(profileData);

  if (!form.name || !form.email || !form.phone || !form.designation) {
    try {
      const user = (await profileApi.getCurrentUser()) as Record<string, unknown>;
      const sessionForm = extractProfileFields(user || {});
      form = {
        name: form.name || sessionForm.name,
        email: form.email || sessionForm.email,
        phone: form.phone || sessionForm.phone,
        avatarUrl: form.avatarUrl || sessionForm.avatarUrl,
        designation: form.designation || sessionForm.designation,
        department: form.department || sessionForm.department,
      };
    } catch {
      // Non-fatal fallback
    }
  }

  if (!form.name || !form.phone || !form.designation) {
    try {
      const onbRes = await apiInstance.get("/onboarding/profile");
      const onbData = extractPayload<Record<string, unknown>>(onbRes, {});
      const onbForm = extractProfileFields(onbData);
      form = {
        ...form,
        name: form.name || onbForm.name,
        email: form.email || onbForm.email,
        phone: form.phone || onbForm.phone,
        avatarUrl: form.avatarUrl || onbForm.avatarUrl,
        designation: form.designation || onbForm.designation,
        department: form.department || onbForm.department,
      };
    } catch {
      // Non-fatal fallback
    }
  }

  return form;
}

export async function updateMyProfile(form: MyProfileForm): Promise<MyProfileForm> {
  const payload: UpdateCurrentUserPayload = {};
  if (form.name?.trim()) {
    payload.full_name = form.name.trim();
    payload.name = form.name.trim();
  }
  if (form.email?.trim()) payload.email = form.email.trim();
  if (form.phone !== undefined && form.phone !== null) payload.phone = form.phone.trim();
  if (form.designation?.trim()) payload.designation = form.designation.trim();
  if (form.department?.trim()) payload.department = form.department.trim();

  const updated = (await profileApi.updateCurrentUser(payload as Record<string, unknown>)) as Record<
    string,
    unknown
  >;

  const nextName =
    cleanBrandingString(updated?.full_name) ||
    cleanBrandingString(updated?.name) ||
    [cleanBrandingString(updated?.first_name), cleanBrandingString(updated?.last_name)]
      .filter(Boolean)
      .join(" ") ||
    form.name;
  const nextEmail = cleanBrandingString(updated?.email) || form.email;
  const nextPhone =
    cleanBrandingString(updated?.phone) ||
    cleanBrandingString(updated?.mobile_number) ||
    form.phone;
  const nextAvatar =
    resolveAssetUrl(
      cleanBrandingString(updated?.avatar_url) || cleanBrandingString(updated?.avatarUrl),
    ) || form.avatarUrl;

  const ws = aurix.get();
  if (ws.user) {
    aurix.set({
      user: {
        ...ws.user,
        fullName: nextName,
        email: nextEmail,
        phone: nextPhone,
      },
    });
  }

  return {
    ...form,
    name: nextName,
    email: nextEmail,
    phone: nextPhone,
    avatarUrl: nextAvatar,
    designation: cleanBrandingString(updated?.designation) || form.designation,
    department: cleanBrandingString(updated?.department) || form.department,
  };
}

export async function uploadProfileAvatar(file: File): Promise<string> {
  const res = (await profileApi.uploadAvatar(file)) as Record<string, unknown>;
  const raw =
    cleanBrandingString(res?.avatar_url) ||
    cleanBrandingString(res?.avatarUrl) ||
    cleanBrandingString(res?.url) ||
    "";
  return resolveAssetUrl(raw) || raw;
}

export async function changeMyPassword(payload: {
  currentPassword?: string;
  newPassword: string;
  confirmPassword: string;
}): Promise<{ success: boolean; message: string }> {
  return await profileApi.changePassword({
    currentPassword: payload.currentPassword || "",
    newPassword: payload.newPassword,
    confirmPassword: payload.confirmPassword,
  });
}

export async function changeMyEmail(newEmail: string): Promise<{ success: boolean; message: string }> {
  const res = await apiInstance.patch("/api/v1/auth/change-email", { new_email: newEmail });
  return { success: true, message: res.data?.message || "Email change requested. Please verify your new email." };
}

export async function verifyNewEmail(email: string, otp: string): Promise<{ success: boolean; message: string }> {
  const res = await apiInstance.post("/api/v1/auth/verify-new-email", { email, otp });
  return { success: true, message: res.data?.message || "Email verified successfully!" };
}

export async function changeMyPhone(newPhone: string): Promise<{ success: boolean; message: string }> {
  const res = await apiInstance.patch("/api/v1/auth/change-phone", { new_phone: newPhone });
  return { success: true, message: res.data?.message || "Phone number updated successfully!" };
}

// ─────────────────────────────────────────────────────────────
// 3. Employees API
// ─────────────────────────────────────────────────────────────

export async function fetchDepartmentsList(): Promise<DepartmentItem[]> {
  try {
    const res = await apiInstance.get("/departments", { params: { limit: 100 } });
    const data = extractPayload<Record<string, unknown>>(res, {});
    let items: Record<string, unknown>[] = [];
    if (Array.isArray(data)) items = data;
    else if (Array.isArray(data?.items)) items = data.items;
    else if (Array.isArray(data?.departments)) items = data.departments;

    return items.map((d) => {
      const mgr = d.manager_details as Record<string, unknown> | undefined;
      return {
        id: String(d.id || ""),
        name: String(d.department_name || d.name || d.title || ""),
        code: d.department_code ? String(d.department_code) : d.code ? String(d.code) : "",
        description: d.description ? String(d.description) : "",
        managerName: String(mgr?.name || d.manager_name || d.departmentHeadName || "Unassigned"),
        employeeCount: Number(d.employee_count ?? d.employees_count ?? 0),
      };
    });
  } catch (err) {
    console.error("Failed to load departments:", err);
    return [];
  }
}

export async function createDepartmentApi(payload: {
  name: string;
  code?: string;
  description?: string;
}): Promise<void> {
  await apiInstance.post("/departments", {
    department_name: payload.name,
    department_code: payload.code || payload.name.slice(0, 3).toUpperCase(),
    description: payload.description || "",
  });
}

export async function deleteDepartmentApi(id: string): Promise<void> {
  await apiInstance.delete(`/departments/${id}`);
}

export async function fetchDesignationsList(): Promise<DesignationItem[]> {
  try {
    const res = await apiInstance.get("/designations");
    const data = extractPayload<Record<string, unknown>>(res, {});
    let items: Record<string, unknown>[] = [];
    if (Array.isArray(data)) items = data;
    else if (Array.isArray(data?.items)) items = data.items;
    return items.map((item) => ({
      id: String(item.id || item.name),
      name: String(item.name || item.title || item),
      department: item.department ? String(item.department) : "",
      level: item.level ? String(item.level) : "",
    }));
  } catch {
    return [];
  }
}

export async function fetchEmployeeSettings(): Promise<EmployeeSettingsForm> {
  try {
    const res = await apiInstance.get("/settings/employees");
    const data = extractPayload<Record<string, unknown>>(res, {});
    const rawFormat = String(data.employee_id_format ?? data.employeeIdFormat ?? "");
    return {
      idPrefix: String(data.employee_id_prefix ?? data.idPrefix ?? "EMP"),
      idNumberLength: Number(rawFormat.match(/sequence:0?(\d+)d/)?.[1] ?? 4),
      idSuffix: "",
      probationDays: Number(data.probation_period_days ?? data.probationDays ?? 90),
      noticePeriodDays: Number(data.notice_period_days ?? data.noticePeriodDays ?? 30),
      allowPastJoiningDate: Boolean(data.allow_past_joining_date ?? data.allowPastJoiningDate ?? true),
      maxPastJoiningDays: Number(data.max_past_joining_days ?? data.maxPastJoiningDays ?? 60),
      statuses: Array.isArray(data.statuses)
        ? (data.statuses as string[])
        : ["Active", "Probation", "Notice Period", "Terminated"],
      employmentTypes: Array.isArray(data.employment_types ?? data.employmentTypes)
        ? ((data.employment_types ?? data.employmentTypes) as string[])
        : ["Full-Time", "Part-Time", "Contract", "Intern"],
    };
  } catch (err: unknown) {
    if (getErrorStatus(err) === 404) {
      throw createMissingApiError("GET", "/api/v1/settings/employees", "Employee Rules & Formats");
    }
    throw err;
  }
}

export async function updateEmployeeSettings(form: EmployeeSettingsForm): Promise<void> {
  try {
    await apiInstance.put("/settings/employees", {
      employee_id_prefix: form.idPrefix,
      employee_id_format: `${form.idPrefix}-{sequence:0${form.idNumberLength}d}${form.idSuffix}`,
      probation_period_days: form.probationDays,
    });
  } catch (err: unknown) {
    if (getErrorStatus(err) === 404) {
      throw createMissingApiError("PUT", "/api/v1/settings/employees", "Employee Rules & Formats");
    }
    throw err;
  }
}

// ─────────────────────────────────────────────────────────────
// 4. Attendance Settings API
// ─────────────────────────────────────────────────────────────

export async function fetchFaceBiometricSupport(): Promise<{
  supported: boolean;
  enrolled: boolean;
}> {
  try {
    const res = await attendanceApi.getFaceStatus();
    return {
      supported: true,
      enrolled: res.is_enrolled,
    };
  } catch {
    return { supported: false, enrolled: false };
  }
}

export async function fetchAttendanceSettings(): Promise<AttendanceSettingsForm> {
  try {
    const res = await apiInstance.get("/attendance/settings");
    const data = extractPayload<Record<string, unknown>>(res, {});
    return {
      attendanceMethod:
        ((data.attendanceMethod ?? data.attendance_method) as AttendanceSettingsForm["attendanceMethod"]) || "web",
      faceVerificationEnabled: Boolean(
        data.faceVerificationEnabled ?? data.face_verification_enabled ?? false,
      ),
      faceConfidenceThreshold: Number(
        data.faceConfidenceThreshold ?? data.face_confidence_threshold ?? 85,
      ),
      workStartTime: String(data.workStartTime ?? data.work_start_time ?? "09:30"),
      workEndTime: String(data.workEndTime ?? data.work_end_time ?? "18:30"),
      fullDayMinHours: Number(data.fullDayMinHours ?? data.full_day_min_hours ?? 8),
      halfDayMinHours: Number(data.halfDayMinHours ?? data.half_day_min_hours ?? 4),
      gracePeriodMinutes: Number(data.gracePeriodMinutes ?? data.grace_period_minutes ?? 15),
      maxLateMarksPerMonth: Number(
        data.maxLateMarksPerMonth ?? data.max_late_marks_per_month ?? 3,
      ),
      lateMarkPenaltyType:
        ((data.lateMarkPenaltyType ??
          data.late_mark_penalty_type) as AttendanceSettingsForm["lateMarkPenaltyType"]) || "half_day",
      earlyLeaveThresholdMinutes: Number(
        data.earlyLeaveThresholdMinutes ?? data.early_leave_threshold_minutes ?? 30,
      ),
      overtimeEligible: Boolean(data.overtimeEligible ?? data.overtime_eligible ?? true),
      minOvertimeMinutes: Number(data.minOvertimeMinutes ?? data.min_overtime_minutes ?? 60),
      overtimeRateMultiplier: Number(
        data.overtimeRateMultiplier ?? data.overtime_rate_multiplier ?? 1.5,
      ),
      notifyOnLateCheckIn: Boolean(
        data.notifyOnLateCheckIn ?? data.notify_on_late_check_in ?? true,
      ),
      notifyOnMissedCheckOut: Boolean(
        data.notifyOnMissedCheckOut ?? data.notify_on_missed_check_out ?? true,
      ),
    };
  } catch (err: unknown) {
    if (getErrorStatus(err) === 404) {
      throw createMissingApiError("GET", "/api/v1/attendance/settings", "Attendance Configuration");
    }
    throw err;
  }
}

export async function updateAttendanceSettings(form: AttendanceSettingsForm): Promise<void> {
  try {
    await apiInstance.put("/attendance/settings", form);
  } catch (err: unknown) {
    if (getErrorStatus(err) === 404) {
      throw createMissingApiError("PUT", "/api/v1/attendance/settings", "Attendance Configuration");
    }
    throw err;
  }
}

// ─────────────────────────────────────────────────────────────
// 5. Leave Settings API
// ─────────────────────────────────────────────────────────────

export async function fetchLeaveSettings(): Promise<LeaveSettingsForm> {
  try {
    const res = await apiInstance.get("/settings/leaves");
    const data = extractPayload<Record<string, unknown>>(res, {});
    let rawLeaveTypes = Array.isArray(data.leave_types)
      ? (data.leave_types as Record<string, unknown>[])
      : Array.isArray(data.leaveTypes)
        ? (data.leaveTypes as Record<string, unknown>[])
        : Array.isArray(data.leave_policies)
          ? (data.leave_policies as Record<string, unknown>[])
          : [];

    if (rawLeaveTypes.length === 0) {
      try {
        const obRes = await apiInstance.get("/onboarding/leave-policies");
        const obData = extractPayload<unknown>(obRes, []);
        if (Array.isArray(obData)) {
          rawLeaveTypes = obData as Record<string, unknown>[];
        } else if (
          obData &&
          typeof obData === "object" &&
          Array.isArray((obData as { leave_policies?: unknown }).leave_policies)
        ) {
          rawLeaveTypes = (obData as { leave_policies: Record<string, unknown>[] }).leave_policies;
        }
      } catch {
        // Ignore optional onboarding leave policies fallback failure
      }
    }

    return {
      leaveTypes: rawLeaveTypes.map((item) => ({
        id: String(item.id ?? item.policy_id ?? item.code ?? item.name ?? ""),
        name: String(item.name ?? item.leave_type ?? item.policy_name ?? ""),
        annualQuota: Number(item.annual_entitlement ?? item.annualQuota ?? item.days ?? 0),
        carryForwardAllowed: Boolean(item.carry_forward ?? item.carryForwardAllowed),
        maxCarryForwardDays: Number(
          item.max_carry_forward_days ??
            item.maxCarryForwardDays ??
            data.max_carry_forward_days ??
            data.maxCarryForwardDays ??
            0,
        ),
        requiresAttachment: Boolean(item.requires_attachment ?? item.requiresAttachment ?? false),
        paid: Boolean(item.is_paid ?? item.paid ?? true),
        requiresApproval: Boolean(item.requires_approval ?? item.requiresApproval ?? true),
      })),
      approvalWorkflow: String(
        data.approval_workflow ?? data.approvalWorkflow ?? "MANAGER_THEN_HR",
      ).toLowerCase() as LeaveSettingsForm["approvalWorkflow"],
      autoApproveDaysAfterPending: Number(
        data.auto_approve_days_after_pending ?? data.autoApproveDaysAfterPending ?? 7,
      ),
      allowNegativeBalance: Boolean(
        data.negative_balance_allowed ?? data.allowNegativeBalance ?? false,
      ),
      notifyOnLeaveRequest: Boolean(
        data.notify_on_leave_request ?? data.notifyOnLeaveRequest ?? true,
      ),
      notifyOnApprovalDecision: Boolean(
        data.notify_on_approval_decision ?? data.notifyOnApprovalDecision ?? true,
      ),
    };
  } catch (err: unknown) {
    if (getErrorStatus(err) === 404) {
      throw createMissingApiError("GET", "/api/v1/settings/leaves", "Leave Policy & Allowances");
    }
    throw err;
  }
}

export async function updateLeaveSettings(form: LeaveSettingsForm): Promise<void> {
  try {
    await apiInstance.put("/settings/leaves", {
      approval_workflow: form.approvalWorkflow.toUpperCase(),
      negative_balance_allowed: form.allowNegativeBalance,
      max_carry_forward_days: Math.max(0, ...form.leaveTypes.map((item) => item.maxCarryForwardDays)),
      leave_types: form.leaveTypes.map((item) => ({
        id: item.id,
        name: item.name,
        annual_entitlement: item.annualQuota,
        carry_forward: item.carryForwardAllowed,
        requires_approval: item.requiresApproval ?? true,
      })),
    });
  } catch (err: unknown) {
    if (getErrorStatus(err) === 404) {
      throw createMissingApiError("PUT", "/api/v1/settings/leaves", "Leave Policy & Allowances");
    }
    throw err;
  }
}

// ─────────────────────────────────────────────────────────────
// 6. Payroll Settings API
// ─────────────────────────────────────────────────────────────

export async function fetchPayrollSettings(): Promise<PayrollSettingsForm> {
  try {
    const res = await apiInstance.get("/payroll/settings");
    const data = extractPayload<Record<string, unknown>>(res, {});
    return {
      payFrequency: String(data.pay_cycle_type ?? "MONTHLY").toLowerCase() as PayrollSettingsForm["payFrequency"],
      currency: String(data.currency ?? "INR"),
      salaryStructureName: String(data.settings_data && typeof data.settings_data === "object" ? (data.settings_data as Record<string, unknown>).salaryStructureName ?? "" : ""),
      components: data.settings_data && typeof data.settings_data === "object" && Array.isArray((data.settings_data as Record<string, unknown>).components)
        ? ((data.settings_data as Record<string, unknown>).components as PayrollSettingsForm["components"])
        : [],
      pfEnabled: Boolean(data.pf_enabled),
      pfEmployeePercent: Number(data.employee_pf_rate ?? 0) * 100,
      pfEmployerPercent: Number(data.employer_pf_rate ?? 0) * 100,
      pfWageCeiling: Number(data.pf_wage_ceiling ?? 0),
      esiEnabled: Boolean(data.esi_enabled),
      esiEmployeePercent: Number(data.employee_esi_rate ?? 0) * 100,
      esiEmployerPercent: Number(data.employer_esi_rate ?? 0) * 100,
      esiWageCeiling: Number(data.esi_wage_ceiling ?? 0),
      ptEnabled: Boolean(data.pt_state),
      ptState: String(data.pt_state ?? ""),
      tdsWindowOpen: Boolean(data.tdsWindowOpen ?? false),
      tdsDefaultRegime: String(data.default_tax_regime ?? "NEW").toLowerCase() as PayrollSettingsForm["tdsDefaultRegime"],
      payslipGenerationDay: Number(data.salary_payment_date ?? 1),
      passwordProtectedPayslips: Boolean(data.passwordProtectedPayslips ?? false),
      showLeaveBalanceOnPayslip: Boolean(data.showLeaveBalanceOnPayslip ?? false),
    };
  } catch (err: unknown) {
    if (getErrorStatus(err) === 404) {
      throw createMissingApiError(
        "GET",
        "/api/v1/payroll/settings",
        "Statutory Payroll & Structures",
      );
    }
    throw err;
  }
}

export async function updatePayrollSettings(form: PayrollSettingsForm): Promise<void> {
  try {
    await apiInstance.put("/payroll/settings", {
      pay_cycle_type: form.payFrequency.toUpperCase(),
      currency: form.currency,
      pf_enabled: form.pfEnabled,
      employee_pf_rate: form.pfEmployeePercent / 100,
      employer_pf_rate: form.pfEmployerPercent / 100,
      pf_wage_ceiling: form.pfWageCeiling,
      esi_enabled: form.esiEnabled,
      employee_esi_rate: form.esiEmployeePercent / 100,
      employer_esi_rate: form.esiEmployerPercent / 100,
      esi_wage_ceiling: form.esiWageCeiling,
      pt_state: form.ptState || undefined,
      default_tax_regime: form.tdsDefaultRegime.toUpperCase(),
      salary_payment_date: form.payslipGenerationDay,
      settings_data: { salaryStructureName: form.salaryStructureName, components: form.components },
    });
  } catch (err: unknown) {
    if (getErrorStatus(err) === 404) {
      throw createMissingApiError(
        "PUT",
        "/api/v1/payroll/settings",
        "Statutory Payroll & Structures",
      );
    }
    throw err;
  }
}

// ─────────────────────────────────────────────────────────────
// 7. Documents Settings API
// ─────────────────────────────────────────────────────────────

export async function fetchDocumentCategoriesList(): Promise<{ id: string; name: string }[]> {
  try {
    const res = await apiInstance.get("/documents/categories");
    const data = extractPayload<Record<string, unknown>[]>(res, []);
    if (Array.isArray(data)) {
      return data.map((d) => ({
        id: String(d.id || ""),
        name: String(d.name || ""),
      }));
    }
    return [];
  } catch {
    return [];
  }
}

export async function fetchDocumentSettings(): Promise<DocumentSettingsForm> {
  try {
    const res = await apiInstance.get("/settings/documents");
    const data = extractPayload<Record<string, unknown>>(res, {});
    return {
      documentTypes: Array.isArray(data.document_categories)
        ? (data.document_categories as Record<string, unknown>[]).map((item) => ({
            id: String(item.id ?? ""),
            name: String(item.name ?? ""),
            mandatory: Boolean(item.required),
            allowedFormats: Array.isArray(data.allowed_file_types) ? data.allowed_file_types as string[] : [],
            maxSizeMb: Number(data.max_file_size_mb ?? 0),
            requiresHrVerification: Boolean(data.verification_required),
            hasExpiry: Number(item.expiry_months ?? 0) > 0,
            expiryMonths: Number(item.expiry_months ?? 0),
          }))
        : [],
      expiryReminderDays: Array.isArray(data.expiry_reminder_days)
        ? (data.expiry_reminder_days as number[])
        : [30, 15, 7],
      salarySlipWatermark: Boolean(data.salarySlipWatermark ?? true),
      salarySlipVisibleToEmployee: Boolean(data.salarySlipVisibleToEmployee ?? true),
      provisionSlipLockedRequired: Boolean(data.provisionSlipLockedRequired ?? true),
      provisionSlipVisibleToEmployee: Boolean(data.provisionSlipVisibleToEmployee ?? false),
      templatesCount: Number(data.templatesCount || 0),
    };
  } catch (err: unknown) {
    if (getErrorStatus(err) === 404) {
      throw createMissingApiError("GET", "/api/v1/settings/documents", "Document & Slip Policies");
    }
    throw err;
  }
}

export async function updateDocumentSettings(form: DocumentSettingsForm): Promise<void> {
  try {
    await apiInstance.put("/settings/documents", {
      expiry_reminder_days: form.expiryReminderDays,
      document_categories: form.documentTypes.map((item) => ({
        id: item.id,
        name: item.name,
        required: item.mandatory,
        expiry_months: item.hasExpiry ? item.expiryMonths ?? 12 : 0,
      })),
    });
  } catch (err: unknown) {
    if (getErrorStatus(err) === 404) {
      throw createMissingApiError("PUT", "/api/v1/settings/documents", "Document & Slip Policies");
    }
    throw err;
  }
}

// ─────────────────────────────────────────────────────────────
// 8. Assets Settings API
// ─────────────────────────────────────────────────────────────

export async function fetchAssetSettings(): Promise<AssetSettingsForm> {
  try {
    const res = await apiInstance.get("/settings/assets");
    const data = extractPayload<Record<string, unknown>>(res, {});
    return {
      categories: Array.isArray(data.asset_categories)
        ? (data.asset_categories as Record<string, unknown>[]).map((item) => ({
            id: String(item.id ?? ""),
            name: String(item.name ?? ""),
            description: "",
            requiresSerialNumber: false,
            requiresWarrantyTracking: false,
            defaultUsefulLifeYears: Number(item.default_useful_life_years ?? 0),
          }))
        : [],
      requireEmployeeAcknowledgment: Boolean(data.requireEmployeeAcknowledgment ?? true),
      mandatoryClearanceOnExit: Boolean(data.mandatoryClearanceOnExit ?? true),
      notifyWarrantyExpiryDays: Number(Array.isArray(data.warranty_reminder_days) ? data.warranty_reminder_days[0] : 30),
      notifyAssetReturnDays: Number(data.notifyAssetReturnDays || 7),
    };
  } catch (err: unknown) {
    if (getErrorStatus(err) === 404) {
      throw createMissingApiError(
        "GET",
        "/api/v1/settings/assets",
        "Asset Allocation & Return Policies",
      );
    }
    throw err;
  }
}

export async function updateAssetSettings(form: AssetSettingsForm): Promise<void> {
  try {
    await apiInstance.put("/settings/assets", {
      warranty_reminder_days: [form.notifyWarrantyExpiryDays],
      asset_categories: form.categories.map((item) => ({
        id: item.id,
        name: item.name,
        default_useful_life_years: item.defaultUsefulLifeYears,
      })),
    });
  } catch (err: unknown) {
    if (getErrorStatus(err) === 404) {
      throw createMissingApiError(
        "PUT",
        "/api/v1/settings/assets",
        "Asset Allocation & Return Policies",
      );
    }
    throw err;
  }
}

// ─────────────────────────────────────────────────────────────
// 9. Notifications Settings API
// ─────────────────────────────────────────────────────────────

export async function fetchNotificationSettings(): Promise<NotificationSettingsForm> {
  const data = await settingsApi.getNotificationSettings();
  return {
    emailNotifications: Boolean(data?.emailNotifications ?? true),
    inAppAlerts: Boolean(data?.inAppAlerts ?? true),
    slackAlerts: Boolean(data?.slackAlerts ?? false),
    weeklyDigest: Boolean(data?.weeklyDigest ?? false),
    securityAlerts: Boolean(data?.securityAlerts ?? true),
  };
}

export async function updateNotificationSettings(form: NotificationSettingsForm): Promise<void> {
  await settingsApi.updateNotificationSettings({
    emailNotifications: form.emailNotifications,
    inAppAlerts: form.inAppAlerts,
    slackAlerts: form.slackAlerts,
    weeklyDigest: form.weeklyDigest,
    securityAlerts: form.securityAlerts,
  });
}

export async function sendTestNotificationEmail(
  email: string,
): Promise<{ success: boolean; message: string }> {
  return await settingsApi.testEmail({ email });
}
