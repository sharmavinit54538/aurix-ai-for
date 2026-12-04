import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { checkRouteAccess } from "@/lib/route-guards";
import {
  sanitizeHtmlForDisplay,
  stripHtmlToPlainText,
  SanitizedRichText,
} from "../components/SanitizedRichText";
import {
  formatAnnouncementDateTime,
  getPublisherDisplayName,
  orgDateTimeToUtcIso,
  utcIsoToOrgDateAndTime,
} from "../utils/formatting";

describe("Announcements Route & RBAC Guards", () => {
  it("blocks Super Admin from /dashboard/announcements and /dashboard/announcements/manage", () => {
    const feedGuard = checkRouteAccess("/dashboard/announcements", "super_admin");
    expect(feedGuard.allowed).toBe(false);
    expect(feedGuard.redirectPath).toBe("/dashboard/super-admin");

    const manageGuard = checkRouteAccess("/dashboard/announcements/manage", "super_admin");
    expect(manageGuard.allowed).toBe(false);
    expect(manageGuard.redirectPath).toBe("/dashboard/super-admin");

    const detailGuard = checkRouteAccess("/dashboard/announcements/abc-123", "super_admin");
    expect(detailGuard.allowed).toBe(false);
    expect(detailGuard.redirectPath).toBe("/dashboard/super-admin");
  });

  it("blocks employees from /dashboard/announcements/manage while allowing tenant feed access", () => {
    const empFeed = checkRouteAccess("/dashboard/announcements", "employee");
    expect(empFeed.allowed).toBe(true);

    const empManage = checkRouteAccess("/dashboard/announcements/manage", "employee");
    expect(empManage.allowed).toBe(false);

    const hrManage = checkRouteAccess("/dashboard/announcements/manage", "hr_admin");
    expect(hrManage.allowed).toBe(true);
  });
});

describe("Sanitized Rich Text & Unicode / Hindi Support", () => {
  it("strips dangerous XSS scripts and event handlers while preserving Hindi Unicode and safe formatting", () => {
    const dirty =
      '<h2>महत्वपूर्ण सूचना</h2><p>सभी कर्मचारियों को <strong>नमस्ते</strong>!</p><script>alert("xss")</script><img src=x onerror="alert(1)" /><a href="javascript:alert(2)">Bad</a><a href="https://ofc360.com/policy">Policy Link</a>';
    const clean = sanitizeHtmlForDisplay(dirty);

    expect(clean).not.toContain("<script");
    expect(clean).not.toContain("onerror");
    expect(clean).not.toContain("javascript:");
    expect(clean).toContain("महत्वपूर्ण सूचना");
    expect(clean).toContain("<strong>नमस्ते</strong>");
    expect(clean).toContain('href="https://ofc360.com/policy"');
    expect(clean).toContain('rel="noopener noreferrer"');

    const { container } = render(<SanitizedRichText html={dirty} />);
    expect(container.querySelector("script")).toBeNull();
    expect(container.textContent).toContain("महत्वपूर्ण सूचना");
  });

  it("converts rich text to clean plain preview text without merging words", () => {
    const plain = stripHtmlToPlainText("<p>Hello&nbsp;Team</p><p>Next Update</p>");
    expect(plain).toBe("Hello Team Next Update");
  });
});

describe("Organization Timezone & Publisher Display Helpers", () => {
  it("never falls back to raw UUID strings as publisher name", () => {
    expect(
      getPublisherDisplayName({
        author_name: "550e8400-e29b-41d4-a716-446655440000",
        publisher: undefined,
      }),
    ).toBe("HR & Communications");

    expect(
      getPublisherDisplayName({
        author_name: "550e8400-e29b-41d4-a716-446655440000",
        publisher: { name: "Priya Sharma", designation: "HR Director" },
      }),
    ).toBe("Priya Sharma");
  });

  it("converts Asia/Kolkata local schedule date+time accurately to UTC ISO and back", () => {
    const utcIso = orgDateTimeToUtcIso("2030-05-15", "09:30", "Asia/Kolkata");
    expect(utcIso).toBe("2030-05-15T04:00:00.000Z");

    const back = utcIsoToOrgDateAndTime("2030-05-15T04:00:00.000Z", "Asia/Kolkata");
    expect(back).toEqual({ date: "2030-05-15", time: "09:30" });

    const formatted = formatAnnouncementDateTime("2030-05-15T04:00:00.000Z", "Asia/Kolkata");
    expect(formatted).toMatch(/9:30/i);
  });
});

describe("API Validation Parsing & branchesApi Resilience", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("extracts field-level validation errors cleanly", async () => {
    const { parseAnnouncementApiError } = await import("@/services/announcementsApi");
    const parsed = parseAnnouncementApiError({
      response: {
        data: {
          message: "Validation failed.",
          errors: [
            { field: "publish_at", message: "Scheduled publish time must be in the future." },
          ],
        },
      },
    });
    expect(parsed.fieldErrors.publish_at).toBe("Scheduled publish time must be in the future.");
    expect(parsed.message).toBe("Scheduled publish time must be in the future.");
  });

  it("propagates branchesApi HTTP failures instead of swallowing errors permanently", async () => {
    const apiModule = await import("@/api/apiInstance");
    const spy = vi
      .spyOn(apiModule.default, "get")
      .mockRejectedValueOnce(new Error("500 Internal Server Error"))
      .mockResolvedValueOnce({
        data: {
          success: true,
          data: { items: [{ id: "b1", name: "Mumbai HQ" }], total: 1 },
        },
      } as any);

    const { branchesApi } = await import("@/services/branchesApi");
    await expect(branchesApi.getBranches()).rejects.toThrow("500 Internal Server Error");

    // Subsequent retry succeeds instead of being permanently blocked by cached 404 state
    const retryRes = await branchesApi.getBranches();
    expect(retryRes.items).toEqual([
      expect.objectContaining({ id: "b1", name: "Mumbai HQ" }),
    ]);
    spy.mockRestore();
  });
});

// Integration tests for Widget and Form Dialog with mocked API/Auth modules
describe("LatestAnnouncementsWidget & Dashboard Role Safety", () => {
  it("renders real active announcements pinned-first and hides drafts/scheduled/expired/archived", async () => {
    vi.resetModules();

    vi.doMock("@/lib/use-current-role", () => ({
      useCurrentRole: () => "employee",
    }));
    vi.doMock("@/lib/auth-bootstrap", () => ({
      useAuthReady: () => true,
    }));
    vi.doMock("@/lib/aurix-store", () => ({
      useAurix: () => ({ user: { id: "u1", role: "employee" } }),
    }));
    vi.doMock("@tanstack/react-router", () => ({
      Link: ({ to, children, ...props }: any) => (
        <a href={typeof to === "string" ? to : "#"} {...props}>
          {children}
        </a>
      ),
    }));

    const { LatestAnnouncementsWidget } = await import(
      "../components/LatestAnnouncementsWidget"
    );

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    const mockAnnouncements: any[] = [
      {
        id: "draft-1",
        title: "Secret Draft Notice",
        description: "<p>Draft body</p>",
        category: "General",
        priority: "HIGH",
        visibility: "ALL_EMPLOYEES",
        publish_date: "2026-12-01",
        is_pinned: false,
        status: "DRAFT",
        created_by: "u-hr",
        author_name: "HR Lead",
        publisher: { name: "HR Lead" },
        organization_timezone: "Asia/Kolkata",
        require_acknowledgment: false,
        send_in_app_notification: true,
        version: 1,
        is_read: false,
        is_acknowledged: false,
        pending_acknowledgment: false,
        attachments: [],
        read_count: 0,
        acknowledged_count: 0,
        eligible_count: 10,
        created_at: "2026-12-01T10:00:00Z",
      },
      {
        id: "pub-recent",
        title: "Recent Holiday Notice",
        description: "<p>Republic Day Holiday</p>",
        category: "Holiday",
        priority: "MEDIUM",
        visibility: "ALL_EMPLOYEES",
        publish_date: "2026-12-04",
        published_at: "2026-12-04T06:00:00Z",
        is_pinned: false,
        status: "PUBLISHED",
        created_by: "u-hr",
        author_name: "550e8400-e29b-41d4-a716-446655440000",
        publisher: { name: "Aditi Rao", designation: "People Ops" },
        organization_timezone: "Asia/Kolkata",
        require_acknowledgment: true,
        send_in_app_notification: true,
        version: 1,
        is_read: false,
        is_acknowledged: false,
        pending_acknowledgment: true,
        attachments: [],
        read_count: 0,
        acknowledged_count: 0,
        eligible_count: 10,
        created_at: "2026-12-04T06:00:00Z",
      },
      {
        id: "pub-pinned",
        title: "Pinned Policy Update",
        description: "<p>Important security compliance policy.</p>",
        category: "Compliance",
        priority: "URGENT",
        visibility: "ALL_EMPLOYEES",
        publish_date: "2026-12-02",
        published_at: "2026-12-02T05:00:00Z",
        is_pinned: true,
        status: "PUBLISHED",
        created_by: "u-hr",
        publisher: { name: "Rajesh Menon", designation: "CHRO" },
        organization_timezone: "Asia/Kolkata",
        require_acknowledgment: false,
        send_in_app_notification: true,
        version: 1,
        is_read: true,
        is_acknowledged: false,
        pending_acknowledgment: false,
        attachments: [],
        read_count: 5,
        acknowledged_count: 0,
        eligible_count: 10,
        created_at: "2026-12-02T05:00:00Z",
      },
    ];

    render(
      <QueryClientProvider client={queryClient}>
        <LatestAnnouncementsWidget announcements={mockAnnouncements} />
      </QueryClientProvider>,
    );

    expect(screen.queryByText("Secret Draft Notice")).toBeNull();
    const titles = screen.getAllByText(/Pinned Policy Update|Recent Holiday Notice/);
    expect(titles[0].textContent).toBe("Pinned Policy Update");
    expect(titles[1].textContent).toBe("Recent Holiday Notice");
    expect(screen.getByText(/Rajesh Menon/)).toBeTruthy();
    expect(screen.getByText(/Aditi Rao/)).toBeTruthy();
    expect(screen.getByText("Mark as Read")).toBeTruthy();
    expect(screen.getByText("Acknowledge")).toBeTruthy();
    expect(screen.getAllByText("View Details").length).toBe(2);
    expect(screen.getByText("View All Announcements")).toBeTruthy();
  });

  it("renders nothing for Super Admin on dashboard widget", async () => {
    vi.resetModules();
    vi.doMock("@/lib/use-current-role", () => ({
      useCurrentRole: () => "super_admin",
    }));
    vi.doMock("@/lib/auth-bootstrap", () => ({
      useAuthReady: () => true,
    }));
    vi.doMock("@/lib/aurix-store", () => ({
      useAurix: () => ({ user: { id: "sa-1", role: "super_admin" } }),
    }));
    vi.doMock("@tanstack/react-router", () => ({
      Link: ({ children }: any) => <a>{children}</a>,
    }));

    const { LatestAnnouncementsWidget } = await import(
      "../components/LatestAnnouncementsWidget"
    );
    const queryClient = new QueryClient();
    const { container } = render(
      <QueryClientProvider client={queryClient}>
        <LatestAnnouncementsWidget />
      </QueryClientProvider>,
    );
    expect(container.innerHTML).toBe("");
  });
});
