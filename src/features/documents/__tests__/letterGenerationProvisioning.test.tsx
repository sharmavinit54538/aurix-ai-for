import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import axios, { type AxiosResponse } from "axios";
import { toast } from "sonner";
import apiInstance from "@/api/apiInstance";
import * as baseUrlModule from "@/api/baseUrl";
import { aurix } from "@/lib/aurix-store";
import { clearAllLocalBrandingOverrides } from "@/lib/company-branding";
import { resetCompanyBrandingCache } from "../hooks/useCompanyBranding";
import { documentsApi } from "../api/documentsApi";
import { HrLettersSection } from "../components/sections/HrLettersSection";
import { LETTER_TYPES, buildLetterTemplateContent } from "../lib/letterTemplates";

const BASE_USER = {
  id: "usr-admin-1",
  email: "admin@acme.test",
  fullName: "Rubel Thakur",
  phone: "9876543210",
  role: "hr_admin" as const,
  companyId: "comp-1",
  company_name: "Acme Corp",
  emailVerified: true,
  onboardingComplete: true,
  createdAt: "2026-01-01T00:00:00Z",
};

function okResponse<T>(data: T): AxiosResponse<T> {
  return {
    data,
    status: 200,
    statusText: "OK",
    headers: {},
    config: {} as AxiosResponse["config"],
  };
}

function mockActiveEmployee() {
  vi.spyOn(documentsApi, "getEmployees").mockResolvedValue([
    {
      id: "emp-1",
      fullName: "Asha Sharma",
      employeeId: "EMP-101",
      email: "asha@acme.test",
      phone: "9999999999",
      designation: "Software Engineer",
      department: "Engineering",
      joiningDate: "2026-01-10",
      ctc: "1200000",
    },
  ]);
  vi.spyOn(documentsApi, "getEmployeeDetails").mockResolvedValue({
    id: "emp-1",
    fullName: "Asha Sharma",
    employeeId: "EMP-101",
    email: "asha@acme.test",
    phone: "9999999999",
    designation: "Software Engineer",
    department: "Engineering",
    joiningDate: "2026-01-10",
    ctc: "1200000",
  });
}

describe("HR Letter Generation with Empty Backend Templates", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
    clearAllLocalBrandingOverrides();
    resetCompanyBrandingCache();
    aurix.set({ user: BASE_USER, company: { id: "comp-1", name: "Acme Corp" }, isRestoring: false });
    vi.spyOn(baseUrlModule, "getApiBaseUrl").mockReturnValue("http://127.0.0.1:8000");
  });

  afterEach(() => {
    cleanup();
  });

  it("auto-provisions the missing template via POST /document-templates when GET /document-templates returns [] and generates the letter", async () => {
    mockActiveEmployee();
    const successSpy = vi.spyOn(toast, "success").mockImplementation(() => "");
    const errorSpy = vi.spyOn(toast, "error").mockImplementation(() => "");

    vi.spyOn(apiInstance, "get").mockImplementation(async (url: string) => {
      if (url === "/document-templates") {
        return okResponse({
          success: true,
          message: "Document templates retrieved.",
          data: [],
          errors: null,
          meta: null,
        });
      }
      return okResponse({ data: {} });
    });

    const postSpy = vi.spyOn(apiInstance, "post").mockImplementation(
      async (url: string, body?: unknown) => {
        const payload = (body ?? {}) as Record<string, unknown>;
        if (url === "/document-templates") {
          return okResponse({
            success: true,
            data: {
              id: "11111111-1111-1111-1111-111111111111",
              title: payload.title,
              category: payload.category,
              code: payload.code,
              content: payload.content,
              is_active: true,
              is_default: true,
            },
          });
        }
        if (url === "/hr-ops/documents/generate") {
          return okResponse({
            success: true,
            data: {
              id: "gen-doc-1",
              content: "Generated Offer Letter for Asha Sharma",
              file_url: "/uploads/documents/offer_asha.pdf",
              company_name: "Acme Corp",
            },
          });
        }
        throw new Error(`Unexpected POST ${url}`);
      },
    );

    render(<HrLettersSection />);

    const generateBtn = await screen.findByRole("button", { name: /Generate Offer Letter/i });
    const dateInput = document.querySelector('input[type="date"]') as HTMLInputElement;
    expect(dateInput).not.toBeNull();
    fireEvent.change(dateInput, { target: { value: "2026-02-01" } });

    fireEvent.click(generateBtn);

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith(
        "/document-templates",
        expect.objectContaining({
          title: "Offer Letter",
          category: "JOINING & EMPLOYMENT",
          code: "HR-001",
          is_active: true,
          is_default: true,
        }),
      );
      expect(postSpy).toHaveBeenCalledWith(
        "/hr-ops/documents/generate",
        expect.objectContaining({
          template_id: "11111111-1111-1111-1111-111111111111",
          employee_id: "emp-1",
        }),
      );
      expect(successSpy).toHaveBeenCalledWith("Offer Letter generated successfully!");
    });
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("retries with a unique code on 409 conflict when provisioning a template and still completes generation", async () => {
    mockActiveEmployee();
    const successSpy = vi.spyOn(toast, "success").mockImplementation(() => "");

    vi.spyOn(apiInstance, "get").mockImplementation(async (url: string) => {
      if (url === "/document-templates") {
        return okResponse({ success: true, data: [] });
      }
      return okResponse({ data: {} });
    });

    let createAttempts = 0;
    const postSpy = vi.spyOn(apiInstance, "post").mockImplementation(
      async (url: string, body?: unknown) => {
        const payload = (body ?? {}) as Record<string, unknown>;
        if (url === "/document-templates") {
          createAttempts += 1;
          if (createAttempts === 1) {
            throw { response: { status: 409, data: { detail: "Template code already exists" } } };
          }
          return okResponse({
            success: true,
            data: {
              id: "22222222-2222-2222-2222-222222222222",
              title: payload.title,
              code: payload.code,
              is_active: true,
            },
          });
        }
        if (url === "/hr-ops/documents/generate") {
          return okResponse({
            success: true,
            data: {
              id: "gen-doc-2",
              content: "Generated Offer Letter body",
            },
          });
        }
        throw new Error(`Unexpected POST ${url}`);
      },
    );

    render(<HrLettersSection />);

    const generateBtn = await screen.findByRole("button", { name: /Generate Offer Letter/i });
    const dateInput = document.querySelector('input[type="date"]') as HTMLInputElement;
    fireEvent.change(dateInput, { target: { value: "2026-02-01" } });

    fireEvent.click(generateBtn);

    await waitFor(() => {
      expect(createAttempts).toBe(2);
      expect(postSpy).toHaveBeenCalledWith(
        "/hr-ops/documents/generate",
        expect.objectContaining({
          template_id: "22222222-2222-2222-2222-222222222222",
        }),
      );
      expect(successSpy).toHaveBeenCalledWith("Offer Letter generated successfully!");
    });
  });

  it("shows administrator configuration toast when POST /document-templates returns 403", async () => {
    mockActiveEmployee();
    const errorSpy = vi.spyOn(toast, "error").mockImplementation(() => "");

    vi.spyOn(apiInstance, "get").mockImplementation(async (url: string) => {
      if (url === "/document-templates") {
        return okResponse({ success: true, data: [] });
      }
      return okResponse({ data: {} });
    });
    vi.spyOn(apiInstance, "post").mockRejectedValue({
      response: { status: 403, data: { detail: "Forbidden" } },
    });

    render(<HrLettersSection />);

    const generateBtn = await screen.findByRole("button", { name: /Generate Offer Letter/i });
    const dateInput = document.querySelector('input[type="date"]') as HTMLInputElement;
    fireEvent.change(dateInput, { target: { value: "2026-02-01" } });

    fireEvent.click(generateBtn);

    await waitFor(() => {
      expect(errorSpy).toHaveBeenCalledWith(
        "Offer Letter is not configured for this organization. Ask an administrator to add its document template.",
      );
    });
  });

  it("falls back to POST /document-templates/{id}/generate if /hr-ops/documents/generate returns 404", async () => {
    vi.spyOn(apiInstance, "post").mockImplementation(async (url: string) => {
      if (url === "/hr-ops/documents/generate") {
        throw { response: { status: 404 } };
      }
      if (url === "/document-templates/tpl-uuid-1/generate") {
        return okResponse({
          success: true,
          data: {
            id: "gen-fallback-1",
            content: "Fallback template generated",
          },
        });
      }
      throw new Error(`Unexpected POST ${url}`);
    });

    const result = await documentsApi.generateDocument({
      template_id: "tpl-uuid-1",
      employee_id: "emp-1",
      employee_name: "Asha Sharma",
      parameters: { employee_name: "Asha Sharma" },
    });

    expect(result.id).toBe("gen-fallback-1");
    expect(result.content).toBe("Fallback template generated");
  });

  it("builds reusable parameterized template bodies for all 44 letter types", () => {
    for (const letterType of LETTER_TYPES) {
      const content = buildLetterTemplateContent(letterType);
      expect(content.trim().length).toBeGreaterThan(20);
      expect(content).toContain("{{employee_name}}");
    }
  });

  it("downloads generated /uploads/ PDFs without mangling URL via /api/v1 prefix", async () => {
    mockActiveEmployee();
    vi.spyOn(toast, "success").mockImplementation(() => "");

    vi.spyOn(apiInstance, "get").mockImplementation(async (url: string) => {
      if (url === "/document-templates") {
        return okResponse({
          success: true,
          data: [
            {
              id: "33333333-3333-3333-3333-333333333333",
              title: "Offer Letter",
              code: "HR-001",
              is_active: true,
            },
          ],
        });
      }
      return okResponse({ data: {} });
    });

    vi.spyOn(apiInstance, "post").mockResolvedValue(
      okResponse({
        success: true,
        data: {
          id: "gen-doc-pdf",
          content: "Offer Letter PDF ready",
          file_url: "/uploads/documents/offer_asha.pdf",
        },
      }),
    );

    const pdfBlob = new Blob(["%PDF-1.4 mock"], { type: "application/pdf" });
    const axiosGetSpy = vi.spyOn(axios, "get").mockResolvedValue(okResponse(pdfBlob));
    const createObjectUrlSpy = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:mock-pdf");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});

    render(<HrLettersSection />);

    const generateBtn = await screen.findByRole("button", { name: /Generate Offer Letter/i });
    const dateInput = document.querySelector('input[type="date"]') as HTMLInputElement;
    fireEvent.change(dateInput, { target: { value: "2026-02-01" } });

    fireEvent.click(generateBtn);

    await waitFor(() => {
      expect(screen.getByText(/Offer Letter PDF ready/)).toBeInTheDocument();
    });

    const downloadBtn = screen.getByRole("button", { name: /^Download$/i });
    fireEvent.click(downloadBtn);

    await waitFor(() => {
      expect(axiosGetSpy).toHaveBeenCalledWith(
        "http://127.0.0.1:8000/uploads/documents/offer_asha.pdf",
        expect.objectContaining({
          responseType: "blob",
          withCredentials: true,
        }),
      );
      expect(createObjectUrlSpy).toHaveBeenCalled();
    });
  });
});
