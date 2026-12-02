import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import axios from "axios";
import * as baseUrlModule from "@/api/baseUrl";
import { aurix } from "@/lib/aurix-store";
import {
  clearAllLocalBrandingOverrides,
  notifyCompanyBrandingChanged,
  resolveAssetUrl,
  syncCompanyBrandingToStore,
} from "@/lib/company-branding";
import {
  resetCompanyBrandingCache,
  useCompanyBranding,
} from "../hooks/useCompanyBranding";
import apiInstance from "@/api/apiInstance";
import {
  fetchCompanySettings,
  updateCompanySettings,
  uploadCompanyLogo,
  uploadCompanyStamp,
} from "@/features/settings/api";
import { CompanySection } from "@/features/settings/components/sections/CompanySection";
import { LetterPreview } from "../components/letters/LetterPreview";
import { CompanyStampAndSignature } from "../components/letters/CompanyStampAndSignature";
import { CompanyLogoImage } from "../components/letters/CompanyLogoImage";
import { OfferLetterPreview } from "../components/letters/OfferLetterPreview";
import { RelievingLetterPreview } from "../components/letters/RelievingLetterPreview";
import { NDAPreview } from "../components/letters/NDAPreview";
import { HandbookAcknowledgmentPreview } from "../components/letters/HandbookAcknowledgmentPreview";
import { IdCardPreview } from "../components/idCard/IdCardPreview";
import { DocumentGeneratorDialog } from "../components/DocumentGeneratorDialog";
import type { EmployeeIdCardData } from "../lib/types";

function BrandingProbe() {
  const branding = useCompanyBranding();
  return (
    <div>
      <span data-testid="company-name">{branding.companyName}</span>
      <span data-testid="logo-url">{branding.logoUrl ?? ""}</span>
      <span data-testid="stamp-url">{branding.stampUrl ?? ""}</span>
      <span data-testid="has-stamp">{String(branding.hasCustomStamp)}</span>
    </div>
  );
}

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

describe("Company Logo & Stamp Branding End-to-End", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    clearAllLocalBrandingOverrides();
    resetCompanyBrandingCache();
    aurix.set({ user: null, company: null, isRestoring: false });
    notifyCompanyBrandingChanged();
    vi.spyOn(baseUrlModule, "getApiBaseUrl").mockReturnValue("http://127.0.0.1:8000/api/v1");
    vi.spyOn(apiInstance, "get").mockImplementation(async (url: string) => {
      console.error("UNMOCKED_API_GET:", url, new Error().stack);
      return { data: {} } as any;
    });
  });

  afterEach(() => {
    cleanup();
  });

  describe("resolveAssetUrl", () => {
    it("resolves backend-relative /uploads paths against API origin without /api/v1 prefix", () => {
      expect(resolveAssetUrl("/uploads/onboarding/logo.png")).toBe(
        "http://127.0.0.1:8000/uploads/onboarding/logo.png",
      );
      expect(resolveAssetUrl("uploads/logos/stamp.png")).toBe(
        "http://127.0.0.1:8000/uploads/logos/stamp.png",
      );
      expect(resolveAssetUrl("uploads\\logos\\win_stamp.png")).toBe(
        "http://127.0.0.1:8000/uploads/logos/win_stamp.png",
      );
    });

    it("uses current origin rather than hardcoded production host when API base URL is empty", () => {
      vi.spyOn(baseUrlModule, "getApiBaseUrl").mockReturnValue("");
      const expectedOrigin = window.location.origin;
      expect(resolveAssetUrl("/uploads/onboarding/logo.png")).toBe(
        `${expectedOrigin}/uploads/onboarding/logo.png`,
      );
    });

    it("preserves data and blob URLs and converts raw base64 payloads cleanly while rejecting sentinels", () => {
      expect(resolveAssetUrl("data:image/png;base64,AAAA")).toBe("data:image/png;base64,AAAA");
      expect(resolveAssetUrl("blob:http://localhost:3000/123")).toBe(
        "blob:http://localhost:3000/123",
      );
      expect(resolveAssetUrl("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJ")).toBe(
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJ",
      );
      expect(resolveAssetUrl("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgMCAgMDAw")).toBe(
        "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgMCAgMDAw",
      );
      expect(resolveAssetUrl("<svg xmlns='http://www.w3.org/2000/svg'></svg>")).toContain(
        "data:image/svg+xml;charset=utf-8,",
      );
      expect(resolveAssetUrl("null")).toBeNull();
      expect(resolveAssetUrl("undefined")).toBeNull();
      expect(resolveAssetUrl("logo.png")).toBeNull();
      expect(resolveAssetUrl("https://via.placeholder.com/150")).toBeNull();
      expect(resolveAssetUrl("https://example.com/logo.png")).toBeNull();
    });

    it("recovers logo and stamp from /onboarding/progress when /onboarding/organization omits them", async () => {
      aurix.set({
        user: BASE_USER,
        company: { id: "comp-1", name: "Acme Corp" },
      });

      vi.spyOn(apiInstance, "get").mockImplementation(async (url: string) => {
        if (url.includes("/onboarding/organization")) {
          return { data: { data: { company_name: "Acme Corp" } } } as any;
        }
        if (url.includes("/onboarding/progress")) {
          return {
            data: {
              data: {
                company_profile: {
                  company_name: "Acme Corp",
                  company_logo: "/uploads/onboarding/progress_logo.png",
                  company_stamp: "/uploads/onboarding/progress_stamp.png",
                },
              },
            },
          } as any;
        }
        return { data: {} } as any;
      });

      render(<BrandingProbe />);

      await waitFor(() => {
        expect(screen.getByTestId("logo-url")).toHaveTextContent(
          "http://127.0.0.1:8000/uploads/onboarding/progress_logo.png",
        );
        expect(screen.getByTestId("stamp-url")).toHaveTextContent(
          "http://127.0.0.1:8000/uploads/onboarding/progress_stamp.png",
        );
      });
    });
  });

  describe("useCompanyBranding API synchronization", () => {
    it("hydrates logo and stamp from onboarding/organization after reload when store has no branding", async () => {
      aurix.set({
        user: BASE_USER,
        company: { id: "comp-1", name: "Acme Corp" },
      });

      const getSpy = vi.spyOn(apiInstance, "get").mockImplementation(async (url: string) => {
        if (url.includes("/onboarding/organization")) {
          return {
            data: {
              success: true,
              data: {
                company_name: "Acme Corp",
                company_logo_url: "/uploads/onboarding/acme_logo.png",
                company_stamp: "/uploads/onboarding/acme_stamp.png",
              },
            },
          } as any;
        }
        return { data: { success: true, data: {} } } as any;
      });

      render(<BrandingProbe />);

      await waitFor(() => {
        expect(screen.getByTestId("logo-url")).toHaveTextContent(
          "http://127.0.0.1:8000/uploads/onboarding/acme_logo.png",
        );
        expect(screen.getByTestId("stamp-url")).toHaveTextContent(
          "http://127.0.0.1:8000/uploads/onboarding/acme_stamp.png",
        );
        expect(screen.getByTestId("has-stamp")).toHaveTextContent("true");
      });

      expect(getSpy).toHaveBeenCalled();
    });

    it("falls back to /onboarding/company and merges non-empty settings overrides", async () => {
      aurix.set({
        user: BASE_USER,
        company: {
          id: "comp-1",
          name: "Acme Corp",
          logoDataUrl: "data:image/png;base64,OLDLOGO",
          stampDataUrl: "data:image/png;base64,OLDSTAMP",
        },
      });

      vi.spyOn(apiInstance, "get").mockImplementation(async (url: string) => {
        if (url.includes("/onboarding/organization")) {
          throw new Error("Not found");
        }
        if (url.includes("/onboarding/company")) {
          return {
            data: {
              company_name: "Acme Corp",
              logo_url: "/uploads/onboarding/onb_logo.png",
              company_stamp_url: "/uploads/onboarding/onb_stamp.png",
            },
          } as any;
        }
        if (url.includes("/settings/company")) {
          return {
            data: {
              name: "Acme Holdings Ltd",
              logo_url: "/uploads/logos/settings_logo.png",
              stamp_url: "",
            },
          } as any;
        }
        return { data: {} } as any;
      });

      render(<BrandingProbe />);

      await waitFor(() => {
        expect(screen.getByTestId("company-name")).toHaveTextContent("Acme Holdings Ltd");
        // Settings logo overrides stale store/onboarding logo
        expect(screen.getByTestId("logo-url")).toHaveTextContent(
          "http://127.0.0.1:8000/uploads/logos/settings_logo.png",
        );
        // Onboarding stamp is retained when settings stamp_url is empty
        expect(screen.getByTestId("stamp-url")).toHaveTextContent(
          "http://127.0.0.1:8000/uploads/onboarding/onb_stamp.png",
        );
      });
    });

    it("preserves logo and stamp in aurix store during updateCompanySettings and reflects logo upload immediately", async () => {
      aurix.set({
        user: BASE_USER,
        company: {
          id: "comp-1",
          name: "Acme Corp",
          logoUrl: "http://127.0.0.1:8000/uploads/onboarding/logo.png",
          logoDataUrl: "http://127.0.0.1:8000/uploads/onboarding/logo.png",
          stampUrl: "http://127.0.0.1:8000/uploads/onboarding/stamp.png",
          stampDataUrl: "http://127.0.0.1:8000/uploads/onboarding/stamp.png",
        },
      });

      vi.spyOn(apiInstance, "get").mockResolvedValue({ data: {} } as any);
      vi.spyOn(apiInstance, "put").mockResolvedValue({
        data: {
          data: {
            id: "comp-1",
            name: "Acme Corp Renamed",
            email: "hr@acme.test",
          },
        },
      } as any);

      await updateCompanySettings({
        name: "Acme Corp Renamed",
        logoUrl: "http://127.0.0.1:8000/uploads/onboarding/logo.png",
        stampUrl: "http://127.0.0.1:8000/uploads/onboarding/stamp.png",
        address: "100 Main St",
        city: "Bengaluru",
        state: "Karnataka",
        country: "India",
        postalCode: "560001",
        contactEmail: "hr@acme.test",
        contactPhone: "9999999999",
        website: "",
        timezone: "Asia/Kolkata",
        currency: "INR",
        financialYearStart: "April",
        financialYearEnd: "March",
      });

      expect(aurix.get().company?.name).toBe("Acme Corp Renamed");
      expect(aurix.get().company?.logoUrl).toBe(
        "http://127.0.0.1:8000/uploads/onboarding/logo.png",
      );
      expect(aurix.get().company?.stampUrl).toBe(
        "http://127.0.0.1:8000/uploads/onboarding/stamp.png",
      );

      vi.spyOn(apiInstance, "post").mockResolvedValue({
        data: {
          data: {
            logo_url: "/uploads/logos/new_logo.png",
          },
        },
      } as any);

      const file = new File(["logo"], "new_logo.png", { type: "image/png" });
      const uploadRes = await uploadCompanyLogo(file);
      expect(uploadRes.logoUrl).toBe("http://127.0.0.1:8000/uploads/logos/new_logo.png");
      expect(aurix.get().company?.logoUrl).toBe(
        "http://127.0.0.1:8000/uploads/logos/new_logo.png",
      );
    });

    it("resolves /uploads paths inside fetchCompanySettings and uploadCompanyStamp", async () => {
      aurix.set({
        user: BASE_USER,
        company: { id: "comp-1", name: "Acme Corp" },
      });

      vi.spyOn(apiInstance, "get").mockImplementation(async (url: string) => {
        if (url === "/api/v1/settings/company") {
          return {
            data: {
              data: {
                name: "Acme Corp",
                company_logo_url: "/uploads/onboarding/co_logo.png",
                company_stamp_url: "/uploads/onboarding/co_stamp.png",
              },
            },
          } as any;
        }
        return { data: {} } as any;
      });

      const settings = await fetchCompanySettings();
      expect(settings.logoUrl).toBe("http://127.0.0.1:8000/uploads/onboarding/co_logo.png");
      expect(settings.stampUrl).toBe("http://127.0.0.1:8000/uploads/onboarding/co_stamp.png");

      vi.spyOn(apiInstance, "post").mockResolvedValueOnce({
        data: {
          data: {
            stamp_url: "/uploads/logos/co_stamp_v2.png",
          },
        },
      } as any);

      const stampRes = await uploadCompanyStamp(
        new File(["stamp"], "stamp_v2.png", { type: "image/png" }),
      );
      expect(stampRes.stampUrl).toBe("http://127.0.0.1:8000/uploads/logos/co_stamp_v2.png");
      expect(aurix.get().company?.stampUrl).toBe(
        "http://127.0.0.1:8000/uploads/logos/co_stamp_v2.png",
      );
    });
  });

  describe("CompanySection local stamp upload fallback", () => {
    it("does not show an unsaved stamp if the backend upload returns 404", async () => {
      aurix.set({
        user: BASE_USER,
        company: { id: "comp-1", name: "Acme Corp" },
      });

      vi.spyOn(apiInstance, "get").mockResolvedValue({
        data: { data: { name: "Acme Corp" } },
      } as any);
      const postSpy = vi.spyOn(apiInstance, "post").mockRejectedValue({
        response: { status: 404 },
      });

      const originalFileReader = globalThis.FileReader;
      class MockFileReader {
        result: string | ArrayBuffer | null = null;
        onload: (() => void) | null = null;
        readAsDataURL() {
          this.result = "data:image/png;base64,LOCALSTAMP";
          this.onload?.();
        }
      }
      globalThis.FileReader = MockFileReader as unknown as typeof FileReader;

      try {
        render(
          <>
            <CompanySection canEdit={true} />
            <BrandingProbe />
          </>,
        );

        await waitFor(() => {
          expect(screen.getByText("Upload Stamp")).toBeInTheDocument();
        });

        const fileInputs = document.querySelectorAll('input[type="file"]');
        const stampInput = fileInputs[1] as HTMLInputElement;
        expect(stampInput).toBeTruthy();

        const stampFile = new File(["stamp"], "seal.png", { type: "image/png" });
        fireEvent.change(stampInput, { target: { files: [stampFile] } });

        await waitFor(() => {
          expect(postSpy).toHaveBeenCalled();
          expect(screen.getByTestId("stamp-url")).toBeEmptyDOMElement();
          expect(screen.queryByAltText("Company Stamp")).not.toBeInTheDocument();
        });
      } finally {
        globalThis.FileReader = originalFileReader;
      }
    });
  });

  describe("Document preview components bind logo and stamp with graceful fallback", () => {
    it("prints only the selected A4 letter sheet", () => {
      vi.spyOn(apiInstance, "get").mockResolvedValue({ data: {} } as any);
      const onPrint = vi.fn();
      render(<LetterPreview title="Offer Letter" category="Employment" content="Hello" recipientName="Asha" onDownload={vi.fn()} onPrint={onPrint} />);
      fireEvent.click(screen.getByRole("button", { name: "Print" }));
      expect(onPrint).toHaveBeenCalledOnce();
      expect(document.querySelector(".letter-print-sheet")).toHaveClass("letter-print-target");
    });
    it("loads a protected logo with an authenticated blob request before rendering", async () => {
      vi.spyOn(apiInstance, "get").mockResolvedValue({ data: {} } as any);
      vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:http://localhost:3000/brand-logo");
      vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
      const imageRequest = vi.spyOn(axios, "get").mockResolvedValue({
        data: new Blob(["png-bytes"], { type: "image/png" }),
      } as any);
      render(<CompanyLogoImage src="/api/v1/files/company-branding/logo" alt="Company Logo" />);
      await waitFor(() => expect(screen.getByAltText("Company Logo")).toHaveAttribute("src", "blob:http://localhost:3000/brand-logo"));
      expect(imageRequest).toHaveBeenCalledWith(
        "http://127.0.0.1:8000/api/v1/files/company-branding/logo",
        expect.objectContaining({ responseType: "blob", withCredentials: true }),
      );
    });
    it("renders logo and stamp in LetterPreview from backend org even when store company is empty", async () => {
      aurix.set({ user: BASE_USER, company: null });

      vi.spyOn(apiInstance, "get").mockImplementation(async (url: string) => {
        if (url.includes("/onboarding/organization")) {
          return {
            data: {
              company_name: "Nova Health",
              company_logo: "/uploads/onboarding/nova_logo.png",
              company_stamp: "/uploads/onboarding/nova_stamp.png",
            },
          } as any;
        }
        return { data: {} } as any;
      });

      render(
        <LetterPreview
          title="Appointment Letter"
          category="JOINING & EMPLOYMENT"
          content="Welcome to Nova Health."
          recipientName="Priya Nair"
          onDownload={vi.fn()}
          onPrint={vi.fn()}
        />,
      );

      await waitFor(() => {
        const logoImg = screen.getByAltText("Nova Health Logo");
        expect(logoImg).toHaveAttribute(
          "src",
          "http://127.0.0.1:8000/uploads/onboarding/nova_logo.png",
        );
        expect(logoImg.className).toContain("object-contain");

        const stampImg = screen.getByAltText("Nova Health Official Stamp");
        expect(stampImg).toHaveAttribute(
          "src",
          "http://127.0.0.1:8000/uploads/onboarding/nova_stamp.png",
        );
        expect(stampImg.className).toContain("object-contain");
      });

      // Triggering image error removes broken <img> elements cleanly
      vi.spyOn(axios, "get").mockRejectedValue(new Error("404 Not Found"));
      fireEvent.error(screen.getByAltText("Nova Health Logo"));
      fireEvent.error(screen.getByAltText("Nova Health Official Stamp"));

      await waitFor(() => {
        expect(screen.queryByAltText("Nova Health Logo")).not.toBeInTheDocument();
        expect(screen.queryByAltText("Nova Health Official Stamp")).not.toBeInTheDocument();
        expect(screen.getByText(/Official seal unavailable/)).toBeInTheDocument();
      });
    });

    it("renders logo and stamp across OfferLetter, RelievingLetter, NDA, Handbook, and IdCard previews", async () => {
      syncCompanyBrandingToStore({
        id: "comp-2",
        name: "Orbital Labs",
        logoUrl: "/uploads/onboarding/orbital_logo.png",
        stampUrl: "/uploads/onboarding/orbital_stamp.png",
      });
      aurix.set({
        user: { ...BASE_USER, companyId: "comp-2", company_name: "Orbital Labs" },
      });

      const idCard: EmployeeIdCardData = {
        id: "card-1",
        employeeId: "emp-1",
        employeeCode: "EMP001",
        employeeName: "Arjun Mehta",
        designation: "Principal Engineer",
        department: "Platform",
        joiningDate: "2026-01-01",
        companyName: "Orbital Labs",
        companyAddress: "Bengaluru, India",
        emergencyContact: "9999999999",
        employeeContact: "8888888888",
        email: "arjun@orbital.test",
        authorizedSignatoryName: "Rubel Thakur",
        qrPayload: "",
        terms: "Non-transferable",
        theme: "navy",
        status: "Active",
        issueDate: "2026-01-01",
        generatedAt: "2026-01-01T00:00:00Z",
        cardVersion: 1,
      };

      render(
        <div>
          <OfferLetterPreview
            company={aurix.get().company}
            employee={{ fullName: "Arjun Mehta" }}
            fields={{ Role: "Principal Engineer", annual_ctc: "2400000" }}
          />
          <RelievingLetterPreview
            company={aurix.get().company}
            employee={{ fullName: "Arjun Mehta" }}
            fields={{ Role: "Principal Engineer" }}
          />
          <NDAPreview
            company={aurix.get().company}
            employee={{ fullName: "Arjun Mehta" }}
            fields={{}}
          />
          <HandbookAcknowledgmentPreview
            company={aurix.get().company}
            employee={{ fullName: "Arjun Mehta" }}
            fields={{}}
          />
          <IdCardPreview card={idCard} />
        </div>,
      );

      const logos = screen.getAllByAltText("Orbital Labs Logo");
      expect(logos).toHaveLength(5);
      for (const img of logos) {
        expect(img).toHaveAttribute(
          "src",
          "http://127.0.0.1:8000/uploads/onboarding/orbital_logo.png",
        );
        expect(img.className).toContain("object-contain");
      }

      const officialStamps = screen.getAllByAltText("Orbital Labs Official Stamp");
      expect(officialStamps).toHaveLength(4);
      const idCardStamp = screen.getByAltText("Orbital Labs Stamp");
      expect(idCardStamp).toHaveAttribute(
        "src",
        "http://127.0.0.1:8000/uploads/onboarding/orbital_stamp.png",
      );

      // Broken ID card stamp & NDA logo retry via axios and hide cleanly when server fails
      vi.spyOn(axios, "get").mockRejectedValue(new Error("404 Not Found"));
      fireEvent.error(idCardStamp);
      fireEvent.error(logos[2]);
      await waitFor(() => {
        expect(screen.queryByAltText("Orbital Labs Stamp")).not.toBeInTheDocument();
        expect(screen.getAllByAltText("Orbital Labs Logo")).toHaveLength(4);
      });
    });

    it("hides broken CompanyStampAndSignature signature and stamp images gracefully", async () => {
      vi.spyOn(axios, "get").mockRejectedValue(new Error("404 Not Found"));
      render(
        <CompanyStampAndSignature
          companyName="Fallback Corp"
          customStampUrl="http://127.0.0.1:8000/uploads/missing_stamp.png"
          customSignatureUrl="http://127.0.0.1:8000/uploads/missing_sig.png"
        />,
      );

      const stampImg = screen.getByAltText("Fallback Corp Official Stamp");
      const sigImg = screen.getByAltText("Authorized Digital Signature");

      fireEvent.error(stampImg);
      fireEvent.error(sigImg);

      await waitFor(() => {
        expect(
          screen.queryByAltText("Fallback Corp Official Stamp"),
        ).not.toBeInTheDocument();
        expect(
          screen.queryByAltText("Authorized Digital Signature"),
        ).not.toBeInTheDocument();
        expect(screen.getByText(/Official seal unavailable/)).toBeInTheDocument();
      });
    });

    it("retries protected /uploads/ logo URL with Bearer blob fetch when browser <img> fails", async () => {
      aurix.set({ user: { ...BASE_USER, companyId: "comp-protected-logo" }, company: { id: "comp-protected-logo", name: "Shield Corp" } });
      const createUrlSpy = vi
        .spyOn(URL, "createObjectURL")
        .mockReturnValue("blob:http://localhost:3000/protected-logo");
      vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
      vi.spyOn(axios, "get").mockResolvedValue({
        data: new Blob(["png-bytes"], { type: "image/png" }),
      } as any);

      vi.spyOn(apiInstance, "get").mockImplementation(async (url: string) => {
        if (url === "/onboarding/organization") {
          return {
            data: {
              company_name: "Shield Corp",
              company_logo_url: "/uploads/onboarding/shield_logo.png",
              company_stamp_url: "/uploads/onboarding/shield_stamp.png",
            },
          } as any;
        }
        return { data: {} } as any;
      });

      render(<OfferLetterPreview company={null} employee={null} fields={{}} />);

      const logoImg = await screen.findByAltText("Shield Corp Logo");
      expect(logoImg).toHaveAttribute(
        "src",
        "http://127.0.0.1:8000/uploads/onboarding/shield_logo.png",
      );

      fireEvent.error(logoImg);

      await waitFor(() => {
        expect(screen.getByAltText("Shield Corp Logo")).toHaveAttribute(
          "src",
          "blob:http://localhost:3000/protected-logo",
        );
      });
      expect(createUrlSpy).toHaveBeenCalled();
    });

    it("deduplicates oversized data URIs in store and handles line-wrapped raw base64", () => {
      const wrappedPng = "iVBORw0KGgoAAAANSUhEUgAAAAUA\nAAFCAYAAACNbyblAAAAHElEQVQI12P4//8/w38GIAXDIBKE0DHxgljNBAAO\r\n9TXL0Y4OHwAAAABJRU5ErkJggg==";
      expect(resolveAssetUrl(wrappedPng)).toBe(
        `data:image/png;base64,${wrappedPng.replace(/\s+/g, "")}`,
      );

      const bigDataUri = `data:image/png;base64,${"A".repeat(3000)}`;
      syncCompanyBrandingToStore({
        name: "Compact Co",
        logoUrl: bigDataUri,
        logoDataUrl: bigDataUri,
        company_logo: bigDataUri,
        company_logo_url: bigDataUri,
      });

      const storedCompany = aurix.get().company;
      expect(storedCompany?.logoDataUrl).toBe(bigDataUri);
      expect(storedCompany?.logoUrl).toBeUndefined();
      expect(storedCompany?.company_logo).toBeUndefined();
      expect(storedCompany?.company_logo_url).toBeUndefined();
    });

    it("preserves multipart/form-data Content-Type instead of application/json when apiInstance sends FormData", async () => {
      const form = new FormData();
      form.append("file", new File(["x"], "logo.png", { type: "image/png" }));

      let observedContentType: unknown = "unset";
      let observedData: unknown = null;
      await apiInstance
        .post("/api/v1/settings/company/logo", form, {
          adapter: async (config) => {
            observedData = config.data;
            observedContentType =
              typeof (config.headers as { get?: (k: string) => unknown }).get === "function"
                ? (config.headers as { get: (k: string) => unknown }).get("Content-Type")
                : config.headers?.["Content-Type"];
            return {
              data: { logo_url: "/uploads/logos/ok.png" },
              status: 200,
              statusText: "OK",
              headers: {},
              config,
            };
          },
        })
        .catch(() => {});

      expect(observedData).toBeInstanceOf(FormData);
      expect(String(observedContentType)).toContain("multipart/form-data");
    });

    it("renders uploaded logo and stamp from generated document response in HrLettersSection without fallback seal", async () => {
      const { HrLettersSection } = await import("../components/sections/HrLettersSection");
      const { documentsApi } = await import("../api/documentsApi");

      aurix.set({ user: BASE_USER, company: { id: "comp-1", name: "Acme Corp" } });

      vi.spyOn(apiInstance, "get").mockImplementation(async (url: string) => {
        if (url === "/onboarding/organization") {
          return {
            data: {
              company_name: "Acme Corp",
              address: "100 Main St",
              authorized_signatory: "Rubel Thakur",
            },
          } as any;
        }
        return { data: {} } as any;
      });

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
      vi.spyOn(documentsApi, "generateDocument").mockResolvedValue({
        id: "doc-gen-1",
        content: "Offer Letter body for Asha Sharma",
        company_name: "Acme Corp",
        logo_url: "/uploads/onboarding/gen_logo.png",
        stamp_url: "/uploads/onboarding/gen_stamp.png",
        authorized_signatory: "Rubel Thakur",
      });
      vi.spyOn(documentsApi, "listTemplates").mockResolvedValue([{
        id: "00000000-0000-0000-0000-000000000001",
        title: "Offer Letter",
        category: "Employment",
        code: "OFFER",
        content: "Offer letter",
        variables: [],
        isActive: true,
        isDefault: true,
        createdAt: "2026-01-01",
      }]);

      render(<HrLettersSection />);

      const generateBtn = await screen.findByRole("button", { name: /Generate Offer Letter/i });
      const dateInput = document.querySelector('input[type="date"]') as HTMLInputElement;
      expect(dateInput).not.toBeNull();
      fireEvent.change(dateInput, { target: { value: "2026-02-01" } });

      await waitFor(() => expect(generateBtn).not.toBeDisabled());
      fireEvent.click(generateBtn);

      await waitFor(() => {
        expect(screen.getByAltText("Acme Corp Logo")).toHaveAttribute(
          "src",
          "http://127.0.0.1:8000/uploads/onboarding/gen_logo.png",
        );
        expect(screen.getByAltText("Acme Corp Official Stamp")).toHaveAttribute(
          "src",
          "http://127.0.0.1:8000/uploads/onboarding/gen_stamp.png",
        );
      });
      expect(screen.queryByText("OFFICIAL SEAL")).not.toBeInTheDocument();
    });
  });

  describe("DocumentGeneratorDialog header cleanup", () => {
    it("hides the suite header title/subtitle and Document Templates button while keeping HR Letters and Employee ID Cards tabs", async () => {
      vi.spyOn(apiInstance, "get").mockResolvedValue({ data: { data: [] } } as any);

      render(<DocumentGeneratorDialog open={true} onOpenChange={vi.fn()} />);

      await waitFor(() => {
        expect(screen.getByRole("button", { name: /HR Letters/i })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: /Employee ID Cards/i })).toBeInTheDocument();
      });

      expect(screen.queryByText(/HR Letters & Digital Identity Suite/i)).not.toBeInTheDocument();
      expect(
        screen.queryByText(/Generate official employment letters, issue employee ID cards, and manage document templates\./i),
      ).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Document Templates/i })).not.toBeInTheDocument();
    });
  });
});
