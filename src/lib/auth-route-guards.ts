import { redirect } from "@tanstack/react-router";
import { aurix } from "@/lib/aurix-store";
import { waitForAuth } from "@/lib/auth-bootstrap";
import { isUserOnboardingComplete } from "@/lib/onboarding-once";
import { getDefaultDashboardPath } from "@/lib/role-paths";
import { getSafeRedirectUrl } from "@/lib/role-routing";
import { isCompanyRole, normalizeRole } from "@/lib/roles";
import { checkRouteAccess, isUserAuthenticated } from "@/lib/route-guards";
import { isOnboardingFlowEnabled } from "@/lib/onboarding-feature";

export async function guardGuestAuthRoute(
  route: "login" | "register" | "verify_email",
  search?: Record<string, unknown>,
): Promise<void> {
  if (typeof window === "undefined") return;

  await waitForAuth();
  const ws = aurix.get();
  if (!isUserAuthenticated() || !ws.user) {
    return;
  }

  if (route === "verify_email") {
    if (ws.user.emailVerified) {
      const redirectParam = (search?.redirect || search?.callbackUrl) as string | undefined;
      const dest = redirectParam ? getSafeRedirectUrl(redirectParam, ws.user) : getDefaultDashboardPath(ws.user);
      throw redirect({ to: dest as any });
    }
    return;
  }

  if (route === "register") {
    if (!ws.user.emailVerified) {
      throw redirect({
        to: "/verify-email" as any,
        ...(ws.user.email ? { search: { email: ws.user.email } as any } : {}),
      });
    }
    throw redirect({ to: getDefaultDashboardPath(ws.user) as any });
  }

  // route === "login"
  if (ws.user.emailVerified) {
    const redirectParam = (search?.redirect || search?.callbackUrl) as string | undefined;
    const destination = getSafeRedirectUrl(redirectParam, ws.user);
    if (destination && destination !== "/login" && destination !== "/auth/login") {
      throw redirect({ to: destination as any });
    }
  }
}

export async function guardOnboardingRoute(search?: Record<string, unknown>): Promise<void> {
  if (typeof window === "undefined") return;
  if (search?.token) {
    return;
  }

  if (!isOnboardingFlowEnabled) {
    await waitForAuth();
    const user = aurix.get().user;
    throw redirect({ to: (isUserAuthenticated() && user ? getDefaultDashboardPath(user) : "/login") as any });
  }

  await waitForAuth();
  const ws = aurix.get();
  if (!isUserAuthenticated() || !ws.user) {
    throw redirect({ to: "/login" as any });
  }

  if (!ws.user.emailVerified) {
    throw redirect({
      to: "/verify-email" as any,
      ...(ws.user.email ? { search: { email: ws.user.email } as any } : {}),
    });
  }

  if (isUserOnboardingComplete(ws.user)) {
    throw redirect({ to: getDefaultDashboardPath(ws.user) as any });
  }

  if (normalizeRole(ws.user.role) !== "hr_admin") {
    throw redirect({ to: getDefaultDashboardPath(ws.user) as any });
  }
}

export async function guardEmployeeOnboardingRoute(search?: Record<string, unknown>): Promise<void> {
  if (typeof window === "undefined") return;
  if (!isOnboardingFlowEnabled) {
    await waitForAuth();
    const user = aurix.get().user;
    throw redirect({ to: (isUserAuthenticated() && user ? getDefaultDashboardPath(user) : "/login") as any });
  }
  if (search?.token) {
    return;
  }

  await waitForAuth();
  const ws = aurix.get();
  if (!isUserAuthenticated() || !ws.user) {
    throw redirect({ to: "/login" as any });
  }

  if (!ws.user.emailVerified) {
    throw redirect({
      to: "/verify-email" as any,
      ...(ws.user.email ? { search: { email: ws.user.email } as any } : {}),
    });
  }

  const role = normalizeRole(ws.user.role);
  if ((role === "employee" || role === "manager") && isUserOnboardingComplete(ws.user)) {
    throw redirect({ to: getDefaultDashboardPath(ws.user) as any });
  }
}

export async function guardDashboardRoute(locationHref?: string): Promise<void> {
  if (typeof window === "undefined") return;

  await waitForAuth();
  const ws = aurix.get();
  if (!isUserAuthenticated() || !ws.user) {
    const redirectTarget =
      locationHref && locationHref !== "/" && !locationHref.startsWith("/login")
        ? { redirect: locationHref }
        : undefined;
    throw redirect({
      to: "/login" as any,
      ...(redirectTarget ? { search: redirectTarget as any } : {}),
    });
  }

  if (!ws.user.emailVerified) {
    throw redirect({
      to: "/verify-email" as any,
      ...(ws.user.email ? { search: { email: ws.user.email } as any } : {}),
    });
  }

  const role = normalizeRole(ws.user.role);
  if (isOnboardingFlowEnabled && role === "hr_admin" && !isUserOnboardingComplete(ws.user)) {
    throw redirect({ to: "/onboarding" as any });
  }
  if (isOnboardingFlowEnabled && role === "employee" && !isUserOnboardingComplete(ws.user)) {
    throw redirect({ to: "/employee-onboarding" as any });
  }
}

/** Tenant AI tools contain company and employee data, not platform metrics. */
export async function guardTenantAiRoute(locationHref?: string): Promise<void> {
  await guardDashboardRoute(locationHref);
  if (normalizeRole(aurix.get().user?.role) === "super_admin") {
    throw redirect({ to: "/dashboard/super-admin" as any });
  }
}

/**
 * Attendance Check-In route guard.
 * Executes dashboard auth guard, normalizes role, blocks Super Admin,
 * and validates company/employee eligibility before mounting operational controls.
 */
export async function guardAttendanceCheckInRoute(locationHref?: string): Promise<void> {
  if (typeof window === "undefined") return;

  await guardDashboardRoute(locationHref);

  const ws = aurix.get();
  const user = ws.user;
  if (!isUserAuthenticated() || !user) {
    const redirectTarget =
      locationHref && locationHref !== "/" && !locationHref.startsWith("/login")
        ? { redirect: locationHref }
        : undefined;
    throw redirect({
      to: "/login" as any,
      ...(redirectTarget ? { search: redirectTarget as any } : {}),
    });
  }

  const role = normalizeRole(user.role);
  if (role === "super_admin") {
    throw redirect({
      to: "/dashboard/super-admin" as any,
    });
  }

  if (!role || !isCompanyRole(role)) {
    throw redirect({
      to: "/dashboard/forbidden" as any,
    });
  }

  const access = checkRouteAccess("/dashboard/attendance/checkin", role);
  if (!access.allowed) {
    throw redirect({
      to: (access.redirectPath || getDefaultDashboardPath(user)) as any,
    });
  }

  const userFlags = user as unknown as Record<string, unknown>;
  const explicitlyIneligible =
    userFlags.attendanceEligible === false ||
    userFlags.attendance_eligible === false ||
    userFlags.isEligibleForAttendance === false ||
    userFlags.is_eligible_for_attendance === false;
  if (explicitlyIneligible) {
    throw redirect({
      to: getDefaultDashboardPath(user) as any,
    });
  }
}
