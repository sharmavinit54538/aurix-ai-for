import { describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({
  authenticated: false,
  user: null as null | { role: string; emailVerified: boolean; onboardingComplete: boolean },
}));

vi.mock("@/lib/aurix-store", () => ({ aurix: { get: () => ({ user: auth.user }) } }));
vi.mock("@/lib/auth-bootstrap", () => ({ waitForAuth: async () => {} }));
vi.mock("@/lib/route-guards", () => ({ isUserAuthenticated: () => auth.authenticated }));

import { Route as VerifyDocumentsRoute } from "@/routes/verify-documents";
import { isOnboardingFlowEnabled, isPausedOnboardingDestination } from "../onboarding-feature";
import { getDefaultDashboardPath } from "../role-paths";

describe("onboarding disabled by default", () => {
  it("routes incomplete employees to the dashboard and hides onboarding links", () => {
    expect(isOnboardingFlowEnabled).toBe(false);
    expect(getDefaultDashboardPath({ role: "employee", emailVerified: true, onboardingComplete: false } as any)).toBe("/dashboard/employee");
    expect(isPausedOnboardingDestination("/dashboard/manager/onboarding")).toBe(true);
    expect(isPausedOnboardingDestination("/verify-documents")).toBe(true);
  });

  it("redirects a direct verification visit without a loop", async () => {
    auth.authenticated = true;
    auth.user = { role: "employee", emailVerified: true, onboardingComplete: false };
    await expect(VerifyDocumentsRoute.options.beforeLoad!({} as any)).rejects.toMatchObject({
      options: { to: "/dashboard/employee", replace: true },
    });

    auth.authenticated = false;
    auth.user = null;
    await expect(VerifyDocumentsRoute.options.beforeLoad!({} as any)).rejects.toMatchObject({
      options: { to: "/login", replace: true },
    });
  });
});
