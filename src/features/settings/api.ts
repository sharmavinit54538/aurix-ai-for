import { apiInstance } from "@/api";
import { aurix } from "@/lib/aurix-store";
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

export async function fetchCompanySettings(): Promise<CompanySettingsForm> {
  const res = await apiInstance.get("/api/v1/settings/company");
  const data = extractPayload<Record<string, unknown>>(res, {});
  return {
    name: String(data.name || data.company_name || ""),
    logoUrl: String(data.logo_url || data.logoUrl || data.logo || ""),
    logoDataUrl: String(data.logo_data_url || data.logoDataUrl || ""),
    stampUrl: String(data.stamp_url || data.stampUrl || ""),
    stampDataUrl: String(data.stamp_data_url || data.stampDataUrl || ""),
    address: String(data.address || ""),
    city: String(data.city || ""),
    state: String(data.state || ""),
    country: String(data.country || ""),
    postalCode: String(data.postal_code || data.postalCode || data.zip || ""),
    contactEmail: String(data.email || ""),
    contactPhone: String(data.phone || data.contactPhone || ""),
    website: String(data.website || ""),
    timezone: String(data.timezone || ""),
    currency: String(data.currency || ""),
    financialYearStart: String(data.fiscal_year_start || data.financialYearStart || ""),
    financialYearEnd: String(data.fiscal_year_end || data.financialYearEnd || ""),
  };
}

export async function updateCompanySettings(
  data: CompanySettingsForm,
): Promise<CompanySettingsForm> {
  const payload = {
    name: data.name,
    email: data.contactEmail,
    phone: data.contactPhone,
    website: data.website,
    address: data.address,
    city: data.city,
    state: data.state,
    country: data.country,
    timezone: data.timezone,
    currency: data.currency,
  };

  const res = await apiInstance.put("/api/v1/settings/company", payload);
  const updated = extractPayload<Record<string, unknown>>(res, payload);

  if (updated?.name) {
    const currentWs = aurix.get();
    aurix.set({
      company: {
        id: String(updated.id || currentWs.company?.id || ""),
        name: String(updated.name),
        email: updated.email ? String(updated.email) : undefined,
        phone: updated.phone ? String(updated.phone) : undefined,
        address: updated.address ? String(updated.address) : undefined,
        city: updated.city ? String(updated.city) : undefined,
        state: updated.state ? String(updated.state) : undefined,
        country: updated.country ? String(updated.country) : undefined,
        website: updated.website ? String(updated.website) : undefined,
        timezone: updated.timezone ? String(updated.timezone) : undefined,
      },
    });
  }

  return {
    ...data,
    name: String(updated.name || data.name),
  };
}

export async function uploadCompanyLogo(file: File): Promise<{ logoUrl: string }> {
  const formData = new FormData();
  formData.append("file", file);

  try {
    // Let browser/Axios set multipart/form-data boundary automatically
    const res = await apiInstance.post("/api/v1/settings/company/logo", formData);
    const data = extractPayload<Record<string, unknown>>(res, {});
    const logoUrl = String(data.logo_url || data.logoUrl || data.url || data.logo || "");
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
    const stampUrl = String(data.stamp_url || data.stampUrl || data.url || "");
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
  try {
    const res = await apiInstance.get("/api/v1/settings/profile");
    const data = extractPayload<Record<string, unknown>>(res, {});
    if (data && (data.full_name || data.name || data.email)) {
      return {
        name: String(data.full_name || data.name || ""),
        email: String(data.email || ""),
        phone: String(data.phone || ""),
        avatarUrl: String(data.avatar_url || data.avatarUrl || ""),
        designation: String(data.designation || ""),
        department: String(data.department || ""),
      };
    }
  } catch {
    // Fallback to user session endpoint
  }

  const user = await profileApi.getCurrentUser();
  return {
    name: user.fullName || user.name || "",
    email: user.email || "",
    phone: user.phone || "",
    avatarUrl: user.avatarUrl || "",
    designation: user.designation || "",
    department: user.department || "",
  };
}

export async function updateMyProfile(form: MyProfileForm): Promise<MyProfileForm> {
  const payload: UpdateCurrentUserPayload = {};
  if (form.name?.trim()) payload.full_name = form.name.trim();
  if (form.email?.trim()) payload.email = form.email.trim();
  if (form.phone !== undefined && form.phone !== null) payload.phone = form.phone.trim();
  if (form.designation?.trim()) payload.designation = form.designation.trim();
  if (form.department?.trim()) payload.department = form.department.trim();

  const updated = await profileApi.updateCurrentUser(payload);

  const ws = aurix.get();
  if (ws.user) {
    aurix.set({
      user: {
        ...ws.user,
        fullName: updated.full_name || form.name,
        email: updated.email || form.email,
        phone: updated.phone || form.phone,
      },
    });
  }

  return {
    ...form,
    name: updated.full_name || form.name,
    email: updated.email || form.email,
    phone: updated.phone || form.phone,
    avatarUrl: updated.avatar_url || form.avatarUrl,
    designation: updated.designation || form.designation,
    department: updated.department || form.department,
  };
}

export async function uploadProfileAvatar(file: File): Promise<string> {
  const res = await profileApi.uploadAvatar(file);
  return res.avatar_url || res.avatarUrl || "";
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
    return {
      idPrefix: String(data.employee_id_prefix ?? "EMP"),
      idNumberLength: Number(String(data.employee_id_format ?? "").match(/sequence:0?(\d+)d/)?.[1] ?? 4),
      idSuffix: "",
      probationDays: Number(data.probation_period_days ?? 90),
      noticePeriodDays: Number(data.noticePeriodDays || 30),
      allowPastJoiningDate: Boolean(data.allowPastJoiningDate ?? true),
      maxPastJoiningDays: Number(data.maxPastJoiningDays || 60),
      statuses: Array.isArray(data.statuses)
        ? (data.statuses as string[])
        : ["Active", "Probation", "Notice Period", "Terminated"],
      employmentTypes: Array.isArray(data.employmentTypes)
        ? (data.employmentTypes as string[])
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
        (data.attendanceMethod as AttendanceSettingsForm["attendanceMethod"]) || "web",
      faceVerificationEnabled: Boolean(data.faceVerificationEnabled ?? false),
      faceConfidenceThreshold: Number(data.faceConfidenceThreshold || 85),
      workStartTime: String(data.workStartTime || "09:30"),
      workEndTime: String(data.workEndTime || "18:30"),
      fullDayMinHours: Number(data.fullDayMinHours || 8),
      halfDayMinHours: Number(data.halfDayMinHours || 4),
      gracePeriodMinutes: Number(data.gracePeriodMinutes || 15),
      maxLateMarksPerMonth: Number(data.maxLateMarksPerMonth || 3),
      lateMarkPenaltyType:
        (data.lateMarkPenaltyType as AttendanceSettingsForm["lateMarkPenaltyType"]) || "half_day",
      earlyLeaveThresholdMinutes: Number(data.earlyLeaveThresholdMinutes || 30),
      overtimeEligible: Boolean(data.overtimeEligible ?? true),
      minOvertimeMinutes: Number(data.minOvertimeMinutes || 60),
      overtimeRateMultiplier: Number(data.overtimeRateMultiplier || 1.5),
      notifyOnLateCheckIn: Boolean(data.notifyOnLateCheckIn ?? true),
      notifyOnMissedCheckOut: Boolean(data.notifyOnMissedCheckOut ?? true),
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
    return {
      leaveTypes: Array.isArray(data.leave_types)
        ? (data.leave_types as Record<string, unknown>[]).map((item) => ({
            id: String(item.id ?? ""),
            name: String(item.name ?? ""),
            annualQuota: Number(item.annual_entitlement ?? 0),
            carryForwardAllowed: Boolean(item.carry_forward),
            maxCarryForwardDays: Number(data.max_carry_forward_days ?? 0),
            requiresAttachment: false,
            paid: true,
            requiresApproval: Boolean(item.requires_approval),
          }))
        : [],
      approvalWorkflow: String(data.approval_workflow ?? "MANAGER_THEN_HR").toLowerCase() as LeaveSettingsForm["approvalWorkflow"],
      autoApproveDaysAfterPending: Number(data.autoApproveDaysAfterPending || 7),
      allowNegativeBalance: Boolean(data.negative_balance_allowed ?? false),
      notifyOnLeaveRequest: Boolean(data.notifyOnLeaveRequest ?? true),
      notifyOnApprovalDecision: Boolean(data.notifyOnApprovalDecision ?? true),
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
