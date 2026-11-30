import test from "node:test";
import assert from "node:assert/strict";
import {
  isUserOnboardingComplete,
  resolveOnboardingGuardRedirect,
  resolveRootEntryDestination,
  markInviteTokenActivated,
  isInviteTokenActivated,
} from "./onboarding-once";
import { getDefaultDashboardPath } from "./role-paths";

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

test("isUserOnboardingComplete checks all supported completion flags", () => {
  assert.equal(isUserOnboardingComplete(null), false);
  assert.equal(isUserOnboardingComplete({ onboardingComplete: false }), false);
  assert.equal(isUserOnboardingComplete({ onboardingComplete: true }), true);
  assert.equal(isUserOnboardingComplete({ onboarding_completed: true }), true);
  assert.equal(isUserOnboardingComplete({ onboardingCompleted: true }), true);
  assert.equal(isUserOnboardingComplete({ is_onboarded: true }), true);
});

test("HR Admin without a completion flag enters onboarding once", () => {
  assert.equal(getDefaultDashboardPath({ id: "hr-existing", role: "hr_admin", emailVerified: true } as any), "/onboarding");
  assert.equal(getDefaultDashboardPath({ id: "hr-existing", role: "hr_admin", emailVerified: true, onboardingComplete: true } as any), "/dashboard");
});

test("resolveOnboardingGuardRedirect redirects already-onboarded users away from /onboarding", () => {
  assert.equal(
    resolveOnboardingGuardRedirect({
      user: { id: "usr-1", role: "hr_admin", emailVerified: true, onboardingComplete: true },
      hasInviteToken: false,
    }),
    "/dashboard",
  );

  assert.equal(
    resolveOnboardingGuardRedirect({
      user: { id: "emp-kabir", role: "employee", emailVerified: true, onboardingComplete: true },
      hasInviteToken: false,
    }),
    "/dashboard/employee",
  );

  assert.equal(
    resolveOnboardingGuardRedirect({
      user: { id: "emp-kabir", role: "employee", emailVerified: true, onboardingComplete: true },
      hasInviteToken: true,
      inviteAlreadyActivated: true,
    }),
    "/dashboard/employee",
  );
});

test("resolveOnboardingGuardRedirect permits one-time onboarding only when incomplete or justCompleted", () => {
  assert.equal(
    resolveOnboardingGuardRedirect({
      user: { id: "hr-new", role: "hr_admin", emailVerified: true, onboardingComplete: false },
      hasInviteToken: false,
    }),
    null,
  );

  assert.equal(
    resolveOnboardingGuardRedirect({
      user: { id: "hr-new", role: "hr_admin", emailVerified: true, onboardingComplete: true },
      hasInviteToken: false,
      justCompleted: true,
    }),
    null,
  );

  assert.equal(
    resolveOnboardingGuardRedirect({
      user: { id: "usr-1", role: "hr_admin", emailVerified: true, onboardingComplete: true },
      hasInviteToken: true,
      inviteAlreadyActivated: false,
    }),
    null,
  );
});

test("resolveRootEntryDestination uses each HR Admin's completion state", () => {
  const placeholderUser = { id: "usr-1", role: "hr_admin", emailVerified: true, onboardingComplete: true };

  // A completed HR Admin does not enter a browser-local demo flow.
  assert.deepEqual(
    resolveRootEntryDestination({
      user: placeholderUser,
      demoInviteActivated: false,
    }),
    { to: "/dashboard" },
  );

  // After employee completes onboarding once: never goes back to onboarding
  const activatedEmployee = { id: "emp-kabir", role: "employee", emailVerified: true, onboardingComplete: true };
  assert.deepEqual(
    resolveRootEntryDestination({
      user: activatedEmployee,
      demoInviteActivated: true,
    }),
    { to: "/dashboard/employee" },
  );

  // Even on placeholder user, once demo invite was already activated, `/` goes to dashboard
  assert.deepEqual(
    resolveRootEntryDestination({
      user: placeholderUser,
      demoInviteActivated: true,
    }),
    { to: "/dashboard" },
  );

  // Pending HR Admin with incomplete onboarding goes to /onboarding
  assert.deepEqual(
    resolveRootEntryDestination({
      user: { id: "hr-2", role: "hr_admin", emailVerified: true, onboardingComplete: false },
      demoInviteActivated: false,
    }),
    { to: "/onboarding" },
  );

  assert.equal(
    resolveOnboardingGuardRedirect({
      user: { id: "hr-2", role: "hr_admin", emailVerified: true, onboardingComplete: false },
      hasInviteToken: false,
    }),
    null,
  );

  // Authenticated but unverified user goes to /verify-email
  assert.deepEqual(
    resolveRootEntryDestination({
      user: { id: "hr-unv", role: "hr_admin", emailVerified: false, onboardingComplete: false },
      demoInviteActivated: false,
    }),
    { to: "/verify-email" },
  );

  assert.equal(
    resolveOnboardingGuardRedirect({
      user: { id: "hr-unv", role: "hr_admin", emailVerified: false, onboardingComplete: false },
      hasInviteToken: false,
    }),
    "/verify-email",
  );
});

test("invite token storage is idempotent", () => {
  const storage = createMemoryStorage();
  assert.equal(isInviteTokenActivated("emp_invite_demo", storage), false);
  markInviteTokenActivated("emp_invite_demo", storage);
  markInviteTokenActivated("emp_invite_demo", storage);
  assert.equal(isInviteTokenActivated("emp_invite_demo", storage), true);
});
