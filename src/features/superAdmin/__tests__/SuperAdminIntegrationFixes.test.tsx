import type { ReactNode } from "react";
import { configureStore } from "@reduxjs/toolkit";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { Provider } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aurix } from "@/lib/aurix-store";
import { checkRouteAccess, PLATFORM_ROLES } from "@/lib/route-guards";
import { server } from "@/test/setup";
import { SuperAdminActivityPage } from "../pages/SuperAdminActivityPage";
import { SuperAdminOrganizationsPage } from "../pages/SuperAdminOrganizationsPage";
import { SuperAdminSecurityPage } from "../pages/SuperAdminSecurityPage";
import { SuperAdminUsersPage } from "../pages/SuperAdminUsersPage";
import superAdminReducer from "../redux/superAdminSlice";
import { normalizeUser, superAdminApi } from "../superAdminApi";
import { useSystemHealth } from "../hooks";

vi.mock("@tanstack/react-router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-router")>();
  return {
    ...actual,
    Link: ({ children, to, className }: { children?: ReactNode; to?: string; className?: string }) => (
      <a href={to} className={className}>
        {children}
      </a>
    ),
  };
});

vi.mock("@/lib/auth-bootstrap", () => ({
  logout: vi.fn(),
  forceLocalLogout: vi.fn(),
  isLogoutInProgress: () => false,
}));

const BASE = "*/api/v1/super-admin";

function renderWithStore(ui: ReactNode) {
  const store = configureStore({
    reducer: {
      superAdmin: superAdminReducer,
    },
  });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <Provider store={store}>
      <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>
    </Provider>,
  );
}

describe("Super Admin Audit Fixes & Real API Integrations", () => {
  beforeEach(() => {
    aurix.set({
      user: {
        id: "sa-1",
        fullName: "Platform Owner",
        email: "owner@ofc360.com",
        phone: "",
        role: "super_admin",
        companyId: "platform",
        emailVerified: true,
        onboardingComplete: true,
        createdAt: "2026-01-01T00:00:00Z",
      },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("restricts PLATFORM_ROLES and /dashboard/super-admin strictly to super_admin", () => {
    expect(PLATFORM_ROLES).toEqual(["super_admin"]);
    expect(checkRouteAccess("/dashboard/super-admin", "hr_admin").allowed).toBe(false);
    expect(checkRouteAccess("/dashboard/super-admin", "manager").allowed).toBe(false);
    expect(checkRouteAccess("/dashboard/super-admin", "employee").allowed).toBe(false);
    expect(checkRouteAccess("/dashboard/super-admin", "it_admin").allowed).toBe(false);
    expect(checkRouteAccess("/dashboard/super-admin", "executive").allowed).toBe(false);
    expect(checkRouteAccess("/dashboard/super-admin", "super_admin").allowed).toBe(true);
  });

  it("does not fabricate created_at timestamps on missing user registration date", () => {
    const normalized = normalizeUser({
      id: "u-missing-date",
      name: "No Date User",
      email: "nodate@example.test",
      is_active: true,
    });
    expect(normalized).not.toBeNull();
    expect(normalized?.createdAt).toBeNull();
    expect(normalized?.created_at).toBeNull();

    const withDate = normalizeUser({
      id: "u-with-date",
      name: "Dated User",
      email: "dated@example.test",
      is_active: true,
      created_at: "2026-09-10T14:35:00+00:00",
    });
    expect(withDate?.createdAt).toBe("2026-09-10T14:35:00+00:00");
  });

  it("surfaces 403 Access Denied without infinite loading on SuperAdminActivityPage", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    server.use(
      http.get(`${BASE}/audit-logs`, () =>
        HttpResponse.json({ success: false, message: "Super Admin access required." }, { status: 403 }),
      ),
      http.get(`${BASE}/organizations`, () => HttpResponse.json([])),
      http.get(`${BASE}/security/sessions`, () => HttpResponse.json([])),
    );

    renderWithStore(<SuperAdminActivityPage />);

    expect(await screen.findByText("Access denied")).toBeInTheDocument();
    expect(screen.getByText(/HTTP 403 · Super Admin access required\./)).toBeInTheDocument();
  });

  it("surfaces 500 error with Retry instead of fake empty list on SuperAdminSecurityPage", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    server.use(
      http.get(`${BASE}/security/sessions`, () =>
        HttpResponse.json({ success: false, message: "Database timeout on sessions table." }, { status: 500 }),
      ),
    );

    renderWithStore(<SuperAdminSecurityPage />);

    expect(await screen.findByText("Unable to load active sessions.")).toBeInTheDocument();
    expect(screen.queryByText("No active sessions")).not.toBeInTheDocument();
  });

  it("surfaces 403 Access Denied instead of HTTP 500 on SuperAdminUsersPage", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    server.use(
      http.get(`${BASE}/users`, () =>
        HttpResponse.json({ success: false, message: "Forbidden: platform owner privilege required." }, { status: 403 }),
      ),
      http.get(`${BASE}/statistics`, () => HttpResponse.json({ kpis: {} })),
    );

    renderWithStore(<SuperAdminUsersPage />);

    expect(await screen.findByText("Access denied")).toBeInTheDocument();
    expect(screen.getByText(/HTTP 403/)).toBeInTheDocument();
  });

  it("issues only one GET /super-admin/system-health request per useSystemHealth mount", async () => {
    let hitCount = 0;
    server.use(
      http.get(`${BASE}/system-health`, () => {
        hitCount += 1;
        return HttpResponse.json({
          status: "ONLINE",
          services: [{ name: "PostgreSQL Primary", status: "ONLINE", latency: "3.2ms" }],
        });
      }),
    );

    function Probe() {
      const health = useSystemHealth();
      return <div>{health.data?.database.status ?? (health.isPending ? "loading" : "none")}</div>;
    }

    renderWithStore(<Probe />);

    expect(await screen.findByText("online")).toBeInTheDocument();
    expect(hitCount).toBe(1);
  });

  it("loads company contact and subscription details modal from GET /super-admin/organizations/{id}", async () => {
    server.use(
      http.get(`${BASE}/statistics`, () =>
        HttpResponse.json({
          kpis: { total_organizations: 1, active_organizations: 1, paid_organizations: 1 },
        }),
      ),
      http.get(`${BASE}/organizations`, () =>
        HttpResponse.json([
          {
            id: "org-88",
            name: "Apex MedTech",
            domain: "apexmed.in",
            plan: "Enterprise",
            status: "Active",
            user_count: 14,
            employee_count: 120,
            hr_admin: { name: "Ritu Verma", email: "ritu@apexmed.in", phone: "+91 98100 11223" },
            created_at: "2026-06-15T10:00:00Z",
          },
        ]),
      ),
      http.get(`${BASE}/organizations/org-88`, () =>
        HttpResponse.json({
          id: "org-88",
          name: "Apex MedTech",
          domain: "apexmed.in",
          hr_admin: { name: "Ritu Verma", email: "ritu@apexmed.in", phone: "+91 98100 11223" },
          hr_admins: [{ name: "Ritu Verma", email: "ritu@apexmed.in", phone: "+91 98100 11223" }],
          owner: null,
          subscription: {
            plan: "Enterprise",
            access_status: "Active",
            access_type: "PAID",
            payment_status: "Paid",
            access_source: "Razorpay",
            access_granted_by: "system",
            access_granted_at: "2026-06-15T10:00:00Z",
            access_expires_at: "2027-06-15T10:00:00Z",
            access_grant_reason: null,
            mrr: 25000,
          },
          stats: {
            user_count: 14,
            employee_count: 120,
            employeeCount: 120,
            total_spent: 150000,
          },
          users: [],
          audit_logs: [],
        }),
      ),
    );

    renderWithStore(<SuperAdminOrganizationsPage />);

    expect(await screen.findByText("Apex MedTech")).toBeInTheDocument();
    expect(screen.getByText("+91 98100 11223")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Apex MedTech" }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Organization Profile & Contact Details")).toBeInTheDocument();
    await waitFor(() => {
      expect(within(dialog).getByText("Paid")).toBeInTheDocument();
      expect(within(dialog).getByText(/₹1,50,000/)).toBeInTheDocument();
    });
  });

  it("unwraps enveloped arrays cleanly on /payments, /subscriptions, and /onboarding", async () => {
    server.use(
      http.get(`${BASE}/payments`, () => HttpResponse.json({ items: [{ id: "pay-1", amount: 9900 }] })),
      http.get(`${BASE}/subscriptions`, () => HttpResponse.json({ items: [{ id: "sub-1", plan: "Growth" }] })),
      http.get(`${BASE}/onboarding`, () => HttpResponse.json({ results: [{ id: "org-1", companyName: "BioLabs" }] })),
    );

    const payments = await superAdminApi.listPayments();
    const subs = await superAdminApi.listSubscriptions();
    const onboarding = await superAdminApi.listOnboarding();

    expect(payments).toHaveLength(1);
    expect(subs).toHaveLength(1);
    expect(onboarding).toHaveLength(1);
  });
});
