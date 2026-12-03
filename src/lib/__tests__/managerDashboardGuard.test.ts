import { describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({
  user: null as null | { role: string; emailVerified: boolean; onboardingComplete: boolean },
  release: null as null | (() => void),
}));

vi.mock("@/lib/aurix-store", () => ({ aurix: { get: () => ({ user: auth.user }) } }));
vi.mock("@/lib/auth-bootstrap", () => ({
  waitForAuth: () => new Promise<void>((resolve) => {
    auth.release = resolve;
  }),
}));
vi.mock("@/lib/route-guards", () => ({ isUserAuthenticated: () => true }));
vi.mock("@/lib/onboarding-feature", () => ({ isOnboardingFlowEnabled: true }));

import { guardDashboardRoute, guardEmployeeOnboardingRoute, guardTenantAiRoute } from "../auth-route-guards";

async function afterAuth(guard: () => Promise<void>) {
  const result = guard();
  auth.release?.();
  await result;
}

describe("manager dashboard route guard", () => {
  it("waits for auth restoration and allows an incomplete manager onto the dashboard", async () => {
    auth.user = null;
    const result = guardDashboardRoute("/dashboard/manager");
    auth.user = { role: "MANAGER", emailVerified: true, onboardingComplete: false };
    auth.release?.();
    await expect(result).resolves.toBeUndefined();
  });

  it("keeps employee and HR onboarding prerequisites", async () => {
    auth.user = { role: "employee", emailVerified: true, onboardingComplete: false };
    await expect(afterAuth(() => guardDashboardRoute("/dashboard/employee"))).rejects.toMatchObject({
      options: { to: "/employee-onboarding" },
    });

    auth.user = { role: "hr_admin", emailVerified: true, onboardingComplete: false };
    await expect(afterAuth(() => guardDashboardRoute("/dashboard"))).rejects.toMatchObject({
      options: { to: "/onboarding" },
    });
  });

  it("still permits an incomplete manager to open the onboarding route directly", async () => {
    auth.user = { role: "manager", emailVerified: true, onboardingComplete: false };
    await expect(afterAuth(() => guardEmployeeOnboardingRoute())).resolves.toBeUndefined();
  });

  it("keeps the platform owner out of tenant AI tools", async () => {
    auth.user = { role: "super_admin", emailVerified: true, onboardingComplete: true };
    await expect(afterAuth(() => guardTenantAiRoute("/ai/payroll-insights"))).rejects.toMatchObject({
      options: { to: "/dashboard/super-admin" },
    });
  });
});
