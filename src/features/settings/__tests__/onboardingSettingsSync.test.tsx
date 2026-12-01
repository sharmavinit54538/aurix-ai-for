import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import apiInstance from "@/api/apiInstance";
import * as baseUrlModule from "@/api/baseUrl";
import { aurix } from "@/lib/aurix-store";
import {
  clearAllLocalBrandingOverrides,
  notifyCompanyBrandingChanged,
} from "@/lib/company-branding";
import { resetCompanyBrandingCache } from "@/features/documents/hooks/useCompanyBranding";
import {
  fetchAttendanceSettings,
  fetchCompanySettings,
  fetchEmployeeSettings,
  fetchLeaveSettings,
  fetchMyProfile,
  syncOnboardingCompanyToSettings,
  updateCompanySettings,
} from "../api";
import { CompanySection } from "../components/sections/CompanySection";

const ADMIN_USER = {
  id: "usr-1",
  email: "owner@acme.test",
  fullName: "Rubel Thakur",
  phone: "8580625019",
  role: "hr_admin" as const,
  companyId: "co-1",
  company_name: "Acme Medical Pvt Ltd",
  emailVerified: true,
  onboardingComplete: true,
  createdAt: "2026-01-01T00:00:00Z",
};

describe("Onboarding → Settings Payload Alignment & Hydration", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    clearAllLocalBrandingOverrides();
    resetCompanyBrandingCache();
    aurix.set({ user: ADMIN_USER, company: null, isRestoring: false });
    notifyCompanyBrandingChanged();
    vi.spyOn(baseUrlModule, "getApiBaseUrl").mockReturnValue("http://127.0.0.1:8000/api/v1");
  });

  afterEach(() => {
    cleanup();
  });

  it("hydrates Company Settings from onboarding data when /settings/company is partial or omits fields", async () => {
    vi.spyOn(apiInstance, "get").mockImplementation(async (url: string) => {
      if (url.includes("/settings/company")) {
        return {
          data: {
            data: {
              id: "co-1",
              name: "Acme Medical Pvt Ltd",
              currency: "INR (₹) - Indian Rupee",
            },
          },
        } as never;
      }
      if (url.includes("/onboarding/progress")) {
        return {
          data: {
            data: {
              company_profile: {
                company_name: "Acme Medical Pvt Ltd",
                company_logo: "/uploads/onboarding/logo.png",
                company_stamp: "/uploads/onboarding/stamp.png",
                company_email: "contact@acme.test",
                company_phone: "+91 9876543210",
                website: "https://acme.test",
                address: "42 Health Park",
                city: "Bengaluru",
                state: "Karnataka",
                country: "India",
                postal_code: "560001",
                timezone: "Asia/Kolkata (IST - UTC+05:30)",
              },
              hr_settings: {
                financial_year: "2026-2027",
              },
            },
          },
        } as never;
      }
      return { data: { data: {} } } as never;
    });

    const settings = await fetchCompanySettings();

    expect(settings).toMatchObject({
      name: "Acme Medical Pvt Ltd",
      logoUrl: "http://127.0.0.1:8000/uploads/onboarding/logo.png",
      stampUrl: "http://127.0.0.1:8000/uploads/onboarding/stamp.png",
      contactEmail: "contact@acme.test",
      contactPhone: "+91 9876543210",
      website: "https://acme.test",
      address: "42 Health Park",
      city: "Bengaluru",
      state: "Karnataka",
      country: "India",
      postalCode: "560001",
      timezone: "Asia/Kolkata",
      currency: "INR",
      financialYearStart: "April",
      financialYearEnd: "March",
    });
  });

  it("populates CompanySection inputs from fetched onboarding + settings data and allows saving address, postal code, and FY without fake errors", async () => {
    vi.spyOn(apiInstance, "get").mockImplementation(async (url: string) => {
      if (url.includes("/settings/company")) {
        return {
          data: {
            data: {
              id: "co-1",
              name: "Acme Medical Pvt Ltd",
              email: "ops@acme.test",
              phone: "9876543210",
              website: "https://acme.test",
              address: "Suite 10, MG Road",
              city: "Bengaluru",
              state: "Karnataka",
              country: "India",
              postal_code: "560001",
              timezone: "Asia/Kolkata",
              currency: "INR",
              fiscal_year_start: "April",
              fiscal_year_end: "March",
              logo_url: "/uploads/logos/acme.png",
              stamp_url: "/uploads/onboarding/stamp.png",
            },
          },
        } as never;
      }
      return { data: { data: {} } } as never;
    });

    const putSpy = vi.spyOn(apiInstance, "put").mockImplementation(async (_url, payload) => ({
      data: {
        data: {
          id: "co-1",
          ...(payload as Record<string, unknown>),
          logo_url: "/uploads/logos/acme.png",
          stamp_url: "/uploads/onboarding/stamp.png",
        },
      },
    }) as never);

    render(<CompanySection canEdit={true} />);

    await waitFor(() => {
      expect(screen.getByDisplayValue("Acme Medical Pvt Ltd")).toBeInTheDocument();
      expect(screen.getByDisplayValue("Suite 10, MG Road")).toBeInTheDocument();
      expect(screen.getByDisplayValue("560001")).toBeInTheDocument();
      expect(screen.getByAltText("Company Logo")).toHaveAttribute(
        "src",
        "http://127.0.0.1:8000/uploads/logos/acme.png",
      );
      expect(screen.getByAltText("Company Stamp")).toHaveAttribute(
        "src",
        "http://127.0.0.1:8000/uploads/onboarding/stamp.png",
      );
    });

    const addressInput = screen.getByDisplayValue("Suite 10, MG Road");
    fireEvent.change(addressInput, { target: { value: "Suite 99, Residency Road" } });

    const postalInput = screen.getByDisplayValue("560001");
    fireEvent.change(postalInput, { target: { value: "560025" } });

    const saveBtn = screen.getByRole("button", { name: /Save Company Settings/i });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(putSpy).toHaveBeenCalledWith(
        "/api/v1/settings/company",
        expect.objectContaining({
          name: "Acme Medical Pvt Ltd",
          address: "Suite 99, Residency Road",
          postal_code: "560025",
          currency: "INR",
          fiscal_year_start: "April",
          fiscal_year_end: "March",
        }),
      );
    });

    expect(aurix.get().company?.logoUrl).toBe("http://127.0.0.1:8000/uploads/logos/acme.png");
    expect(aurix.get().company?.stampUrl).toBe(
      "http://127.0.0.1:8000/uploads/onboarding/stamp.png",
    );
  });

  it("retries PUT /settings/company without forbidden extra fields if backend uses extra='forbid'", async () => {
    const putSpy = vi
      .spyOn(apiInstance, "put")
      .mockRejectedValueOnce({
        response: {
          status: 422,
          data: {
            errors: [{ field: "postal_code" }, { field: "fiscal_year_start" }],
          },
        },
      })
      .mockResolvedValueOnce({
        data: {
          data: {
            id: "co-1",
            name: "Acme Medical Pvt Ltd",
            address: "Floor 2",
          },
        },
      } as never);

    const saved = await updateCompanySettings({
      name: "Acme Medical Pvt Ltd",
      logoUrl: "/uploads/logos/acme.png",
      stampUrl: "/uploads/onboarding/stamp.png",
      address: "Floor 2",
      city: "Delhi",
      state: "Delhi",
      country: "India",
      postalCode: "110001",
      contactEmail: "hr@acme.test",
      contactPhone: "9876543210",
      website: "https://acme.test",
      timezone: "Asia/Kolkata",
      currency: "INR (₹) - Indian Rupee",
      financialYearStart: "April",
      financialYearEnd: "March",
    });

    expect(putSpy).toHaveBeenCalledTimes(2);
    expect(putSpy.mock.calls[1][1]).not.toHaveProperty("postal_code");
    expect(putSpy.mock.calls[1][1]).not.toHaveProperty("fiscal_year_start");
    expect(saved.logoUrl).toBe("http://127.0.0.1:8000/uploads/logos/acme.png");
    expect(saved.stampUrl).toBe("http://127.0.0.1:8000/uploads/onboarding/stamp.png");
  });

  it("syncs onboarding company fields and optional assets into settings non-fatally", async () => {
    const putSpy = vi.spyOn(apiInstance, "put").mockResolvedValue({ data: {} } as never);
    const postSpy = vi.spyOn(apiInstance, "post").mockResolvedValue({
      data: { data: { logo_url: "/uploads/logos/onb.png" } },
    } as never);

    const logoFile = new File(["img"], "logo.png", { type: "image/png" });
    const synced = await syncOnboardingCompanyToSettings(
      {
        name: "Acme Medical Pvt Ltd",
        contactEmail: "hello@acme.test",
        contactPhone: "9876543210",
        website: "https://acme.test",
        address: "MG Road",
        city: "Bengaluru",
        state: "Karnataka",
        country: "India",
        timezone: "Asia/Kolkata",
        currency: "INR",
      },
      { logoFile },
    );

    expect(putSpy).toHaveBeenCalledWith(
      "/api/v1/settings/company",
      expect.objectContaining({
        email: "hello@acme.test",
        phone: "9876543210",
        address: "MG Road",
        currency: "INR",
      }),
    );
    expect(postSpy).toHaveBeenCalled();
    expect(synced.logoUrl).toBe("http://127.0.0.1:8000/uploads/logos/onb.png");
  });

  it("aligns snake_case & camelCase contracts across Profile, Employee, Attendance, and Leave settings", async () => {
    vi.spyOn(apiInstance, "get").mockImplementation(async (url: string) => {
      if (url.includes("/settings/profile")) {
        return {
          data: {
            data: {
              first_name: "Rubel",
              last_name: "Thakur",
              email: "owner@acme.test",
              mobile_number: "8580625019",
              designation: "Company Owner",
              avatar_url: "/uploads/avatars/rubel.png",
            },
          },
        } as never;
      }
      if (url.includes("/settings/employees")) {
        return {
          data: {
            data: {
              employee_id_prefix: "ACME",
              employee_id_format: "ACME-{sequence:05d}",
              probation_period_days: 60,
              notice_period_days: 45,
              employment_types: ["Full-Time", "Consultant"],
            },
          },
        } as never;
      }
      if (url.includes("/attendance/settings")) {
        return {
          data: {
            data: {
              attendance_method: "face_biometric",
              face_verification_enabled: true,
              face_confidence_threshold: 92,
              work_start_time: "09:00",
              work_end_time: "18:00",
              grace_period_minutes: 10,
            },
          },
        } as never;
      }
      if (url.includes("/settings/leaves")) {
        return {
          data: {
            data: {
              approval_workflow: "HR_ONLY",
              negative_balance_allowed: true,
              leave_types: [],
            },
          },
        } as never;
      }
      if (url.includes("/onboarding/leave-policies")) {
        return {
          data: {
            data: [
              {
                id: "lp-1",
                name: "Annual Leave",
                annual_entitlement: 18,
                carry_forward: true,
                max_carry_forward_days: 10,
              },
            ],
          },
        } as never;
      }
      return { data: { data: {} } } as never;
    });

    const profile = await fetchMyProfile();
    expect(profile).toMatchObject({
      name: "Rubel Thakur",
      phone: "8580625019",
      designation: "Company Owner",
      avatarUrl: "http://127.0.0.1:8000/uploads/avatars/rubel.png",
    });

    const emp = await fetchEmployeeSettings();
    expect(emp).toMatchObject({
      idPrefix: "ACME",
      idNumberLength: 5,
      probationDays: 60,
      noticePeriodDays: 45,
      employmentTypes: ["Full-Time", "Consultant"],
    });

    const att = await fetchAttendanceSettings();
    expect(att).toMatchObject({
      attendanceMethod: "face_biometric",
      faceVerificationEnabled: true,
      faceConfidenceThreshold: 92,
      workStartTime: "09:00",
      workEndTime: "18:00",
      gracePeriodMinutes: 10,
    });

    const leaves = await fetchLeaveSettings();
    expect(leaves.approvalWorkflow).toBe("hr_only");
    expect(leaves.allowNegativeBalance).toBe(true);
    expect(leaves.leaveTypes).toHaveLength(1);
    expect(leaves.leaveTypes[0]).toMatchObject({
      id: "lp-1",
      name: "Annual Leave",
      annualQuota: 18,
      carryForwardAllowed: true,
      maxCarryForwardDays: 10,
    });
  });
});
